"use strict";

function serviceOrderStage(order) {
  if (order.closed) return "closed";
  if (order.confirmed) return "confirmed";
  if (order.planned) return "planned";
  if (order.desired || order.repairWish) return "requested";
  return "open";
}

(() => {
  const statusLabels = {
    open:"Offen", requested:"Termin gewünscht", planned:"Termin geplant",
    confirmed:"Termin bestätigt", closed:"Erledigt"
  };
  const statusColors = {open:"neutral", requested:"neutral", planned:"soon", confirmed:"ok", closed:"neutral"};
  const suggestions = ["Inspektion", "Wartung", "Reparatur", "Reifenwechsel", "Hauptuntersuchung", "Sicherheitsprüfung"];
  const dateTimeFormat = new Intl.DateTimeFormat("de-DE", {dateStyle:"short", timeStyle:"short", timeZone:"UTC"});
  const form = $("serviceForm");
  const orderDialog = $("serviceDialog");
  const deleteDialog = $("deleteServiceDialog");
  const changes = typeof BroadcastChannel === "function" ? new BroadcastChannel("dg-fuhrpark-service-changes") : null;
  let orders = [];
  let activeOrder;
  let attachments = [];
  let loadError = false;
  let loading = false;
  let writing = false;

  async function getOrders() {
    return (await fleetApi.records("services")).records;
  }

  function writeOrder(order, previous, remove = false) {
    return fleetApi.save("services",order,previous,remove);
  }



  function appointment(value) {
    if (!value) return "–";
    return value.includes("T")
      ? dateTimeFormat.format(new Date(value + "Z"))
      : dateFormat.format(new Date(value + "T00:00:00Z"));
  }

  function vehicleName(order) {
    return records.find(row => row.id === order.vehicleId)?.plate ?? order.plate;
  }

  function vehicleChoices(extraOrders = []) {
    const choices = new Map(records.map(row => [row.id, row.plate]));
    for (const order of extraOrders) {
      if (!choices.has(order.vehicleId)) choices.set(order.vehicleId, order.plate + " · Fahrzeug gelöscht");
    }
    return [...choices].sort((a, b) => collator.compare(a[1], b[1]));
  }

  function fillVehicleSelect(control, empty, choices, selected) {
    control.replaceChildren(new Option(empty, ""), ...choices.map(([id, label]) => new Option(label, id)));
    control.value = selected && choices.some(([id]) => id === selected) ? selected : "";
  }

  function orderRow(order) {
    const status = serviceOrderStage(order);
    const row = node("tr");
    const plate = node("td");
    plate.append(node("span", "plate", vehicleName(order)));
    const subject = node("td");
    subject.append(button(order.type, "service-link", () => openOrder(order)));
    if (order.description) {
      const description = node("p", "service-summary dim", order.description);
      description.title = order.description;
      subject.append(description);
    }
    const progress = node("td");
    progress.append(node("span", "pill " + statusColors[status], statusLabels[status]));
    row.append(plate, subject, progress, ...[order.repairWish || order.desired, order.planned, order.plannedEnd, order.confirmed].map(value => node("td", "", appointment(value))));
    row.append(node("td", "dim", order.attachments?.length ? String(order.attachments.length) : "–"));
    return row;
  }

  function renderOrders() {
    const filter = $("serviceVehicleFilter");
    fillVehicleSelect(filter, "Alle Fahrzeuge", vehicleChoices(orders), filter.value);
    const query = normalized($("serviceQuery").value);
    const status = $("serviceStatusFilter").value;
    const visible = orders.filter(order => {
      const searchable = normalized([vehicleName(order), order.type, order.description].join(" "));
      return (!query || searchable.includes(query) || (compact(query) && compact(vehicleName(order)).includes(compact(query))))
        && (!status || (status === "undated" ? !order.closed && !calendarServiceAppointment(order) : serviceOrderStage(order) === status))
        && (!filter.value || order.vehicleId === filter.value);
    });
    $("serviceCount").textContent = loading ? "Aufträge werden geladen …" : loadError ? "" : visible.length + " von " + orders.length + " Aufträgen";
    $("serviceRows").replaceChildren(...visible.map(orderRow));
    $("serviceScroll").hidden = !visible.length || loadError;
    $("serviceEmpty").hidden = Boolean(visible.length && !loadError) || loading;
    $("serviceEmptyTitle").textContent = loadError ? "Aufträge konnten nicht geladen werden" : orders.length ? "Keine passenden Aufträge" : "Noch keine Serviceaufträge";
    $("serviceEmptyMessage").textContent = loadError ? "Versuche, die lokal gespeicherten Aufträge erneut zu laden." : orders.length ? "Ändere die Suche oder die Filter." : "Lege einen Auftrag für ein Fahrzeug aus deinem Bestand an.";
    $("serviceEmptyAction").textContent = loadError ? "Erneut laden" : orders.length ? "Filter zurücksetzen" : "Auftrag anlegen";
  }

  function historyEntry(order) {
    const item = node("li", "history-entry");
    const heading = node("div", "history-entry-heading");
    const open = button(order.type, "service-link", () => openOrder(order));
    open.dataset.historyOrder = order.id;
    const status = serviceOrderStage(order);
    heading.append(open, node("span", "pill " + statusColors[status], statusLabels[status]));
    item.append(heading);
    if (order.description) item.append(node("p", "history-description dim", order.description));

    const dates = node("dl", "history-dates");
    for (const [label, value] of [
      ["Wunschdatum Reparatur", order.repairWish], ["Wunsch", order.desired], ["Geplant von", order.planned], ["Geplant bis", order.plannedEnd], ["Bestätigt", order.confirmed]
    ]) {
      if (!value) continue;
      const date = node("div");
      date.append(node("dt", "dim", label), node("dd", "", appointment(value)));
      dates.append(date);
    }
    if (dates.childElementCount) item.append(dates);
    const workshop = workshopDirectory.find(order.workshopId);
    if (workshop) item.append(node("p","history-message dim",workshop.name));
    return item;
  }

  function renderVehicleHistory() {
    if (!$("vehicleDialog").open || !editing) return;
    const message = $("historyMessage");
    const count = $("historyCount");
    const list = $("historyOrders");
    $("retryHistory").hidden = !loadError || loading;
    if (loading) {
      message.textContent = "Servicehistorie wird geladen …";
      return;
    }
    const lastFocus = document.activeElement?.dataset.historyOrder;
    const historyDate = order => order.confirmed || order.planned || order.repairWish || order.desired || "";
    const history = loadError ? [] : orders
      .filter(order => order.vehicleId === editing.id)
      .sort((a, b) => historyDate(b).localeCompare(historyDate(a)) || b.updatedAt.localeCompare(a.updatedAt));
    count.hidden = !history.length;
    count.textContent = history.length === 1 ? "1 Auftrag" : history.length + " Aufträge";
    message.textContent = loadError ? "Die Servicehistorie konnte nicht geladen werden."
      : history.length ? "" : "Für dieses Fahrzeug sind noch keine Serviceaufträge erfasst.";
    list.replaceChildren(...history.map(historyEntry));
    if (lastFocus) {
      const replacement = [...list.querySelectorAll("button")].find(control => control.dataset.historyOrder === lastFocus);
      (replacement ?? $("historyTitle")).focus({preventScroll:true});
    }
  }

  const calendar = createServiceCalendar({openOrder, vehicleName, appointment});
  let loadSequence = 0;
  async function refreshOrders(background = false) {
    if (background && (loading || writing)) return;
    const sequence = ++loadSequence;
    loading = true;
    if (!background) {
      renderOrders();
      renderVehicleHistory();
      calendar.render(orders, {loading, loadError});
    }
    try {
      const entries = await getOrders();
      if (sequence !== loadSequence) return;
      if (background && !loadError && sameFleetRecords(orders,entries)) {
        loading = false;
        return;
      }
      orders = entries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      loadError = false;
    } catch {
      if (sequence !== loadSequence) return;
      loadError = true;
    }
    loading = false;
    renderOrders();
    renderVehicleHistory();
    calendar.render(orders, {loading, loadError});
  }

  function switchView(view, vehicleId = "") {
    for (const section of ["vehicles", "services", "calendar", "workshops", "analytics", "handbook", "users"]) {
      $(section + "View").hidden = section !== view;
      if (section === view) $(section + "Nav").setAttribute("aria-current", "page");
      else $(section + "Nav").removeAttribute("aria-current");
    }
    if (view === "services") {
      fillVehicleSelect($("serviceVehicleFilter"), "Alle Fahrzeuge", vehicleChoices(orders), vehicleId);
      $("serviceQuery").value = "";
      $("serviceStatusFilter").value = "";
      $("servicesTitle").focus({preventScroll:true});
    }
    if (view === "calendar") $("calendarTitle").focus({preventScroll:true});
    if (view === "services" || view === "calendar") refreshOrders();
    if (view === "workshops") $("workshopsTitle").focus({preventScroll:true});
    if (view === "analytics" || view === "handbook") $(view + "Title").focus({preventScroll:true});
    if (view === "users") $("usersTitle").focus({preventScroll:true});
  }

  function showError(id, message = "") {
    const field = $(id);
    field.textContent = message;
    field.hidden = !message;
  }

  function updateFormStatus() {
    const state = Object.fromEntries(new FormData(form));
    $("serviceFormStatus").textContent = statusLabels[serviceOrderStage(state)];
    $("confirmPlanned").disabled = writing || !$("servicePlanned").value || $("servicePlanned").value === $("serviceConfirmed").value;
  }

  function downloadAttachment(attachment) {
    const link = node("a");
    const local = attachment.blob instanceof Blob;
    const url = local ? URL.createObjectURL(attachment.blob) : fleetApi.fileUrl("services",activeOrder.id,attachment.fileId);
    link.href = url;
    link.download = attachment.name;
    link.click();
    if (local) setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function renderAttachments() {
    const list = $("serviceAttachments");
    list.replaceChildren(...attachments.map(attachment => {
      const row = node("li");
      const download = button(attachment.name, "service-link attachment-name", () => downloadAttachment(attachment));
      download.setAttribute("aria-label", attachment.name + " herunterladen");
      const remove = button("Entfernen", "button danger-outline", () => {
        attachments = attachments.filter(file => file !== attachment);
        renderAttachments();
      });
      remove.setAttribute("aria-label", attachment.name + " entfernen");
      remove.disabled = writing;
      row.append(download, remove);
      return row;
    }));
    list.hidden = !attachments.length;
  }

  function openOrder(order = null, vehicleId = "") {
    if (!order && !records.length) {
      switchView("vehicles");
      openVehicle();
      notify("Lege zuerst ein Fahrzeug für den Serviceauftrag an.");
      return;
    }
    if ($("serviceVehicleFilter").value && !records.some(row => row.id === $("serviceVehicleFilter").value)) {
      $("serviceVehicleFilter").value = "";
    }
    activeOrder = order;
    attachments = order ? [...(order.attachments ?? [])] : [];
    form.reset();
    const availableVehicles = vehicleChoices(order ? [order] : []);
    fillVehicleSelect($("serviceVehicle"), "Fahrzeug auswählen", availableVehicles, order?.vehicleId ?? (vehicleId || $("serviceVehicleFilter").value));
    const knownTypes = [...new Set([...suggestions, ...orders.map(item => item.type)])].sort(collator.compare);
    $("serviceTypes").replaceChildren(...knownTypes.map(type => new Option(type, type)));
    for (const name of ["type", "description", "desired", "planned", "plannedEnd", "confirmed", "repairWish"]) {
      form.elements.namedItem(name).value = order?.[name] ?? "";
    }
    $("serviceClosed").checked = Boolean(order?.closed);
    $("serviceClosedField").hidden = !order;
    $("serviceDialogTitle").textContent = order ? order.type + " · " + vehicleName(order) : "Serviceauftrag anlegen";
    $("deleteService").hidden = !order;
    showError("serviceFormError");
    updateFormStatus();
    renderAttachments();
    orderDialog.showModal();
    serviceExtras.open(order);
    document.dispatchEvent(new CustomEvent("fleet-service-opened",{detail:order?.id ?? ""}));
  }

  function setWriting(busy) {
    writing = busy;
    orderDialog.setAttribute("aria-busy", String(busy));
    deleteDialog.setAttribute("aria-busy", String(busy));
    for (const control of form.elements) control.disabled = busy;
    $("confirmDeleteService").disabled = busy;
    for (const control of deleteDialog.querySelectorAll("[data-close]")) control.disabled = busy;
    if (!busy) updateFormStatus();
    renderAttachments();
  }

  function publishChange() {
    changes?.postMessage("updated");
    refreshOrders();
  }

  async function saveOrder(event) {
    event.preventDefault();
    if (writing || serviceExtras.checking()) return;
    const {vehicleId, type, description, desired, planned, plannedEnd, confirmed, workshopId, repairWish, closed} = Object.fromEntries(new FormData(form));
    const previous = activeOrder;
    const vehicle = records.find(row => row.id === vehicleId);
    if (!vehicle && (!previous || previous.vehicleId !== vehicleId)) {
      showError("serviceFormError", "Wähle ein Fahrzeug aus deinem Bestand.");
      return;
    }
    if (!type.trim()) {
      showError("serviceFormError", "Gib eine Serviceart ein.");
      $("serviceType").focus();
      return;
    }
    if (plannedEnd && (!planned || plannedEnd < planned)) {
      showError("serviceFormError", planned ? "„Geplant bis“ darf nicht vor „Geplant von“ liegen." : "Trage zu „Geplant bis“ auch einen Starttermin ein.");
      $(planned ? "servicePlannedEnd" : "servicePlanned").focus();
      return;
    }
    const positions = serviceExtras.positions();
    if (positions.some(position=>!position.label.trim())) {
      showError("serviceFormError","Gib jeder Serviceposition eine Bezeichnung.");
      return;
    }
    const order = {
      id:previous?.id ?? crypto.randomUUID(), revision:crypto.randomUUID(), vehicleId,
      plate:vehicle?.plate ?? previous.plate, type:type.trim(), description:description.trim(),
      desired, planned, plannedEnd, confirmed, workshopId, repairWish, positions, closed:Boolean(closed), attachments:[...attachments],
      updatedAt:new Date().toISOString()
    };
    setWriting(true);
    showError("serviceFormError");
    try {
      await writeOrder(order, previous);
      orderDialog.close();
      publishChange();
      notify("Serviceauftrag gespeichert");
    } catch (error) {
      showError("serviceFormError", error.name === "QuotaExceededError"
        ? "Der Browserspeicher ist voll. Entferne einen Anhang und versuche es erneut."
        : error.message || "Der Auftrag konnte nicht gespeichert werden.");
    } finally {
      setWriting(false);
    }
  }

  const serviceExtras = createServiceExtras({getOrders,openOrder,orderDialog});
  $("analyticsNav").addEventListener("click", () => switchView("analytics"));
  $("handbookNav").addEventListener("click", () => switchView("handbook"));
  $("workshopsNav").addEventListener("click", () => switchView("workshops"));
  $("vehiclesNav").addEventListener("click", () => switchView("vehicles"));
  $("servicesNav").addEventListener("click", () => {
    if ($("servicesView").hidden) switchView("services");
  });
  $("calendarNav").addEventListener("click", () => {
    if ($("calendarView").hidden) switchView("calendar");
  });
  $("usersNav").addEventListener("click", () => switchView("users"));
  $("calendarUndated").addEventListener("click", () => {
    switchView("services");
    $("serviceStatusFilter").value = "undated";
    renderOrders();
  });
  $("calendarRetry").addEventListener("click", () => refreshOrders());
  $("vehicleDialog").addEventListener("vehicle-opened", () => {
    $("historyCount").hidden = true;
    $("historyOrders").replaceChildren();
    refreshOrders();
  });
  $("retryHistory").addEventListener("click", () => refreshOrders());
  $("vehicleServices").addEventListener("click", () => {
    $("vehicleDialog").close();
    switchView("services", editing.id);
  });
  $("newService").addEventListener("click", () => openOrder());
  $("serviceQuery").addEventListener("input", renderOrders);
  $("serviceStatusFilter").addEventListener("change", renderOrders);
  $("serviceVehicleFilter").addEventListener("change", renderOrders);
  $("serviceEmptyAction").addEventListener("click", () => {
    if (loadError) {
      refreshOrders();
    } else if (orders.length) {
      $("serviceQuery").value = "";
      $("serviceStatusFilter").value = "";
      $("serviceVehicleFilter").value = "";
      renderOrders();
    } else {
      openOrder();
    }
  });
  $("confirmPlanned").addEventListener("click", () => {
    $("serviceConfirmed").value = $("servicePlanned").value;
    updateFormStatus();
  });
  $("serviceFiles").addEventListener("change", event => {
    for (const file of event.target.files) {
      attachments.push({id:crypto.randomUUID(), name:file.name, blob:file});
    }
    event.target.value = "";
    renderAttachments();
  });
  form.addEventListener("input", updateFormStatus);
  form.addEventListener("submit", saveOrder);
  for (const dialog of [orderDialog, deleteDialog]) {
    dialog.addEventListener("cancel", event => { if (writing) event.preventDefault(); });
  }
  $("deleteService").addEventListener("click", () => {
    $("deleteServiceMessage").textContent = "„" + activeOrder.type + "“ für " + vehicleName(activeOrder) + " wird mit allen Anhängen dauerhaft gelöscht.";
    showError("deleteServiceError");
    deleteDialog.showModal();
  });
  $("confirmDeleteService").addEventListener("click", async () => {
    if (writing || !activeOrder) return;
    setWriting(true);
    showError("deleteServiceError");
    try {
      await writeOrder(null, activeOrder, true);
      deleteDialog.close();
      orderDialog.close();
      publishChange();
      const focus = $("vehicleDialog").open ? "historyTitle" : $("calendarView").hidden ? "newService" : "calendarPeriod";
      $(focus).focus({preventScroll:true});
      notify("Serviceauftrag gelöscht");
    } catch (error) {
      showError("deleteServiceError", error.message || "Der Auftrag konnte nicht gelöscht werden.");
    } finally {
      setWriting(false);
    }
  });
  changes?.addEventListener("message", () => {
    if (!$("servicesView").hidden || !$("calendarView").hidden || $("vehicleDialog").open) refreshOrders();
  });
  function refreshVisibleOrders() {
    if (!$("servicesView").hidden || !$("calendarView").hidden || $("vehicleDialog").open || orderDialog.open) refreshOrders(true);
  }
  document.addEventListener("fleet-vehicles-changed",() => {
    if (!$("servicesView").hidden) renderOrders();
    calendar.render(orders,{loading:false,loadError});
  });
  document.addEventListener("fleet-auto-sync",refreshVisibleOrders);
})();
