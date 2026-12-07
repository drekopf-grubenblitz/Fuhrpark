"use strict";

const workshopDirectory = (() => {
  const csvColumns = [
    ["id","Werkstatt-ID"],["name","Werkstattname"],["address","Anschrift"],["person","Ansprechpartner"],
    ["phone","Telefon"],["email","E-Mail"],["standard","Standard-E-Mail"],["notes","Notizen"]
  ].map(([key,label])=>({key,label}));
  const dialog = $("workshopDialog");
  const importDialog = $("workshopImportDialog");
  const goodId = id => /^[A-Za-z0-9._-]{1,60}$/.test(id);
  const goodEmail = email => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email);
  let entries = [];
  let loadVersion = 0;
  let loaded = false;
  let active;
  let editorId;
  let importState;
  let busy = false;

  async function api(method = "GET", data) {
    const response = await fetch("/api/workshops",{
      method,cache:"no-store",
      ...(data ? {headers:{"Content-Type":"application/json"},body:JSON.stringify(data)} : {})
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Die Werkstätten konnten nicht geladen werden.");
    return result;
  }

  function search(query) {
    const term = normalized(query);
    return entries.filter(item => normalized([item.name,item.address,item.notes,...item.contacts.flatMap(contact => [contact.person,contact.phone,contact.email])].join(" ")).includes(term));
  }

  function labelFor(workshop) {
    return [workshop.name,workshop.address?.replace(/\s+/g," ").trim()].filter(Boolean).join(" · ");
  }

  function contactLink(text, href) {
    if (!href) return node("span","",text);
    const link = node("a","workshop-contact-link",text);
    link.href = href;
    return link;
  }

  function phoneHref(value) {
    const number = value.trim().replace(/^(\+\d{1,3})[ .-]*\(0\)/,"$1").replace(/[\s()./\-]/g,"");
    return /^\+?\d+$/.test(number) ? "tel:" + number : "";
  }

  function details(workshop, contactLinks = false) {
    const block = node("div","workshop-details");
    block.append(node("strong","",workshop.name));
    if (workshop.address) block.append(node("p","dim",workshop.address));
    if (workshop.contacts.length) {
      const contacts = node("ul");
      for (const contact of workshop.contacts) {
        const item = node("li");
        const parts = [];
        if (contact.person) parts.push(node("span","",contact.person));
        if (contact.phone) parts.push(contactLink(contact.phone,contactLinks && phoneHref(contact.phone)));
        if (contact.email) {
          const address = encodeURIComponent(contact.email).replace(/%40/g,"@");
          parts.push(contactLink(contact.email,contactLinks && goodEmail(contact.email) && "mailto:" + address));
        }
        if (contact.standard) parts.push(node("span","","Standard für Serviceanfragen"));
        parts.forEach((part,index) => {
          if (index) item.append(" · ");
          item.append(part);
        });
        contacts.append(item);
      }
      block.append(contacts);
    }
    if (workshop.notes) block.append(node("p","dim","Notizen: " + workshop.notes));
    return block;
  }

  function render() {
    const found = search($("workshopQuery").value);
    const list = $("workshopList");
    list.replaceChildren(...found.map(workshop => {
      const card = node("article","workshop-card");
      card.append(details(workshop,true),button("Bearbeiten","button workshop-edit",() => openEditor(workshop)));
      return card;
    }));
    $("workshopStatus").textContent = found.length ? found.length + " von " + entries.length + " Werkstätten"
      : entries.length ? "Keine passenden Werkstätten." : "Noch keine Werkstätten erfasst.";
  }

  async function refresh() {
    const version = ++loadVersion;
    const result = await api();
    if (version !== loadVersion) return;
    if (loaded && sameFleetRecords(entries,result.workshops)) return;
    entries = result.workshops;
    loaded = true;
    render();
    document.dispatchEvent(new Event("fleet-workshops-changed"));
  }

  function showError(id,message = "") {
    $(id).textContent = message;
    $(id).hidden = !message;
  }

  function setBusy(dialog,value) {
    busy = value;
    dialog.setAttribute("aria-busy", String(value));
    for (const control of dialog.querySelectorAll("button,input,textarea,select")) control.disabled = value;
  }

  function addContact(contact = {}) {
    const row = node("div","workshop-contact");
    const person = input("text",contact.person ?? "");
    const phone = input("tel",contact.phone ?? "");
    const email = input("email",contact.email ?? "");
    person.maxLength = 120; phone.maxLength = 80; email.maxLength = 254;
    const standard = input("radio");
    standard.name = "workshop-standard";
    standard.checked = Boolean(contact.standard);
    const grid = node("div","form-grid service-form-grid");
    grid.append(labeled("Ansprechpartner",person),labeled("Telefon",phone),labeled("E-Mail",email));
    const actions = node("div","actions");
    const choice = node("label","check");
    choice.append(standard,node("span","","Standard für Serviceanfragen"));
    actions.append(choice,button("Standard aufheben","button",() => { standard.checked = false; }),
      button("Entfernen","button danger-outline",() => row.remove()));
    row.append(grid,actions);
    $("workshopContacts").append(row);
    return person;
  }

  function openEditor(workshop = null) {
    active = workshop;
    $("workshopDialogTitle").textContent = workshop ? "Werkstatt bearbeiten" : "Werkstatt anlegen";
    editorId = workshop?.id ?? "WS-" + crypto.randomUUID();
    $("workshopName").value = workshop?.name ?? "";
    $("workshopAddress").value = workshop?.address ?? "";
    $("workshopNotes").value = workshop?.notes ?? "";
    $("workshopContacts").replaceChildren();
    for (const contact of workshop?.contacts ?? [{}]) addContact(contact);
    showError("workshopError");
    dialog.showModal();
  }

  function contactIssue(row) {
    if (row.person.length > 120 || row.phone.length > 80 || row.email.length > 254) return "Kontaktangaben sind zu lang.";
    if (row.email && !goodEmail(row.email)) return "Ungültige E-Mail-Adresse.";
    if (row.standard && !row.email) return "Eine Standardadresse benötigt eine E-Mail-Adresse.";
    return "";
  }

  async function saveEditor(event) {
    event.preventDefault();
    if (busy || document.body.dataset.rolePreview) return;
    const contacts = [...$("workshopContacts").children].map(row => {
      const [person,phone,email,standard] = row.querySelectorAll("input");
      return {person:person.value.trim(),phone:phone.value.trim(),email:email.value.trim(),standard:standard.checked};
    });
    const invalid = contacts.map(contactIssue).find(Boolean);
    if (invalid) {
      showError("workshopError",invalid);
      return;
    }
    const workshop = {id:editorId,name:$("workshopName").value.trim(),address:$("workshopAddress").value.trim(),notes:$("workshopNotes").value.trim(),contacts,revision:active?.revision};
    setBusy(dialog,true);
    showError("workshopError");
    try {
      const result = await api("PUT",{workshops:[workshop]});
      if (result.conflicts.length) throw new Error("Der Datensatz wurde zwischenzeitlich geändert. Lade die Liste neu.");
      dialog.close();
      notify("Werkstatt gespeichert");
      await refresh();
    } catch (error) {
      if (dialog.open) showError("workshopError",error.message);
      else $("workshopStatus").textContent = error.message;
    } finally {
      setBusy(dialog,false);
    }
  }

  function parseImport(text) {
    const [header,...body] = parseCsv(text);
    if (!header || !body.length) throw new Error("Die CSV enthält keine Werkstattzeilen.");
    const headerKeys = header.map(headerKey);
    for (const column of csvColumns) {
      if (headerKeys.filter(key=>key === headerKey(column.label)).length > 1) throw new Error("Die Spalte „" + column.label + "“ kommt mehrfach vor.");
    }
    const indices = Object.fromEntries(csvColumns.map(column => [column.key,headerKeys.indexOf(headerKey(column.label))]));
    if (indices.id < 0 || indices.name < 0) throw new Error("Die Spalten Werkstatt-ID und Werkstattname sind erforderlich.");
    const groups = new Map(), errors = [];
    for (const [index,row] of body.entries()) {
      // The template uses one CSV record per line; quoted multiline addresses remain supported.
      const number = index + 2;
      const value = key => (row[indices[key]] ?? "").trim().replace(/^'(?=[\s]*[=+\-@])/,"");
      const id = value("id");
      if (!goodId(id)) {
        errors.push("Datensatz " + number + " · Werkstatt-ID fehlt oder ist ungültig.");
        continue;
      }
      const group = groups.get(id) ?? {id,name:"",address:"",notes:"",notesProvided:indices.notes >= 0,contacts:[],numbers:[],errors:[]};
      group.numbers.push(number);
      groups.set(id,group);
      const issues = [];
      if (row.length !== header.length) issues.push("Die Spaltenanzahl stimmt nicht mit der Kopfzeile überein.");
      for (const key of ["name","address","notes"]) {
        const cell = value(key);
        if (!cell) continue;
        if (group[key] && group[key] !== cell) issues.push("Widersprüchliche Angaben zur Werkstatt mit derselben ID.");
        else group[key] = cell;
      }
      const standard = normalized(value("standard"));
      if (!["","ja","nein","1","0","true","false","x"].includes(standard)) issues.push("Standard-E-Mail erwartet Ja oder Nein.");
      const contact = {person:value("person"),phone:value("phone"),email:value("email"),standard:["ja","1","true","x"].includes(standard)};
      if (contactIssue(contact)) issues.push(contactIssue(contact));
      if (contact.person || contact.phone || contact.email) {
        const match = group.contacts.find(entry => entry.person === contact.person && entry.phone === contact.phone && normalized(entry.email) === normalized(contact.email));
        if (match) match.standard ||= contact.standard;
        else group.contacts.push(contact);
      }
      group.errors.push(...issues.map(issue => "Datensatz " + number + " · " + issue));
    }
    for (const group of groups.values()) {
      const prefix = "Datensätze " + group.numbers.join(", ") + " · ";
      if (!group.name || group.name.length > 160 || group.address.length > 500) group.errors.push(prefix + "Werkstattname fehlt oder Name/Anschrift sind zu lang.");
      if (group.notes.length > 2000) group.errors.push(prefix + "Die Notiz ist zu lang.");
      if (group.contacts.length > 200) group.errors.push(prefix + "Mehr als 200 Kontakte.");
      if (new Set(group.contacts.filter(row=>row.standard).map(row=>normalized(row.email))).size > 1) group.errors.push(prefix + "Mehrere Standard-E-Mail-Adressen.");
      errors.push(...group.errors);
      const exact = entries.find(item => item.id === group.id);
      group.matches = exact ? [] : entries.filter(item => normalized(item.name) === normalized(group.name));
      group.target = exact?.id ?? (group.matches.length ? "" : group.id);
    }
    return {groups:[...groups.values()],errors};
  }

  function importSelection() {
    if (!importState) return [];
    return importState.groups.filter(group => !group.errors.length && group.target).map(group => {
      const existing = entries.find(item=>item.id === group.target);
      return {id:group.target,revision:existing?.revision,name:group.name,address:group.address,notes:group.notesProvided ? group.notes : existing?.notes ?? "",contacts:group.contacts};
    });
  }

  function updateImportStatus() {
    const selected = importSelection();
    const seen = new Set(selected.map(item=>item.id));
    const duplicate = seen.size !== selected.length;
    const countNew = selected.filter(item=>!item.revision).length;
    const pending = importState?.groups.filter(group=>!group.errors.length&&!group.target).length ?? 0;
    $("workshopImportStatus").textContent = duplicate ? "Mehrere CSV-Werkstätten sind derselben Ziel-ID zugeordnet."
      : selected.length + " bereit · " + countNew + " neu · " + (selected.length-countNew) + " Aktualisierungen" + (pending ? " · " + pending + " Zuordnungen offen" : "");
    $("commitWorkshops").disabled = duplicate || !selected.length || Boolean(pending);
  }

  function renderImport() {
    $("workshopImportErrors").replaceChildren(...(importState?.errors ?? []).map(message=>node("li","",message)));
    $("workshopImportPreview").replaceChildren(...(importState?.groups ?? []).map(group => {
      const box = node("div","workshop-preview");
      const title = node("strong","","");
      const state = () => group.errors.length ? "Fehler" : !group.target ? "Zuordnung bestätigen" : entries.some(item=>item.id === group.target) ? "Aktualisieren" : "Neu";
      const update = () => { title.textContent = (group.name || "Werkstatt ohne Namen") + " · " + state(); };
      update();
      box.append(title,node("p","history-message dim",[group.address,group.contacts.length + " Kontakte"].filter(Boolean).join(" · ")));
      if (!group.errors.length && group.matches.length) {
        const select = node("select");
        select.append(new Option("Zuordnung auswählen",""),new Option("Neue Werkstatt anlegen",group.id),
          ...group.matches.map(item=>new Option(labelFor(item),item.id)));
        select.value = group.target;
        select.addEventListener("change",() => {
          group.target = select.value;
          update();
          updateImportStatus();
        });
        box.append(labeled("Bestehende Werkstatt auswählen oder neu anlegen",select));
      }
      return box;
    }));
    updateImportStatus();
  }

  $("workshopQuery").addEventListener("input",render);
  function refreshDirectory() {
    refresh().catch(error=>{ loaded = false; $("workshopStatus").textContent = error.message; });
  }
  $("workshopsNav").addEventListener("click",refreshDirectory);
  document.addEventListener("fleet-auto-sync",() => {
    if (!$("workshopsView").hidden || $("serviceDialog").open) refreshDirectory();
  });
  $("newWorkshop").addEventListener("click",() => openEditor());
  $("addWorkshopContact").addEventListener("click",() => addContact().focus());
  $("workshopForm").addEventListener("submit",saveEditor);
  $("showWorkshopImport").addEventListener("click",() => {
    importState = null;
    $("workshopCsv").value = "";
    renderImport();
    $("workshopImportStatus").textContent = "";
    importDialog.showModal();
  });
  $("workshopTemplate").addEventListener("click",() => exportCsv([
    {id:"WS-001",name:"Musterwerkstatt",address:"Musterstraße 1, 12345 Musterstadt",person:"Kontakt Service",phone:"0123 456780",email:"service@example.com",standard:"Ja"},
    {id:"WS-001",name:"",address:"",person:"Kontakt Annahme",phone:"0123 456781",email:"annahme@example.com",standard:"Nein"}
  ],"Werkstaetten_Importvorlage.csv",csvColumns));
  $("workshopCsv").addEventListener("change",async event => {
    const file = event.target.files[0];
    importState = null;
    renderImport();
    if (!file) return;
    $("workshopImportStatus").textContent = "Datei wird geprüft …";
    try {
      const bytes = await file.arrayBuffer();
      let text;
      try { text = new TextDecoder("utf-8",{fatal:true}).decode(bytes); }
      catch { text = new TextDecoder("windows-1252").decode(bytes); }
      await refresh();
      if (event.target.files[0] !== file || !importDialog.open) return;
      importState = parseImport(text);
      renderImport();
    } catch (error) {
      if (event.target.files[0] === file) $("workshopImportStatus").textContent = error.message;
    }
  });
  $("commitWorkshops").addEventListener("click",async () => {
    if (busy || document.body.dataset.rolePreview) return;
    const selected = importSelection();
    setBusy(importDialog,true);
    const saved = [], conflicts = [];
    try {
      for (let index = 0; index < selected.length; index += 100) {
        const result = await api("PUT",{workshops:selected.slice(index,index+100)});
        saved.push(...result.saved);
        conflicts.push(...result.conflicts);
      }
      await refresh();
      importState = null;
      renderImport();
      $("workshopCsv").value = "";
      $("workshopImportStatus").textContent = saved.length + " Werkstätten gespeichert." +
        (conflicts.length ? " Nicht übernommen (Änderungskonflikt): " + conflicts.map(id => selected.find(workshop => workshop.id === id)?.name ?? "Werkstatt").join(", ") + ". Lade die CSV erneut zur Prüfung." : "");
    } catch (error) {
      importState = null;
      renderImport();
      $("workshopCsv").value = "";
      $("workshopImportStatus").textContent = saved.length + " Werkstätten gespeichert. " + error.message;
    } finally {
      setBusy(importDialog,false);
      $("commitWorkshops").disabled = true;
    }
  });
  for (const modal of [dialog,importDialog]) {
    modal.addEventListener("cancel",event => { if (busy) event.preventDefault(); });
  }

  return {refresh,search,details,labelFor,find:id=>entries.find(item=>item.id === id)};
})();
