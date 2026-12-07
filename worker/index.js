const headers = {"Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"};
const adminGuard = "EXISTS (SELECT 1 FROM fleet_users WHERE id = ? AND role = 'admin' AND active = 1)";
const brief = row => row && {id:row.id, email:row.email, name:row.name, role:row.role, active:Boolean(row.active), owner:Boolean(row.owner), linked:Boolean(row.user_id), version:row.version};
function json(value, status = 200) {
  return Response.json(value, {status, headers});
}
class AccessError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function snapshot(input) {
  return JSON.stringify({name:input.name,role:input.role,active:Boolean(input.active)});
}
async function changeUser(db, request, actor, origin) {
  if (request.headers.get("origin") !== origin || !request.headers.get("content-type")?.startsWith("application/json")) {
    throw new AccessError(403, "Diese Aktion ist nur aus der Fuhrpark-Site möglich.");
  }
  const input = await request.json().catch(() => null);
  if (!input || typeof input !== "object") throw new AccessError(400, "Ungültige Eingaben.");
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const oid = typeof input.oid === "string" ? input.oid.trim().toLowerCase() : "";
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const role = input.role;
  const active = input.active;
  const removing = request.method === "DELETE";
  const creating = request.method === "POST";
  if (!removing && (!name || name.length > 120 || !["admin","editor"].includes(role) || typeof active !== "boolean")) {
    throw new AccessError(400, "Gib einen Namen, eine Rolle und einen Zugangsstatus an.");
  }
  if (creating && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    throw new AccessError(400, "Gib die Firmen-E-Mail-Adresse des Benutzers an.");
  }
  if (creating && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(oid)) {
    throw new AccessError(400,"Gib die Entra-Objekt-ID des Benutzers an.");
  }
  const row = creating ? null : await db.prepare("SELECT * FROM fleet_users WHERE id = ?").bind(String(input.id ?? "")).first();
  if (!creating && !row) throw new AccessError(404, "Der Zugang wurde nicht gefunden.");
  if (row && input.version !== row.version) throw new AccessError(409, "Der Zugang wurde geändert. Lade die Liste neu.");
  if (row && (row.owner || row.id === actor.id) && (removing || role !== row.role || active !== Boolean(row.active))) {
    throw new AccessError(403, "Der Eigentümerzugang und der eigene Zugang sind geschützt.");
  }
  if (removing && input.confirmed !== true) throw new AccessError(400, "Bestätige den Entzug des Zugangs.");
  const targetEmail = creating ? email : row.email;
  const auditId = crypto.randomUUID();
  const after = removing ? null : snapshot({name, role, active});
  let action;
  if (creating) {
    if (await db.prepare("SELECT id FROM fleet_users WHERE email = ?").bind(email).first()) {
      throw new AccessError(409, "Diese E-Mail-Adresse ist bereits angelegt.");
    }
    if (await db.prepare("SELECT id FROM fleet_users WHERE user_id = ?").bind(oid).first()) {
      throw new AccessError(409,"Für diese Entra-Objekt-ID ist bereits ein Zugang vorhanden.");
    }
    action = db.prepare("INSERT OR IGNORE INTO fleet_users (id,email,user_id,name,role,active) SELECT ?,?,?,?,?,? WHERE " + adminGuard)
      .bind(crypto.randomUUID(),email,oid,name,role,Number(active),actor.id);
  } else if (removing) {
    action = db.prepare("DELETE FROM fleet_users WHERE id = ? AND version = ? AND " + adminGuard).bind(row.id,row.version,actor.id);
  } else {
    action = db.prepare("UPDATE fleet_users SET name = ?, role = ?, active = ?, version = version + 1 WHERE id = ? AND version = ? AND " + adminGuard)
      .bind(name,role,Number(active),row.id,row.version,actor.id);
  }
  const audit = db.prepare("INSERT INTO fleet_access_audit (id,actor,email,before_state,after_state,changed_at) SELECT ?,?,?,?,?,? WHERE changes() = 1")
    .bind(auditId,actor.email,targetEmail,row ? snapshot(row) : null,after,new Date().toISOString());
  const [change] = await db.batch([action,audit]);
  if (change.meta.changes !== 1) throw new AccessError(409, "Der Zugang oder deine Rechte wurden zwischenzeitlich geändert.");
  return json({email:targetEmail, name:removing ? row.name : name, action:creating ? "created" : removing ? "deleted" : active ? "updated" : "locked"});
}
function blocked() {
  return new Response('<!doctype html><html lang="de"><meta charset="utf-8"><title>Fuhrpark · Zugang</title><h1>Fuhrparkzugang fehlt</h1><p>Bitte wende dich an die Fuhrpark-Administration.</p><p><a href="/auth/login">Zur Anmeldung</a></p>',{status:403,headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isApi = url.pathname.startsWith("/api/");
    try {
      if (["/manifest.webmanifest","/icon-192.png","/icon-512.png","/icon-maskable.png","/app-sw.js"].includes(url.pathname) && ["GET","HEAD"].includes(request.method)) {
        return fleetAsset(url.pathname.slice(1),request);
      }
      const actor = await env.getActor(request);
      if (!actor) return isApi ? json({error:"Anmeldung erforderlich."},401) : Response.redirect(new URL("/auth/login",url),303);
      if (!actor.active) return isApi ? json({error:"Kein aktiver Fuhrparkzugang."},403) : blocked();
      if (url.pathname === "/api/access" && request.method === "GET") return json({user:brief(actor)});
      if (url.pathname.startsWith("/api/fleet/")) return await sharedFleet(request, env, url, actor);
      if (url.pathname === "/api/workshops") return await workshopsApi(request, env.DB, url.origin, actor);
      if (url.pathname === "/api/users") {
        if (actor.role !== "admin") throw new AccessError(403, "Die Benutzerverwaltung ist Administratoren vorbehalten.");
        if (request.method === "GET") {
          const [users,audit] = await env.DB.batch([
            env.DB.prepare("SELECT * FROM fleet_users ORDER BY owner DESC, name COLLATE NOCASE, email"),
            env.DB.prepare("SELECT * FROM fleet_access_audit ORDER BY changed_at DESC, id DESC LIMIT 50")
          ]);
          return json({users:users.results.map(brief),audit:audit.results});
        }
        if (["POST","PUT","DELETE"].includes(request.method)) return await changeUser(env.DB,request,actor,url.origin);
      }
      if (!["GET","HEAD"].includes(request.method)) return json({error:"Methode nicht erlaubt."},405);
      const name = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      return fleetAsset(name,request);
    } catch (error) {
      if (error instanceof AccessError) return isApi ? json({error:error.message},error.status) : blocked();
      console.error("Fleet access error",error);
      return json({error:"Der Fuhrparkzugang ist vorübergehend nicht verfügbar."},503);
    }
  }
};
