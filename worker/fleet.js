const fleetKinds = new Set(["vehicles","services","inspections"]);
const fleetKey = value => typeof value === "string" && /^[A-Za-z0-9._-]{1,120}$/.test(value);
const fleetAccess = "EXISTS (SELECT 1 FROM fleet_users WHERE id = ? AND active = 1)";
const cloudPlate = value => value.trim().toLocaleLowerCase("de").normalize("NFKC").replace(/[\s‐‑‒–—-]+/g, "");
function fleetVideoRange(range,size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0,size-Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size-1,Number(match[2])) : size-1;
  return start <= end && start < size ? {start,end} : null;
}
function fleetAsset(name, request) {
  const item = Object.hasOwn(assets,name) ? assets[name] : null;
  if (!item) return json({error:"Nicht gefunden."},404);
  const responseHeaders = {...headers,"Content-Type":item.type};
  const head = request.method === "HEAD";
  if (item.type !== "video/mp4") {
    const bytes = head ? null : Uint8Array.from(atob(item.content),character=>character.charCodeAt(0));
    return new Response(bytes,{headers:responseHeaders});
  }
  const size = item.content.length / 4 * 3 - (item.content.endsWith("==") ? 2 : Number(item.content.endsWith("=")));
  responseHeaders["Accept-Ranges"] = "bytes";
  responseHeaders["Content-Length"] = String(size);
  const range = request.headers.get("Range");
  if (head) return new Response(null,{headers:responseHeaders});
  const span = range && fleetVideoRange(range,size);
  if (range && !span) {
    responseHeaders["Content-Range"] = "bytes */" + size;
    responseHeaders["Content-Length"] = "0";
    return new Response(null,{status:416,headers:responseHeaders});
  }
  const decoded = atob(item.content);
  if (!span) return new Response(Uint8Array.from(decoded,character=>character.charCodeAt(0)),{headers:responseHeaders});
  const {start,end} = span;
  responseHeaders["Content-Range"] = "bytes " + start + "-" + end + "/" + size;
  responseHeaders["Content-Length"] = String(end-start+1);
  const bytes = Uint8Array.from(decoded.slice(start,end+1),character=>character.charCodeAt(0));
  return new Response(bytes,{status:206,headers:responseHeaders});
}
function sharedWrite(request,url,expectsJson = true) {
  if (request.headers.get("origin") !== url.origin || (expectsJson && !request.headers.get("content-type")?.startsWith("application/json"))) {
    throw new AccessError(403,"Aktion nur aus der angemeldeten Fuhrpark-Site möglich.");
  }
}
async function sharedJson(request) {
  const value = await request.json().catch(() => null);
  if (!value || typeof value !== "object") throw new AccessError(400,"Ungültige Eingaben.");
  return value;
}
function fleetEntry(row) {
  return {...JSON.parse(row.payload),id:row.id,revision:row.revision};
}
function linkedFiles(kind, record) {
  if (kind === "inspections") {
    return [record.pdf,...Object.values(record.results ?? {}).flatMap(answer => answer.photos ?? [])].filter(Boolean);
  }
  return record.attachments ?? [];
}
function validatedRecord(kind, row) {
  if (!row || typeof row !== "object" || !fleetKey(row.id) || typeof row.plate !== "string" || !cloudPlate(row.plate) || row.plate.length > 120) {
    throw new AccessError(400,"Datensatz oder Kennzeichen ist ungültig.");
  }
  if (kind !== "vehicles" && !fleetKey(row.vehicleId)) throw new AccessError(400,"Ein Fahrzeug muss zugeordnet sein.");
  if (kind === "services" && (typeof row.type !== "string" || !row.type.trim() || !Array.isArray(row.positions ?? []))) {
    throw new AccessError(400,"Der Serviceauftrag ist unvollständig.");
  }
  if (kind === "inspections" && (typeof row.number !== "string" || !Array.isArray(row.items) || (row.completedAt && !row.pdf))) {
    throw new AccessError(400,"Die Fahrzeugkontrolle ist unvollständig.");
  }
  if (kind === "vehicles" && row.mileageEntries != null && (!Array.isArray(row.mileageEntries) || row.mileageEntries.some(entry =>
    !Number.isSafeInteger(entry?.km) || entry.km < 0 || !Number.isFinite(Date.parse(entry.recordedAt))))) {
    throw new AccessError(400,"Ungültiger Kilometerstand oder Zeitstempel.");
  }
  const files = linkedFiles(kind,row);
  if (!Array.isArray(files) || files.some(file=>!fleetKey(file?.fileId) || typeof file.name !== "string" || !file.name || file.name.length > 255)) {
    throw new AccessError(400,"Ungültige Dateizuordnung.");
  }
  const {revision,id,...payload} = row;
  const encoded = JSON.stringify(payload);
  if (new TextEncoder().encode(encoded).length > 800000) throw new AccessError(413,"Der Datensatz ist zu groß.");
  return encoded;
}
const uniqueServices = `
  NOT EXISTS (
    SELECT 1 FROM fleet_records AS prior, json_each(prior.payload,'$.positions') AS old, json_each(?,'$.positions') AS fresh
    WHERE prior.kind='services' AND prior.vehicle_id=? AND prior.id<>?
      AND NOT COALESCE(json_extract(prior.payload,'$.closed'),0)
      AND json_extract(old.value,'$.inspectionKey')=json_extract(fresh.value,'$.inspectionKey')
  )`;
