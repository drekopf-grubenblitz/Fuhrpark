"use strict";

function dueServicePositions(vehicle, orders, ownOrderId) {
  const occupied = new Map(), positions = [];
  if (!vehicle) return {positions, occupied};
  for (const key of inspectionKeys.filter(key=>monthStatus(vehicle[key]))) {
    const field = fieldByKey.get(key);
    const existing = orders.filter(order=>order.id !== ownOrderId && !order.closed && order.vehicleId === vehicle.id &&
      (order.positions ?? []).some(position=>position.inspectionKey === key));
    if (existing.length) occupied.set(field.label,existing);
    else positions.push({inspectionKey:key,label:field.label,due:vehicle[key],description:vehicle.inspectionDescriptions?.[key] ?? ""});
  }
  return {positions, occupied};
}

function createServiceExtras({getOrders,openOrder,orderDialog}) {
  let positions = [];
  let active;
  let workshopId = "";
  let workshopLoad = 0;
  let positionLoad = 0;
  let checking = false;
  let autoType = false;
  let workshopError = "";
  let occupied = new Map();
  let positionError = "";

  function renderPositions() {
    $("servicePositions").replaceChildren(...positions.map((position,index) => {
      const field = node("div","service-position");
      if (position.inspectionKey) {
        field.append(node("strong","",position.label),node("p","history-message dim","Fällig " + format({type:"month"},position.due)));
      } else {
        const label = input("text",position.label);
        label.maxLength = 160;
        label.addEventListener("input",() => { position.label = label.value; });
        field.append(labeled("Bezeichnung der Position",label));
      }
      const description = node("textarea");
      description.rows = 2;
      description.maxLength = 500;
      description.value = position.description;
      description.addEventListener("input",() => { position.description = description.value; });
      const remove = button("Position entfernen","button danger-outline",() => {
        positions.splice(index,1);
        renderPositions();
      });
      remove.setAttribute("aria-label",position.label ? position.label + " entfernen" : "Position entfernen");
      field.append(labeled("Kurzbeschreibung · " + (position.label || "Neue Position"),description),remove);
      return field;
    }));
    const notes = $("servicePositionNotes");
    notes.replaceChildren();
    if (checking) notes.append(node("p","dim","Offene Serviceaufträge werden geprüft …"));
    if (positionError) {
      notes.append(node("p","inline-error",positionError),button("Prüfungen erneut prüfen","button",prefill));
    }
    for (const [label,orders] of occupied) {
      const info = node("p","",label + " ist bereits in einem offenen Auftrag enthalten.");
      for (const order of orders) {
        const reference = button(order.type + " öffnen","service-link",() => {
          if (!window.confirm("Offenen Auftrag anzeigen? Ungespeicherte Eingaben im aktuellen Auftrag werden verworfen.")) return;
          orderDialog.close();
          openOrder(order);
        });
        info.append(reference);
      }
      notes.append(info);
    }
  }

  async function prefill() {
    const selection = $("serviceVehicle").value;
    const vehicle = records.find(row=>row.id === selection);
    const request = ++positionLoad;
    positions = positions.filter(position=>!position.inspectionKey);
    occupied = new Map();
    positionError = "";
    if (autoType) $("serviceType").value = "";
    checking = Boolean(vehicle && hasDue(vehicle));
    renderPositions();
    if (!checking) return;
    try {
      const orders = await getOrders();
      if (request !== positionLoad || !orderDialog.open || $("serviceVehicle").value !== selection) return;
      const result = dueServicePositions(vehicle,orders,active?.id);
      positions = [...result.positions,...positions];
      occupied = result.occupied;
      if (result.positions.length && !$("serviceType").value.trim()) {
        $("serviceType").value = "Fahrzeugprüfungen";
        autoType = true;
      }
    } catch {
      if (request !== positionLoad) return;
      positionError = "Die offenen Aufträge konnten nicht geprüft werden. Die Vorbelegung ist vorübergehend nicht verfügbar.";
    } finally {
      if (request === positionLoad) {
        checking = false;
        renderPositions();
      }
    }
  }

  function selectedWorkshop() {
    return workshopDirectory.find(workshopId);
  }
  function showMailError(message = "") {
    $("serviceMailError").hidden = !message;
    $("serviceMailError").textContent = message;
  }

  function renderWorkshop() {
    const select = $("serviceWorkshop");
    const options = workshopDirectory.search($("serviceWorkshopSearch").value);
    const workshop = selectedWorkshop();
    if (workshop && !options.includes(workshop)) options.unshift(workshop);
    select.replaceChildren(new Option("Keine Werkstatt",""),...options.map(item=>new Option(workshopDirectory.labelFor(item),item.id)));
    if (workshopId && !workshop) select.append(new Option("Gespeicherte Werkstatt (derzeit nicht verfügbar)",workshopId));
    select.value = workshopId;
    $("serviceWorkshopDetails").replaceChildren(...(workshop ? [workshopDirectory.details(workshop)] : workshopError ? [node("p","inline-error",workshopError)] : []));
  }

  async function loadWorkshops() {
    const request = ++workshopLoad;
    workshopError = "";
    try {
      await workshopDirectory.refresh();
    } catch (error) {
      if (request === workshopLoad) workshopError = error.message;
    }
    if (request === workshopLoad && orderDialog.open) renderWorkshop();
  }

  const mail = createServiceMail({
    orderDialog,
    getContext() {
      const vehicle = records.find(row => row.id === $("serviceVehicle").value);
      const oldPlate = active?.vehicleId === $("serviceVehicle").value ? active.plate : "";
      return {
        workshop:selectedWorkshop(),workshopId,plate:vehicle?.plate ?? oldPlate,
        model:[vehicle?.make,vehicle?.model].filter(Boolean).join(" "),
        type:$("serviceType").value,positions:readPositions(),
        repairWish:$("serviceRepairWish").value,desired:$("serviceDesired").value,confirmed:$("serviceConfirmed").value
      };
    }
  });
  function readPositions() {
    return positions.map(position => ({...position,label:(position.label ?? "").trim(),description:(position.description ?? "").trim()}));
  }

  $("serviceWorkshopSearch").addEventListener("input",renderWorkshop);
  document.addEventListener("fleet-workshops-changed",() => {
    if (orderDialog.open) { workshopError = ""; renderWorkshop(); }
  });
  $("serviceWorkshop").addEventListener("change",event => {
    workshopId = event.target.value;
    showMailError();
    renderWorkshop();
  });
  $("serviceType").addEventListener("input",() => { autoType = false; });
  $("serviceVehicle").addEventListener("change",prefill);
  $("addServicePosition").addEventListener("click",() => {
    positions.push({label:"",description:""});
    renderPositions();
    $("servicePositions").lastElementChild.querySelector("input").focus();
  });
  $("vehicleDialog").addEventListener("vehicle-opened",() => {
    const due = dueServicePositions(editing,[]).positions;
    $("dueVehicleSection").hidden = !due.length;
    $("dueVehicleItems").replaceChildren(...due.map(position => {
      const line = node("p","history-message");
      const action = button(position.label + " · " + format({type:"month"},position.due),"service-link due-service-button",() => openOrder(null,editing.id));
      line.append(action);
      if (position.description) line.append(node("span","dim"," · " + position.description));
      return line;
    }));
  });
  $("dueVehicleOrder").addEventListener("click",() => openOrder(null,editing?.id));
  document.addEventListener("create-service-from-vehicle",event => openOrder(null,event.detail));

  return {
    open(order) {
      active = order;
      ++positionLoad;
      checking = false;
      autoType = false;
      positions = structuredClone(order?.positions ?? []);
      occupied = new Map();
      positionError = "";
      workshopId = order?.workshopId ?? "";
      $("serviceWorkshopSearch").value = "";
      workshopError = "";
      showMailError();
      renderWorkshop();
      loadWorkshops();
      mail.open(order);
      if (!order) prefill();
      else renderPositions();
    },
    checking:() => checking || Boolean(positionError),
    positions:readPositions
  };
}
