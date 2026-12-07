"use strict";

const fleetApi = (() => {
  const root = "/api/fleet/";
  const path = (...parts) => parts.map(encodeURIComponent).join("/");
  async function jsonRequest(route, method = "GET", data) {
    const response = await fetch(root + route,{
      method,cache:"no-store",
      ...(data ? {headers:{"Content-Type":"application/json"},body:JSON.stringify(data)} : {})
    });
    let payload;
    try { payload = await response.json(); } catch { throw new Error("Der gemeinsame Fuhrpark ist gerade nicht erreichbar."); }
    if (!response.ok) throw new Error(payload.error || "Die Anfrage an den Fuhrpark ist fehlgeschlagen.");
    return payload;
  }
  function writable() {
    if (document.body.dataset.rolePreview) throw new Error("Die Bearbeitervorschau ist schreibgeschützt.");
  }
  function records(kind, query) {
    return jsonRequest("records/" + kind + (query ? "?" + new URLSearchParams(query) : ""));
  }
  function fileUrl(kind,id,fileId) {
    return root + path("files",kind,id,fileId);
  }
  async function upload(kind,id,blob,name,fileId = crypto.randomUUID()) {
    writable();
    if (blob.size > 50 * 1024 * 1024) throw new Error("Dateien dürfen höchstens 50 MB groß sein.");
    const response = await fetch(fileUrl(kind,id,fileId),{method:"POST",body:blob});
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      throw new Error(result?.error || "„" + name + "“ konnte nicht hochgeladen werden.");
    }
    return {fileId,name};
  }
  async function packRecord(kind, source) {
    const record = {...source};
    if (kind === "inspections") {
      if (record.pdf instanceof Blob) record.pdf = await upload(kind,record.id,record.pdf,record.number + ".pdf");
      const results = {};
      for (const [key,answer] of Object.entries(record.results ?? {})) {
        const photos = [];
        for (const {jpeg,...photo} of answer.photos ?? []) {
          const ref = photo.fileId ? photo : await upload(kind,record.id,await (await fetch(jpeg)).blob(),photo.name);
          photos.push({...photo,...ref});
        }
        results[key] = {...answer,photos};
      }
      record.results = results;
    } else {
      const files = [];
      for (const attachment of record.attachments ?? []) {
        const {blob,id,...meta} = attachment;
        const ref = blob instanceof Blob ? await upload(kind,record.id,blob,meta.name,id || meta.fileId) : meta;
        files.push(ref);
      }
      record.attachments = files;
    }
    return record;
  }
  async function mutate(kind,operations) {
    writable();
    if (!operations.length) return {saved:[],conflicts:[]};
    return jsonRequest("records/" + kind,"PUT",{operations});
  }
  async function save(kind,record,previous,remove = false) {
    writable();
    const id = (record ?? previous).id;
    const operation = {id,revision:previous?.revision,remove};
    if (!remove) operation.record = await packRecord(kind,record);
    const result = await mutate(kind,[operation]);
    if (result.conflicts.length) throw new Error(kind === "services"
      ? "Der Auftrag wurde zwischenzeitlich geändert oder eine Prüfposition ist bereits in einem anderen offenen Auftrag enthalten."
      : "Der Eintrag wurde zwischenzeitlich geändert oder ist bereits vorhanden. Lade die Ansicht neu.");
    return result;
  }
  async function hydrateInspection(record) {
    for (const answer of Object.values(record.results ?? {})) {
      for (const photo of answer.photos ?? []) {
        if (photo.jpeg || !photo.fileId) continue;
        const response = await fetch(fileUrl("inspections",record.id,photo.fileId),{cache:"no-store"});
        if (!response.ok) throw new Error("Ein Prüffoto konnte nicht geladen werden.");
        const blob = await response.blob();
        photo.jpeg = await new Promise((resolve,reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
      }
    }
    return record;
  }
  function comments(kind,id,method = "GET",data) {
    if (method !== "GET") writable();
    return jsonRequest(path("comments",kind,id),method,data);
  }
  function serviceMail(id,method = "GET",data) {
    if (method !== "GET") writable();
    return jsonRequest(path("service-mail",id),method,data);
  }
  return {records,mutate,save,packRecord,upload,fileUrl,hydrateInspection,comments,serviceMail};
})();

function sameFleetRecords(before, after) {
  if (before.length !== after.length) return false;
  const versions = new Map(before.map(row=>[row.id,row.revision]));
  return after.every(row=>versions.has(row.id) && versions.get(row.id) === row.revision);
}
