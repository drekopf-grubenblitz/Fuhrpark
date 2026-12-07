"use strict";

(() => {
  const localTime = new Intl.DateTimeFormat("de-DE",{dateStyle:"medium",timeStyle:"medium",timeZone:"Europe/Berlin"});
  const timestamp = value => localTime.format(new Date(value)) + " (Berlin)";

  function section(container,title) {
    const box = node("section","fleet-section service-history");
    const header = node("div","history-heading");
    const heading = node("h3","",title);
    header.append(heading);
    const status = node("p","history-message dim");
    status.setAttribute("role","status");
    const list = node("ul","fleet-section-list");
    box.append(header,status,list);
    container.replaceChildren(box);
    container.hidden = false;
    return {box,header,status,list};
  }

  let syncVehicleComments, syncServiceComments, syncVehicleDocuments;

  function showComments(container,kind,id) {
    container.hidden = !id;
    if (!id) {
      container.replaceChildren();
      return;
    }
    const {box,status,list} = section(container,"Interne Kommentare");
    const entry = node("div","fleet-comment-editor");
    const text = node("textarea");
    text.rows = 3;
    text.maxLength = 4000;
    text.placeholder = "Interne Notiz für den Fuhrpark …";
    const save = button("Kommentar hinzufügen","button primary",() => {
      if (!text.value.trim()) {
        status.textContent = "Gib einen Kommentar ein.";
        text.focus();
        return;
      }
      change("POST",{text:text.value},true);
    });
    entry.append(labeled("Neuer Kommentar",text),save);
    box.append(entry);
    status.textContent = "Kommentare werden geladen …";
    let version = "";
    let pending = false;
    let request = 0;

    function commentItem(comment,events,canDelete) {
      const row = node("li","fleet-comment");
      const date = node("small","",comment.author + " · " + timestamp(comment.authored_at));
      row.append(date);
      if (comment.deleted_at) {
        row.append(node("p","dim","Kommentar gelöscht · " + comment.deleted_by + " · " + timestamp(comment.deleted_at)));
      } else {
        row.append(node("p",comment.crossed ? "crossed" : "",comment.text));
        const actions = node("div","actions");
        actions.append(button(comment.crossed ? "Durchstreichung aufheben" : "Durchstreichen","button fleet-comment-write",() => {
          change("PUT",{id:comment.id,revision:comment.revision,crossed:!comment.crossed});
        }));
        if (comment.crossed) actions.append(node("span","pill neutral","Durchgestrichen"));
        if (canDelete) actions.append(button("Löschen","button danger-outline fleet-comment-write",() => {
          if (window.confirm("Kommentar endgültig löschen? Die Löschung bleibt in der Chronik sichtbar.")) {
            change("DELETE",{id:comment.id,revision:comment.revision,confirmed:true});
          }
        }));
        row.append(actions);
      }
      if (events.length) {
        const history = node("details");
        history.open = true;
        history.append(node("summary","","Verlauf (" + events.length + ")"));
        const items = node("ul");
        for (const event of events) items.append(node("li","",timestamp(event.occurred_at) + " · " + event.author + " · " +
          (event.action === "crossed" ? "Durchgestrichen" : "Durchstreichung aufgehoben")));
        history.append(items);
        row.append(history);
      }
      return row;
    }
    async function load(message = "") {
      const current = ++request;
      try {
        const {comments,events,canDelete} = await fleetApi.comments(kind,id);
        if (current !== request || !box.isConnected) return;
        const signature = JSON.stringify([canDelete,comments.map(comment=>[comment.id,comment.revision])]);
        if (signature === version && !message) return;
        version = signature;
        const byComment = new Map();
        for (const event of events) {
          if (!byComment.has(event.comment_id)) byComment.set(event.comment_id,[]);
          byComment.get(event.comment_id).push(event);
        }
        list.replaceChildren(...comments.map(comment=>commentItem(comment,byComment.get(comment.id) ?? [],canDelete)));
        status.textContent = message || (comments.length ? comments.length + (comments.length === 1 ? " Kommentar" : " Kommentare") : "Noch keine Kommentare.");
      } catch (error) {
        if (current === request) {
          version = "";
          status.textContent = error.message;
        }
      }
    }
    async function change(method,payload,clear) {
      if (pending) return;
      pending = true;
      save.disabled = true;
      try {
        await fleetApi.comments(kind,id,method,payload);
        if (clear) text.value = "";
        await load(clear ? "Kommentar gespeichert." : method === "DELETE" ? "Kommentar gelöscht." : "Änderung in der Historie gespeichert.");
      } catch (error) {
        status.textContent = error.message;
      } finally {
        pending = false;
        save.disabled = false;
      }
    }
    load();
    return () => {if (!pending) load();};
  }

  function showDocuments(id) {
    const container = $("vehicleDocuments");
    container.hidden = !id;
    if (!id) { container.replaceChildren(); return; }
    const {header,status,list} = section(container,"Fahrzeugdateien");
    const picker = input("file");
    picker.multiple = true;
    const label = labeled("Dateien hinzufügen",picker);
    label.classList.add("fleet-file-write");
    header.append(label);
    let busy = false;
    let fileVersion = "";
    let request = 0;

    async function load() {
      const current = ++request;
      try {
        const {record} = await fleetApi.records("vehicles",{id});
        if (current !== request || !list.isConnected) return;
        const signature = JSON.stringify(record.attachments ?? []);
        if (signature === fileVersion) return;
        fileVersion = signature;
        renderFiles(record);
        status.textContent = record.attachments?.length ? "" : "Noch keine Fahrzeugdateien hinterlegt.";
      } catch (error) {
        if (current === request) {
          fileVersion = "";
          status.textContent = error.message;
        }
      }
    }
    function renderFiles(record) {
      list.replaceChildren(...(record.attachments ?? []).map(file => {
        const row = node("li","fleet-file");
        const link = node("a","workshop-contact-link",file.name);
        link.href = fleetApi.fileUrl("vehicles",id,file.fileId);
        link.download = file.name;
        const remove = button("Datei entfernen","button danger-outline fleet-file-write",async () => {
          if (busy || !window.confirm("„" + file.name + "“ aus der gemeinsamen Fahrzeugakte entfernen?")) return;
          busy = true;
          picker.disabled = true;
          try {
            await updateRecords(rows=>rows.map(vehicle=>vehicle.id === id
              ? {...vehicle,attachments:(vehicle.attachments ?? []).filter(item=>item.fileId !== file.fileId)} : vehicle));
            await load();
          } finally {
            busy = false;
            picker.disabled = false;
          }
        });
        row.append(link,remove);
        return row;
      }));
    }
    picker.addEventListener("change",async () => {
      const files = [...picker.files];
      if (!files.length || busy) return;
      busy = true;
      picker.disabled = true;
      status.textContent = "Dateien werden gespeichert …";
      try {
        const uploaded = [];
        for (const file of files) uploaded.push(await fleetApi.upload("vehicles",id,file,file.name));
        await updateRecords(rows => {
          if (!rows.some(vehicle=>vehicle.id === id)) throw new Error("Das Fahrzeug wurde zwischenzeitlich gelöscht.");
          return rows.map(vehicle=>vehicle.id === id
            ? {...vehicle,attachments:[...(vehicle.attachments ?? []),...uploaded]} : vehicle);
        });
        await load();
      } catch (error) {
        status.textContent = error.message;
      } finally {
        picker.value = "";
        picker.disabled = false;
        busy = false;
      }
    });
    load();
    return () => {if (!busy) load();};
  }

  $("vehicleDialog").addEventListener("vehicle-opened",() => {
    syncVehicleDocuments = showDocuments(editing.id);
    syncVehicleComments = showComments($("vehicleComments"),"vehicles",editing.id);
  });
  document.addEventListener("fleet-service-opened",event => {
    syncServiceComments = showComments($("serviceComments"),"services",event.detail);
  });
  document.addEventListener("fleet-auto-sync",() => {
    if ($("vehicleDialog").open && !$("vehicleComments").hidden) {
      syncVehicleComments?.();
      syncVehicleDocuments?.();
    }
    if ($("serviceDialog").open && !$("serviceComments").hidden) syncServiceComments?.();
  });
})();
