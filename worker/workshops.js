function workshopPayload(input) {
  function text(value, limit, required = false) {
    if (typeof value !== "string" || value.trim().length > limit || (required && !value.trim())) {
      throw new AccessError(400, "Werkstattdaten fehlen oder sind zu lang.");
    }
    return value.trim();
  }
  if (!input || typeof input !== "object" || typeof input.id !== "string" || !/^[a-zA-Z0-9._-]{1,60}$/.test(input.id ?? "") ||
      !Array.isArray(input.contacts) || input.contacts.length > 200 ||
      (input.revision != null && typeof input.revision !== "string")) {
    throw new AccessError(400, "Ungültige Werkstatt-ID oder Kontaktdaten.");
  }
  const contacts = input.contacts.map(row => {
    const person = text(row?.person, 120);
    const phone = text(row?.phone, 80);
    const email = text(row?.email, 254);
    if (email && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email)) throw new AccessError(400, "Ungültige E-Mail-Adresse.");
    if (row.standard && !email) throw new AccessError(400, "Eine Standardadresse benötigt eine E-Mail-Adresse.");
    return {person, phone, email, standard:row.standard === true};
  }).filter(row => row.person || row.phone || row.email);
  const standards = new Set(contacts.filter(row => row.standard).map(row => row.email.toLowerCase()));
  if (standards.size > 1) throw new AccessError(400, "Lege höchstens eine Standard-E-Mail-Adresse pro Werkstatt fest.");
  return {name:text(input.name, 160, true), address:text(input.address, 500), notes:text(input.notes ?? "", 2000), contacts};
}

async function workshopsApi(request, db, origin, actor) {
  if (request.method === "GET") {
    const {results} = await db.prepare("SELECT id,payload,revision FROM fleet_workshops ORDER BY json_extract(payload,'$.name') COLLATE NOCASE").all();
    return json({workshops:results.map(row => ({...JSON.parse(row.payload),id:row.id,revision:row.revision}))});
  }
  if (request.method !== "PUT") return json({error:"Methode nicht erlaubt."},405);
  if (request.headers.get("origin") !== origin || !request.headers.get("content-type")?.startsWith("application/json")) {
    throw new AccessError(403, "Diese Aktion ist nur aus der Fuhrpark-Site möglich.");
  }
  const input = await request.json().catch(() => null);
  if (!Array.isArray(input?.workshops) || !input.workshops.length || input.workshops.length > 100) {
    throw new AccessError(400, "Speichere 1 bis 100 Werkstätten pro Vorgang.");
  }
  const ids = input.workshops.map(item => item?.id);
  if (new Set(ids).size !== ids.length) throw new AccessError(400, "Eine Werkstatt-ID ist mehrfach zur Aktualisierung ausgewählt.");
  const access = "EXISTS (SELECT 1 FROM fleet_users WHERE id = ? AND active = 1)";
  const writes = input.workshops.map(item => {
    const payload = JSON.stringify(workshopPayload(item));
    const revision = crypto.randomUUID();
    return item.revision
      ? db.prepare("UPDATE fleet_workshops SET payload=?,revision=? WHERE id=? AND revision=? AND " + access).bind(payload,revision,item.id,item.revision,actor.id)
      : db.prepare("INSERT OR IGNORE INTO fleet_workshops (id,payload,revision) SELECT ?,?,? WHERE " + access).bind(item.id,payload,revision,actor.id);
  });
  const result = await db.batch(writes);
  return json({saved:ids.filter((_,index)=>result[index].meta.changes === 1), conflicts:ids.filter((_,index)=>result[index].meta.changes !== 1)});
}
