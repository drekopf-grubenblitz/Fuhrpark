"use strict";

(() => {
  const buttonOpen = $("migrateFleet");
  const dialog = $("fleetMigrationDialog");
  const confirm = $("confirmFleetMigration");
  const summary = $("fleetMigrationSummary");
  const issuesList = $("fleetMigrationIssues");
  const sourceDatabases = [
    ["services","dg-fuhrpark-service-v1","orders"],
    ["inspections","dg-fuhrpark-inspections-v1","inspections"]
  ];
  let source;
  let running = false;

  function localVehicles() {
    const rows = readLocal(dataKey,[]);
    return Array.isArray(rows) ? rows : [];
  }

  function readOldDatabase(database,store,countOnly = false) {
    return new Promise((resolve,reject) => {
      const open = indexedDB.open(database);
      open.onupgradeneeded = () => {
        open.transaction.abort();
        resolve(countOnly ? 0 : []);
      };
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const connection = open.result;
        if (!connection.objectStoreNames.contains(store)) {
          connection.close();
          resolve(countOnly ? 0 : []);
          return;
        }
        const table = connection.transaction(store).objectStore(store);
        const query = countOnly ? table.count() : table.getAll();
        query.onsuccess = () => { connection.close(); resolve(query.result); };
        query.onerror = () => { connection.close(); reject(query.error); };
      };
    });
  }

  function setIssues(issues) {
    issuesList.replaceChildren(...issues.map(issue=>node("li","",issue)));
  }

  function vehiclePlan(local,central) {
    const ids = new Map(central.map(row=>[row.id,row]));
    const plates = new Map(central.map(row=>[compact(row.plate),row]));
    const relation = new Map();
    const operations = [];
    const issues = [];
    const blocked = new Set();
    for (const row of local) {
      if (!row?.id || !compact(row.plate)) {
        issues.push("Ein Browser-Fahrzeug hat kein gültiges Kennzeichen oder keine ID.");
        continue;
      }
      const existing = ids.get(row.id) ?? plates.get(compact(row.plate));
      if (!existing) {
        operations.push({id:row.id,record:row});
        relation.set(row.id,row.id);
        continue;
      }
      if ((existing.vin && row.vin && compact(existing.vin) !== compact(row.vin)) ||
          (existing.id === row.id && existing.plate !== row.plate && !existing.vin && !row.vin)) {
        blocked.add(row.id);
        issues.push(row.plate + " · Zuordnung zum zentralen Fahrzeug ist nicht eindeutig.");
        continue;
      }
      relation.set(row.id,existing.id);
      const record = {...row,...existing};
      const currentMileage = existing.mileageEntries ?? [];
      const mileage = new Map([...currentMileage,...(row.mileageEntries ?? [])].map(entry=>[entry.recordedAt + ":" + entry.km,entry]));
      if (mileage.size > currentMileage.length) {
        record.mileageEntries = [...mileage.values()].sort((a,b)=>b.recordedAt.localeCompare(a.recordedAt));
      }
      const originalDescriptions = existing.inspectionDescriptions ?? {};
      const descriptions = {...row.inspectionDescriptions,...originalDescriptions};
      if (Object.keys(descriptions).length > Object.keys(originalDescriptions).length) record.inspectionDescriptions = descriptions;
      const hasChange = Object.keys(record).some(key=>JSON.stringify(record[key]) !== JSON.stringify(existing[key]));
      if (hasChange) operations.push({id:existing.id,revision:existing.revision,record});
    }
    const additions = operations.filter(item=>!item.revision).length;
    return {relation,operations,issues,additions,blocked};
  }

  async function planned() {
    const central = await Promise.all(["vehicles","services","inspections"].map(kind=>fleetApi.records(kind).then(result=>result.records)));
    const vehicle = vehiclePlan(source.vehicles,central[0]);
    const issues = [...vehicle.issues];
    const children = {};
    for (const [index,[kind]] of sourceDatabases.entries()) {
      const existing = new Set(central[index+1].map(row=>row.id));
      children[kind] = [];
      for (const row of source[kind]) {
        if (existing.has(row.id) || vehicle.blocked.has(row.vehicleId)) continue;
        const vehicleId = vehicle.relation.get(row.vehicleId) ?? central[0].find(item=>item.id === row.vehicleId)?.id;
        if (!vehicleId) {
          issues.push((row.plate || "Ohne Kennzeichen") + " · Kein eindeutig zugeordnetes Fahrzeug für " + (row.number || row.type || "einen Datensatz") + ".");
          continue;
        }
        children[kind].push({...row,vehicleId});
      }
    }
    return {vehicle,children,issues};
  }

  async function open() {
    if (running) return;
    confirm.disabled = true;
    setIssues([]);
    summary.textContent = "Browserdaten und gemeinsamen Bestand prüfen …";
    dialog.showModal();
    try {
      const [services,inspections] = await Promise.all(sourceDatabases.map(([,database,store])=>readOldDatabase(database,store)));
      source = {vehicles:localVehicles(),services,inspections};
      const plan = await planned();
      if (!dialog.open) return;
      const {vehicle,children,issues} = plan;
      summary.textContent = vehicle.additions + " Fahrzeuge neu, " + (vehicle.operations.length-vehicle.additions) + " Fahrzeuge ergänzen, " +
        children.services.length + " Serviceaufträge und " + children.inspections.length + " Fahrzeugkontrollen übernehmen. Zentrale Einträge haben bei abweichenden Stammdaten Vorrang.";
      setIssues(issues);
      confirm.disabled = !(vehicle.operations.length || children.services.length || children.inspections.length);
    } catch (error) {
      summary.textContent = error.message || "Die Browserdaten konnten nicht geprüft werden.";
    }
  }

  async function migrate() {
    if (!source || running || document.body.dataset.rolePreview) return;
    running = true;
    confirm.disabled = true;
    const close = dialog.querySelector("[data-close]");
    close.disabled = true;
    dialog.setAttribute("aria-busy","true");
    const count = {vehicles:0,services:0,inspections:0};
    try {
      const {vehicle,children,issues} = await planned();
      const failedVehicleIds = new Set();
      for (let index = 0; index < vehicle.operations.length; index += 100) {
        const operations = vehicle.operations.slice(index,index+100);
        const result = await fleetApi.mutate("vehicles",operations);
        count.vehicles += result.saved.length;
        for (const id of result.conflicts) {
          failedVehicleIds.add(id);
          const plate = operations.find(operation=>operation.id === id)?.record.plate;
          issues.push((plate || "Fahrzeug") + " · Zwischenzeitlich geändert oder Kennzeichen bereits vergeben.");
        }
      }
      for (const [kind,list] of Object.entries(children)) {
        for (const record of list) {
          if (failedVehicleIds.has(record.vehicleId)) continue;
          summary.textContent = "Übernahme läuft … " + count.vehicles + " Fahrzeuge, " + count.services + " Serviceaufträge, " + count.inspections + " Kontrollen gespeichert.";
          try {
            await fleetApi.save(kind,record);
            count[kind] += 1;
          } catch (error) {
            issues.push((record.number || record.plate || record.type) + " · " + error.message);
          }
        }
      }
      summary.textContent = count.vehicles + " Fahrzeuge, " + count.services + " Serviceaufträge und " + count.inspections + " Fahrzeugkontrollen gespeichert.";
      setIssues(issues);
    } catch (error) {
      summary.textContent = count.vehicles + " Fahrzeuge, " + count.services + " Serviceaufträge und " + count.inspections + " Fahrzeugkontrollen gespeichert. " + error.message;
    } finally {
      running = false;
      close.disabled = false;
      dialog.removeAttribute("aria-busy");
      await loadFleetVehicles();
    }
  }

  dialog.addEventListener("cancel",event => { if (running) event.preventDefault(); });
  buttonOpen.addEventListener("click",open);
  confirm.addEventListener("click",migrate);
  if (localVehicles().length) buttonOpen.hidden = false;
  else if (typeof indexedDB !== "undefined") {
    Promise.allSettled(sourceDatabases.map(([,database,store])=>readOldDatabase(database,store,true)))
      .then(counts=>{ buttonOpen.hidden = !counts.some(result=>result.status === "fulfilled" && result.value > 0); });
  }
})();
