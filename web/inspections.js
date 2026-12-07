"use strict";

(() => {
  const dialog = $("inspectionDialog");
  const form = $("inspectionForm");
  const deleteDialog = $("deleteInspectionDialog");
  const changes = typeof BroadcastChannel === "function" ? new BroadcastChannel("dg-inspections") : null;
  let draft, revision, currentVehicle, pads = [];
  let busy = false;
  let dirty = false;
  let listRequest = 0;

  async function vehicleInspections(vehicleId) {
    return (await fleetApi.records("inspections",{vehicle:vehicleId})).records;
  }

  function saveRecord(record, previous, remove) {
    return fleetApi.save("inspections",record,{id:record.id,revision:previous},remove);
  }

  function downloadPdf(record) {
    const link = node("a");
    link.href = fleetApi.fileUrl("inspections",record.id,record.pdf.fileId);
    link.download = record.pdf.name;
    link.click();
  }

  function openInspectionPhotos(record) {
    const cards = [];
    for (const point of record.items) {
      for (const photo of record.results[point.id]?.photos ?? []) {
        const card = node("div","inspection-archive-photo");
        const img = node("img");
        img.alt = photo.name;
        img.src = fleetApi.fileUrl("inspections",record.id,photo.fileId);
        const link = node("a","workshop-contact-link",photo.name);
        link.href = img.src;
        link.download = photo.name;
        card.append(node("strong","",point.label),img,link);
        cards.push(card);
      }
    }
    $("inspectionPhotosList").replaceChildren(...cards);
    $("inspectionPhotosDialog").showModal();
  }

  async function refreshList() {
    if (!$("vehicleDialog").open || !editing) return;
    const vehicleId = editing.id;
    const sequence = ++listRequest;
    const list = $("inspectionList");
    const message = $("inspectionListMessage");
    try {
      const entries = await vehicleInspections(vehicleId);
      if (sequence !== listRequest || !$("vehicleDialog").open || editing?.id !== vehicleId) return;
      const version = JSON.stringify(entries.map(record=>[record.id,record.revision]));
      if (list.dataset.version === version && !message.dataset.error) return;
      list.dataset.version = version;
      delete message.dataset.error;
      entries.sort((a, b) => (b.completedAt || b.createdAt).localeCompare(a.completedAt || a.createdAt));
      list.replaceChildren(...entries.map(record => {
        const item = node("li", "history-entry inspection-list-entry");
        const identity = node("div");
        identity.append(node("strong", "", record.catalog + " · " + (record.completedAt ? "Abgeschlossen" : "Entwurf")));
        identity.append(node("p", "history-message dim", inspectionDate(record.completedAt || record.createdAt)));
        const action = record.completedAt
          ? button("PDF herunterladen", "button", () => downloadPdf(record))
          : button("Entwurf öffnen", "button", () => openInspection(editing, record));
        action.setAttribute("aria-label", action.textContent + " · " + record.number);
        const actions = node("div","actions");
        actions.append(action);
        if (record.completedAt && Object.values(record.results ?? {}).some(answer=>answer.photos?.length)) {
          actions.append(button("Fotos ansehen","button",() => openInspectionPhotos(record)));
        }
        item.append(identity,actions);
        return item;
      }));
      message.textContent = entries.length ? "" : "Für dieses Fahrzeug sind noch keine Kontrollen erfasst.";
    } catch {
      if (sequence === listRequest) {
        message.dataset.error = "true";
        message.textContent = "Die Fahrzeugkontrollen konnten nicht geladen werden.";
      }
    }
  }

  async function openInspection(vehicle, record = null) {
    if (busy || dialog.open || !vehicle) return;
    if (record) {
      try {
        busy = true;
        record = await fleetApi.hydrateInspection(structuredClone(record));
        if (!$("vehicleDialog").open || editing?.id !== vehicle.id) return;
      } catch (error) {
        notify(error.message);
        return;
      } finally {
        busy = false;
      }
    }
    currentVehicle = vehicle;
    draft = record;
    revision = record?.revision;
    dirty = false;
    $("inspectionSubtitle").textContent = vehicle.plate;
    showError();
    $("inspectionChoice").hidden = Boolean(draft);
    $("inspectionContent").hidden = !draft;
    $("saveInspection").hidden = !draft;
    $("finishInspection").hidden = !draft;
    $("deleteInspection").hidden = !revision;
    if (draft) renderInspection();
    dialog.querySelector(".dialog-body").scrollTop = 0;
    dialog.showModal();
  }

  function startCatalog(catalog) {
    const now = new Date();
    const id = crypto.randomUUID();
    draft = {
      id, number:"FK-" + now.toISOString().slice(0, 10).replaceAll("-", "") + "-" + id.slice(0, 8).toUpperCase(),
      vehicleId:currentVehicle.id, plate:currentVehicle.plate, company:currentVehicle.company ?? "",
      vehicle:[currentVehicle.make, currentVehicle.model].filter(Boolean).join(" "),
      catalog, items:structuredClone(inspectionCatalogs[catalog]), createdAt:now.toISOString(),
      results:{}, signers:{driver:{name:"",strokes:[]}, reviewer:{name:"",strokes:[]}}
    };
    dirty = true;
    $("inspectionChoice").hidden = true;
    $("inspectionContent").hidden = false;
    $("saveInspection").hidden = false;
    $("finishInspection").hidden = false;
    renderInspection();
    $("inspectionProgress").focus();
  }

  function renderInspection() {
    $("inspectionSubtitle").textContent = draft.plate + " · Checkliste " + draft.catalog;
    const points = $("inspectionPoints");
    points.replaceChildren();
    let name = "";
    let group;
    for (const point of draft.items) {
      if (point.section !== name) {
        name = point.section;
        group = node("details", "inspection-group");
        group.open = !points.childElementCount;
        group.append(node("summary", "", name));
        points.append(group);
      }
      const field = fieldGroup(point.label, node("div", "inspection-options"));
      field.id = "inspection-" + point.id;
      field.className = "inspection-point";
      const result = draft.results[point.id] ??= {status:"",extra:"",comment:""};
      const options = field.querySelector(".inspection-options");
      for (const [status, caption] of Object.entries(inspectionStatus)) {
        if (status === "na" && point.safety) continue;
        const radio = input("radio");
        radio.name = "check-" + point.id;
        radio.value = status;
        radio.checked = status === result.status;
        const label = node("label");
        label.append(radio, node("span", "", caption));
        options.append(label);
        radio.addEventListener("change", () => {
          result.status = status;
          markChanged();
          commentLabel.textContent = status === "na" || status === "bad" ? "Bemerkung / Begründung *" : "Bemerkung";
          progress();
        });
      }
      if (point.extra) {
        const additional = input(point.extra, result.extra);
        additional.maxLength = 200;
        additional.addEventListener("input", () => { result.extra = additional.value; markChanged(); });
        field.append(labeled(point.extra === "date" ? "Datum" : "Zusatzangabe", additional));
      }
      const comment = node("textarea");
      comment.rows = 2;
      comment.maxLength = 500;
      comment.value = result.comment;
      comment.addEventListener("input", () => { result.comment = comment.value; markChanged(); });
      const caption = result.status === "na" || result.status === "bad" ? "Bemerkung / Begründung *" : "Bemerkung";
      const wrapper = labeled(caption, comment);
      const commentLabel = wrapper.firstElementChild;
      field.append(wrapper, photoFields(result));
      group.append(field);
    }
    pads = ["driver", "reviewer"].map(key => signaturePad(key, key === "driver" ? "Fahrer" : "Fuhrparkverantwortliche Person / Prüfer"));
    $("inspectionSignatureFields").replaceChildren(...pads.map(pad => pad.box));
    progress();
  }

  async function preparePhoto(file) {
    const image = await createImageBitmap(file);
    try {
      const resize = Math.min(1, 1500 / Math.max(image.width, image.height));
      const canvas = node("canvas");
      canvas.width = Math.max(1, Math.round(image.width * resize));
      canvas.height = Math.max(1, Math.round(image.height * resize));
      const context = canvas.getContext("2d", {alpha:false});
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return {name:file.name, width:canvas.width, height:canvas.height, jpeg:canvas.toDataURL("image/jpeg", .82)};
    } finally {
      image.close();
    }
  }

  function photoFields(result) {
    const area = node("div", "inspection-photos");
    const picker = input("file");
    picker.accept = "image/*";
    picker.multiple = true;
    const label = labeled("Fotos hinzufügen", picker);
    label.classList.add("inspection-photo-picker");
    const list = node("ul", "inspection-photo-list");
    const feedback = node("p", "inline-error");
    feedback.setAttribute("role", "status");
    feedback.hidden = true;

    function renderPhotos() {
      list.replaceChildren(...(result.photos ?? []).map((photo, index) => {
        const item = node("li");
        const preview = node("img");
        preview.src = photo.jpeg;
        preview.alt = photo.name;
        const remove = button("Entfernen", "button danger-outline", () => {
          result.photos.splice(index, 1);
          markChanged();
          renderPhotos();
          picker.focus();
        });
        remove.setAttribute("aria-label", photo.name + " entfernen");
        item.append(preview, node("span", "", photo.name), remove);
        return item;
      }));
      label.firstElementChild.textContent = result.photos?.length
        ? "Fotos hinzufügen (" + result.photos.length + " vorhanden)" : "Fotos hinzufügen";
      list.hidden = !list.childElementCount;
    }

    picker.addEventListener("change", async () => {
      const files = [...picker.files];
      if (!files.length || busy) return;
      picker.value = "";
      setBusy(true);
      feedback.textContent = "Fotos werden verarbeitet …";
      feedback.classList.remove("inline-error");
      feedback.classList.add("history-message");
      feedback.hidden = false;
      const failed = [];
      try {
        for (const file of files) {
          try {
            const photo = await preparePhoto(file);
            (result.photos ??= []).push(photo);
            markChanged();
          } catch {
            failed.push(file.name);
          }
        }
        renderPhotos();
        feedback.hidden = !failed.length;
        if (failed.length) {
          feedback.classList.add("inline-error");
          feedback.textContent = "Diese Fotos konnten nicht geöffnet werden. Verwende z. B. JPG, PNG oder WebP: " + failed.join(", ");
        }
      } finally {
        setBusy(false);
        picker.focus();
      }
    });
    area.append(label, list, feedback);
    renderPhotos();
    return area;
  }

  function progress() {
    const answered = draft.items.filter(point => draft.results[point.id]?.status).length;
    $("inspectionProgress").textContent = answered + " von " + draft.items.length + " Prüfpunkten bewertet";
  }

  function markChanged() {
    dirty = true;
    for (const pad of pads) pad.clear();
  }

  function signaturePad(key, title) {
    const signer = draft.signers[key];
    const box = node("div", "inspection-signature");
    const name = input("text", signer.name);
    name.maxLength = 120;
    name.autocomplete = "off";
    name.addEventListener("input", () => {
      signer.name = name.value;
      markChanged();
    });
    const canvas = node("canvas");
    canvas.width = 750;
    canvas.height = 250;
    canvas.setAttribute("aria-label", "Unterschriftsfeld " + title + " (Maus, Touch oder Stift)");
    const context = canvas.getContext("2d");
    const controls = node("div", "actions");
    const stamp = node("span", "dim");
    let pointer, activeStroke;
    function draw() {
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.strokeStyle = "#16352a";
      context.lineWidth = 3.8;
      context.lineCap = "round";
      context.lineJoin = "round";
      for (const stroke of [...signer.strokes, ...(activeStroke ? [activeStroke] : [])]) {
        context.beginPath();
        stroke.forEach(([x, y], i) => context[i ? "lineTo" : "moveTo"](x * canvas.width, y * canvas.height));
        context.stroke();
      }
      stamp.textContent = signer.signedAt ? inspectionDate(signer.signedAt) : "Unterschrift ausstehend";
    }
    function clear() {
      if (!signer.strokes.length && !activeStroke) return;
      signer.strokes = [];
      delete signer.signedAt;
      pointer = activeStroke = undefined;
      draw();
    }
    function coordinate(event) {
      const rect = canvas.getBoundingClientRect();
      return [[event.clientX - rect.left, rect.width], [event.clientY - rect.top, rect.height]]
        .map(([value, scale]) => Math.max(0, Math.min(1, value / scale)));
    }
    canvas.addEventListener("pointerdown", event => {
      if (busy || pointer !== undefined || event.button !== 0) return;
      const invalid = incompletePoint();
      if (invalid) {
        showError("Bitte unterzeichne erst nach vollständiger Prüfung.", invalid);
        return;
      }
      if (!name.value.trim()) {
        showError("Bitte zuerst den Namen eingeben.", name);
        return;
      }
      showError();
      pointer = event.pointerId;
      activeStroke = [coordinate(event)];
      canvas.setPointerCapture(pointer);
    });
    canvas.addEventListener("pointermove", event => {
      if (pointer !== event.pointerId) return;
      const next = coordinate(event);
      const previous = activeStroke.at(-1);
      if (Math.hypot(next[0] - previous[0], next[1] - previous[1]) < 0.002) return;
      activeStroke.push(next);
      draw();
    });
    canvas.addEventListener("pointerup", event => {
      if (pointer !== event.pointerId) return;
      if (activeStroke.length > 1) {
        signer.strokes.push(activeStroke);
        signer.signedAt = new Date().toISOString();
        dirty = true;
      }
      pointer = activeStroke = undefined;
      draw();
    });
    canvas.addEventListener("lostpointercapture", event => {
      if (pointer !== event.pointerId) return;
      pointer = activeStroke = undefined;
      draw();
    });
    controls.append(stamp, button("Unterschrift löschen", "button", () => { clear(); dirty = true; }));
    box.append(labeled("Name · " + title, name), canvas, controls);
    draw();
    return {box, clear, name};
  }

  function incompletePoint() {
    const missing = draft.items.find(point => {
      const result = draft.results[point.id];
      return !result.status || (result.status !== "ok" && !result.comment.trim());
    });
    return missing ? $("inspection-" + missing.id) : null;
  }

  function showError(message = "", target) {
    $("inspectionError").textContent = message;
    $("inspectionError").hidden = !message;
    if (target) {
      const group = target.closest("details");
      if (group) group.open = true;
      const focus = target.matches("input") ? target : target.querySelector("input");
      focus?.focus();
      if (target.tagName === "FIELDSET") target.scrollIntoView({block:"center"});
    } else if (message) {
      $("inspectionError").scrollIntoView({block:"nearest"});
    }
  }

  function setBusy(value) {
    busy = value;
    for (const modal of [dialog, deleteDialog]) modal.setAttribute("aria-busy", String(value));
    for (const control of [...form.elements, ...deleteDialog.querySelectorAll("button")]) control.disabled = value;
  }

  async function persist({complete = false, remove = false} = {}) {
    if (busy || !draft) return;
    if (complete) {
      const missing = incompletePoint();
      if (missing) {
        showError("Bewerte alle Prüfpunkte und begründe Mängel oder „Nicht zutreffend“.", missing);
        return;
      }
      const signers = Object.values(draft.signers);
      const missingSigner = signers.findIndex(signer => !signer.name.trim() || !signer.signedAt || !signer.strokes.length);
      if (missingSigner >= 0) {
        showError("Für den Abschluss fehlen Name oder Unterschrift. Beide Personen müssen unterzeichnen.", pads[missingSigner].name);
        return;
      }
    }
    showError();
    $("deleteInspectionError").hidden = true;
    setBusy(true);
    try {
      const record = {...draft, revision:crypto.randomUUID()};
      if (complete) {
        record.completedAt = new Date().toISOString();
        record.pdf = inspectionPdf(record);
      }
      await saveRecord(record, revision, remove);
      dirty = false;
      if (remove) deleteDialog.close();
      dialog.close();
      changes?.postMessage(currentVehicle.id);
      refreshList();
      $("inspectionsTitle").focus({preventScroll:true});
      notify(remove ? "Entwurf gelöscht" : complete ? "Kontrolle abgeschlossen und PDF abgelegt" : "Entwurf gespeichert");
    } catch (error) {
      const message = error.name === "QuotaExceededError" ? "Der Browserspeicher ist voll." : error.message;
      if (remove) {
        $("deleteInspectionError").textContent = message;
        $("deleteInspectionError").hidden = false;
      } else {
        showError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  document.addEventListener("fleet-auto-sync", refreshList);
  $("vehicleDialog").addEventListener("vehicle-opened", () => {
    $("inspectionList").replaceChildren();
    delete $("inspectionList").dataset.version;
    $("inspectionListMessage").textContent = "Fahrzeugkontrollen werden geladen …";
    refreshList();
  });
  changes?.addEventListener("message", event => {
    if (event.data === editing?.id) refreshList();
  });
  $("startInspection").addEventListener("click", () => openInspection(editing));
  for (const [name, items] of Object.entries(inspectionCatalogs)) {
    $("inspectionCatalogOptions").append(button(name + " · " + items.length + " Prüfpunkte", "button", () => startCatalog(name)));
  }
  $("saveInspection").addEventListener("click", () => persist());
  form.addEventListener("submit", event => { event.preventDefault(); persist({complete:true}); });
  $("deleteInspection").addEventListener("click", () => {
    $("deleteInspectionError").hidden = true;
    deleteDialog.showModal();
  });
  $("confirmDeleteInspection").addEventListener("click", () => persist({remove:true}));
  deleteDialog.addEventListener("cancel", event => { if (busy) event.preventDefault(); });
  function closeInspection() {
    if (!busy && (!dirty || window.confirm("Ungespeicherte Eingaben verwerfen?"))) dialog.close();
  }
  $("closeInspection").addEventListener("click", closeInspection);
  dialog.addEventListener("cancel", event => { event.preventDefault(); closeInspection(); });
})();