function recordWrite(db,kind,operation,actor) {
  if (!operation || !fleetKey(operation.id) || (operation.revision != null && !fleetKey(operation.revision))) throw new AccessError(400,"Ungültige Datensatz-ID.");
  const modifiable = kind === "inspections" ? " AND json_extract(payload,'$.completedAt') IS NULL" : "";
  if (operation.remove === true) {
    if (!operation.revision) throw new AccessError(400,"Zum Löschen fehlt der aktuelle Datenstand.");
    return db.prepare("DELETE FROM fleet_records WHERE kind=? AND id=? AND revision=?" + modifiable + " AND " + fleetAccess)
      .bind(kind,operation.id,operation.revision,actor.id);
  }
  const record = operation.record;
  if (!record || record.id !== operation.id) throw new AccessError(400,"Die Datensatz-ID stimmt nicht überein.");
  const payload = validatedRecord(kind,record);
  const revision = crypto.randomUUID();
  const vehicle = kind === "vehicles" ? null : record.vehicleId;
  const plate = kind === "vehicles" ? cloudPlate(record.plate) : null;
  const verifyUnique = kind === "services" && !record.closed;
  const conditions = " AND " + fleetAccess + (verifyUnique ? " AND " + uniqueServices : "");
  const args = [actor.id,...(verifyUnique ? [payload,vehicle,operation.id] : [])];
  if (!operation.revision) {
    return db.prepare("INSERT OR IGNORE INTO fleet_records(kind,id,vehicle_id,plate_key,revision,payload) SELECT ?,?,?,?,?,? WHERE 1=1" + conditions)
      .bind(kind,operation.id,vehicle,plate,revision,payload,...args);
  }
  return db.prepare("UPDATE OR IGNORE fleet_records SET vehicle_id=?,plate_key=?,revision=?,payload=? WHERE kind=? AND id=? AND revision=?" + modifiable + conditions)
    .bind(vehicle,plate,revision,payload,kind,operation.id,operation.revision,...args);
}
async function fleetRecords(request,env,url,actor,kind) {
  if (request.method === "GET") {
    const vehicle = url.searchParams.get("vehicle");
    const id = url.searchParams.get("id");
    if (id) {
      const row = await env.DB.prepare("SELECT * FROM fleet_records WHERE kind=? AND id=?").bind(kind,id).first();
      return row ? json({record:fleetEntry(row)}) : json({error:"Datensatz nicht gefunden."},404);
    }
    const result = vehicle
      ? await env.DB.prepare("SELECT * FROM fleet_records WHERE kind=? AND vehicle_id=?").bind(kind,vehicle).all()
      : await env.DB.prepare("SELECT * FROM fleet_records WHERE kind=?").bind(kind).all();
    return json({records:result.results.map(fleetEntry)});
  }
  if (request.method !== "PUT") return json({error:"Methode nicht erlaubt."},405);
  sharedWrite(request,url);
  const {operations} = await sharedJson(request);
  if (!Array.isArray(operations) || !operations.length || operations.length > 100 ||
      new Set(operations.map(item=>item?.id)).size !== operations.length) {
    throw new AccessError(400,"Ungültige Anzahl oder doppelte Datensätze.");
  }
  const results = await env.DB.batch(operations.map(item=>recordWrite(env.DB,kind,item,actor)));
  const saved = operations.filter((_,index)=>results[index].meta.changes === 1).map(item=>item.id);
  return json({saved,conflicts:operations.map(item=>item.id).filter(id=>!saved.includes(id))});
}
async function fleetFiles(request,env,url,kind,id,fileId) {
  if (!fleetKinds.has(kind) || !fleetKey(id) || !fleetKey(fileId)) throw new AccessError(400,"Ungültige Datei.");
  const key = "fleet/" + kind + "/" + id + "/" + fileId;
  if (request.method === "POST") {
    sharedWrite(request,url,false);
    const length = Number(request.headers.get("content-length"));
    if (length > 50 * 1024 * 1024) throw new AccessError(413,"Die Datei darf höchstens 50 MB groß sein.");
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength > 50 * 1024 * 1024) throw new AccessError(413,"Die Datei darf höchstens 50 MB groß sein.");
    await env.DB.prepare("INSERT OR IGNORE INTO fleet_file_blobs(storage_key,content_type,contents) VALUES (?,?,?)")
      .bind(key,request.headers.get("content-type") || "application/octet-stream",new Uint8Array(bytes)).run();
    return json({fileId});
  }
  if (request.method !== "GET") return json({error:"Methode nicht erlaubt."},405);
  const row = await env.DB.prepare("SELECT payload FROM fleet_records WHERE kind=? AND id=?").bind(kind,id).first();
  const file = row && linkedFiles(kind,JSON.parse(row.payload)).find(item=>item.fileId === fileId);
  if (!file) return json({error:"Datei nicht gefunden."},404);
  const object = await env.DB.prepare("SELECT content_type,contents FROM fleet_file_blobs WHERE storage_key=?").bind(key).first();
  if (!object) return json({error:"Datei nicht gefunden."},404);
  const mime = object.content_type;
  const inlineImage = ["image/jpeg","image/png","image/webp","image/gif","image/avif"].includes(mime);
  const responseHeaders = {...headers,"Content-Type":inlineImage || mime === "application/pdf" ? mime : "application/octet-stream",
    "Content-Security-Policy":"sandbox; default-src 'none'",
    "Content-Disposition":(inlineImage ? "inline" : "attachment") + "; filename*=UTF-8''" + encodeURIComponent(file.name).replace(/['()*]/g,char=>"%"+char.charCodeAt(0).toString(16))};
  return new Response(object.contents,{headers:responseHeaders});
}
async function fleetComments(request,env,url,actor,kind,id) {
  if (!["vehicles","services"].includes(kind) || !fleetKey(id)) throw new AccessError(400,"Ungültige Kommentarzuordnung.");
  const db = env.DB;
  const parent = "EXISTS (SELECT 1 FROM fleet_records WHERE kind=? AND id=?)";
  if (!(await db.prepare("SELECT 1 AS found WHERE " + parent).bind(kind,id).first())) throw new AccessError(404,"Datensatz nicht gefunden.");
  if (request.method === "GET") {
    const [comments,events] = await db.batch([
      db.prepare("SELECT * FROM fleet_comments WHERE kind=? AND record_id=? ORDER BY authored_at DESC,id").bind(kind,id),
      db.prepare("SELECT e.* FROM fleet_comment_events e JOIN fleet_comments c ON c.id=e.comment_id WHERE c.kind=? AND c.record_id=? ORDER BY occurred_at,e.rowid").bind(kind,id)
    ]);
    return json({comments:comments.results,events:events.results,canDelete:actor.role === "admin"});
  }
  if (request.method === "DELETE" && actor.role !== "admin") throw new AccessError(403,"Kommentare können nur Administratoren löschen.");
  sharedWrite(request,url);
  const input = await sharedJson(request);
  const now = new Date().toISOString();
  const revision = crypto.randomUUID();
  if (request.method === "POST") {
    const text = typeof input.text === "string" ? input.text.trim() : "";
    if (!text || text.length > 4000) throw new AccessError(400,"Gib einen Kommentar mit bis zu 4.000 Zeichen ein.");
    const result = await db.prepare("INSERT INTO fleet_comments(id,kind,record_id,text,author,authored_at,revision) SELECT ?,?,?,?,?,?,? WHERE " + fleetAccess + " AND " + parent)
      .bind(crypto.randomUUID(),kind,id,text,actor.name,now,revision,actor.id,kind,id).run();
    if (!result.meta.changes) throw new AccessError(409,"Zugriff oder Datensatz wurde geändert.");
    return json({saved:true},201);
  }
  if (request.method === "DELETE") {
    if (!fleetKey(input.id) || !fleetKey(input.revision) || input.confirmed !== true) throw new AccessError(400,"Bestätige das Löschen des Kommentars.");
    const result = await db.prepare("UPDATE fleet_comments SET text='',deleted_by=?,deleted_at=?,revision=? WHERE id=? AND kind=? AND record_id=? AND revision=? AND deleted_at IS NULL AND " + adminGuard + " AND " + parent)
      .bind(actor.name,now,revision,input.id,kind,id,input.revision,actor.id,kind,id).run();
    if (!result.meta.changes) throw new AccessError(409,"Kommentar oder Berechtigung wurde zwischenzeitlich geändert.");
    return json({saved:true});
  }
  if (request.method === "PUT") {
    if (!fleetKey(input.id) || !fleetKey(input.revision) || typeof input.crossed !== "boolean") throw new AccessError(400,"Ungültiger Kommentarstand.");
    const [change] = await db.batch([
      db.prepare("UPDATE fleet_comments SET crossed=?,revision=? WHERE id=? AND kind=? AND record_id=? AND revision=? AND deleted_at IS NULL AND crossed<>? AND " + fleetAccess + " AND " + parent)
        .bind(Number(input.crossed),revision,input.id,kind,id,input.revision,Number(input.crossed),actor.id,kind,id),
      db.prepare("INSERT INTO fleet_comment_events(id,comment_id,action,author,occurred_at) SELECT ?,id,?,?,? FROM fleet_comments WHERE id=? AND revision=?")
        .bind(crypto.randomUUID(),input.crossed ? "crossed" : "restored",actor.name,now,input.id,revision)
    ]);
    if (!change.meta.changes) throw new AccessError(409,"Der Kommentar wurde zwischenzeitlich geändert. Lade die Chronik neu.");
    return json({saved:true});
  }
  return json({error:"Methode nicht erlaubt."},405);
}
async function fleetServiceMail(request,env,url,actor,orderId) {
  if (!fleetKey(orderId)) throw new AccessError(400,"Ungültiger Serviceauftrag.");
  const db = env.DB;
  const parent = "EXISTS (SELECT 1 FROM fleet_records WHERE kind='services' AND id=?)";
  if (request.method === "GET") {
    const {results} = await db.prepare("SELECT id,mail_kind,opened_by,opened_at,sent_by,sent_at FROM fleet_service_mail WHERE order_id=? ORDER BY opened_at DESC,rowid DESC LIMIT 30")
      .bind(orderId).all();
    return json({entries:results});
  }
  if (!["POST","PUT"].includes(request.method)) return json({error:"Methode nicht erlaubt."},405);
  sharedWrite(request,url);
  const input = await sharedJson(request);
  if (!fleetKey(input.id)) throw new AccessError(400,"Ungültiger E-Mail-Entwurf.");
  const now = new Date().toISOString();
  if (request.method === "POST") {
    if (!["request","reminder","confirmation"].includes(input.kind)) throw new AccessError(400,"Ungültige E-Mail-Art.");
    const result = await db.prepare("INSERT INTO fleet_service_mail(id,order_id,mail_kind,opened_by,opened_at) SELECT ?,?,?,?,? WHERE " + fleetAccess + " AND " + parent)
      .bind(input.id,orderId,input.kind,actor.name,now,actor.id,orderId).run();
    if (!result.meta.changes) throw new AccessError(409,"Zugriff oder Serviceauftrag wurde geändert.");
    return json({saved:true},201);
  }
  const result = await db.prepare("UPDATE fleet_service_mail SET sent_by=?,sent_at=? WHERE id=? AND order_id=? AND sent_at IS NULL AND " + fleetAccess)
    .bind(actor.name,now,input.id,orderId,actor.id).run();
  if (!result.meta.changes) throw new AccessError(409,"Der E-Mail-Status oder die Berechtigung wurde zwischenzeitlich geändert.");
  return json({saved:true});
}
async function sharedFleet(request,env,url,actor) {
  const [, , , path, kind, id, fileId] = url.pathname.split("/");
  if (path === "records" && fleetKinds.has(kind)) return fleetRecords(request,env,url,actor,kind);
  if (path === "service-mail" && !id) return fleetServiceMail(request,env,url,actor,kind);
  if (path === "files") return fleetFiles(request,env,url,kind,id,fileId);
  if (path === "comments") return fleetComments(request,env,url,actor,kind,id);
  return json({error:"Nicht gefunden."},404);
}
