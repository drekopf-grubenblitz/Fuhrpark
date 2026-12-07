"use strict";

const serviceMailKinds = {
  request:"Reparaturanfrage",
  reminder:"Terminerinnerung",
  confirmation:"Terminbestätigung"
};

function serviceNames(type, positions = []) {
  const clean = value => String(value ?? "").replace(/\s+/g," ").trim();
  const labels = positions.map(position => clean(fieldByKey.get(position.inspectionKey)?.short || position.label)).filter(Boolean);
  const primary = clean(type);
  const primaryKey = normalized(primary);
  const alreadyListed = positions.some(position => {
    const field = fieldByKey.get(position.inspectionKey);
    return field && [field.short,field.label,field.label.replace(/^Nächste /,"")].some(label => normalized(label) === primaryKey);
  });
  if (primary && !alreadyListed && (primaryKey !== "fahrzeugprüfungen" || !labels.length)) labels.unshift(primary);
  return labels.filter((label,index) => labels.findIndex(item => normalized(item) === normalized(label)) === index);
}

function serviceMailMessage({kind, plate, types, positions, repairWish, desired, confirmed, extras}) {
  const subject = [serviceMailKinds[kind],plate,types.join(" + ")].join(" · ");
  const lines = [];
  if (kind === "request") {
    for (const position of positions) {
      const description = String(position.description ?? "").replace(/\s+/g," ").trim();
      if (description) lines.push(description);
    }
    if (repairWish) lines.push("Wunschdatum für die Reparatur: " + format({type:"date"},repairWish));
  } else if (kind === "reminder") {
    lines.push("Können Sie uns bitte eine Rückmeldung zu unserer Reparaturanfrage geben?");
    const wish = repairWish || desired;
    if (wish) lines.push("Wunschtermin: " + format({type:"date"},wish));
  } else {
    const [day,time] = confirmed.split("T");
    lines.push("Wir bestätigen den Werkstatttermin am " + format({type:"date"},day) + " um " + time.slice(0,5) + " Uhr.");
  }
  for (const {label,value} of extras) lines.push(label + ": " + value);
  return {subject,body:lines.join("\r\n")};
}

function serviceMailLink({subject, body}, to, cc) {
  const params = new URLSearchParams({to:to.join(";"),subject,body});
  if (cc.length) params.set("cc",cc.join(";"));
  return "https://outlook.office.com/mail/deeplink/compose?" + params.toString().replace(/\+/g,"%20");
}

function createServiceMail({getContext, orderDialog}) {
  const dialog = $("outlookRecipients");
  const link = $("outlookComposeLink");
  const kindSelect = $("outlookMailKind");
  const ccInput = $("outlookCc");
  const timestamp = new Intl.DateTimeFormat("de-DE",{dateStyle:"short",timeStyle:"short",timeZone:"Europe/Berlin"});
  let orderId = "";
  let preview;
  let latest = [];
  let generation = 0;
  let busy = false;

  function addresses(contacts) {
    return [...new Map(contacts.filter(contact => contact.email).map(contact => [normalized(contact.email),contact])).values()];
  }

  function choice(value,label,checked = false) {
    const field = input("checkbox");
    field.value = value;
    field.checked = checked;
    const wrapper = node("label","check");
    wrapper.append(field,node("span","",label));
    return wrapper;
  }

  function selected(id) {
    return [...$(id).querySelectorAll("input:checked")].map(field => field.value);
  }

  function error(id,message = "") {
    $(id).textContent = message;
    $(id).hidden = !message;
  }

  function updatePreview() {
    const to = selected("outlookAddresses");
    const cc = [...new Map([
      ...selected("outlookCcContacts"),...ccInput.value.split(",").map(value => value.trim()).filter(Boolean)
    ].map(address => [normalized(address),address])).values()]
      .filter(address => !to.some(recipient => normalized(recipient) === normalized(address)));
    const extras = selected("outlookExtras").map(key => preview.extraOptions[key]);
    const message = serviceMailMessage({...preview,kind:kindSelect.value,extras});
    $("outlookSubject").textContent = message.subject;
    $("outlookBody").textContent = message.body || "Kein Nachrichtentext";
    $("outlookPositionWarnings").hidden = kindSelect.value !== "request";
    const invalid = ccInput.validity.typeMismatch;
    error("outlookError",invalid ? "Gib gültige CC-Adressen ein und trenne mehrere Adressen mit Kommas."
      : to.length ? "" : "Wähle mindestens eine Empfängeradresse aus.");
    if (to.length && !invalid) link.href = serviceMailLink(message,to,cc);
    else link.removeAttribute("href");
    link.setAttribute("aria-disabled",String(!link.hasAttribute("href")));
  }

  function openPreview() {
    error("serviceMailError");
    const {workshop, workshopId, plate, type, positions, model, repairWish, desired, confirmed} = getContext();
    if (!workshop) {
      error("serviceMailError",workshopId ? "Die ausgewählte Werkstatt ist derzeit nicht verfügbar." : "Wähle zuerst eine Werkstatt aus.");
      return;
    }
    const contacts = addresses(workshop.contacts);
    if (!contacts.length) {
      error("serviceMailError","Für diese Werkstatt ist keine E-Mail-Adresse hinterlegt.");
      return;
    }
    const types = serviceNames(type,positions);
    if (!plate.trim() || !types.length) {
      error("serviceMailError","Wähle ein Fahrzeug und gib eine Serviceart oder Serviceposition ein.");
      $(plate.trim() ? "serviceType" : "serviceVehicle").focus();
      return;
    }
    const extraOptions = {
      plate:{label:"Kennzeichen",value:plate},
      model:{label:"Fahrzeugmodell",value:model},
      reference:{label:"Auftragsreferenz",value:orderId}
    };
    preview = {plate:plate.trim().replace(/\s+/g," "),types,positions,repairWish,desired,confirmed,extraOptions};
    $("outlookWorkshop").textContent = workshop.name;
    const standard = workshop.contacts.find(contact => contact.standard && contact.email)?.email;
    const defaultAddress = standard || (contacts.length === 1 ? contacts[0].email : "");
    const contactLabel = contact => contact.person ? contact.person + " · " + contact.email : contact.email;
    $("outlookAddresses").replaceChildren(...contacts.map(contact =>
      choice(contact.email,contactLabel(contact),normalized(contact.email) === normalized(defaultAddress))));
    $("outlookCcContacts").replaceChildren(...contacts.map(contact => choice(contact.email,contactLabel(contact))));
    $("outlookExtras").replaceChildren(...Object.entries(extraOptions)
      .filter(([,option]) => option.value).map(([key,option]) => choice(key,option.label)));
    kindSelect.replaceChildren(...Object.entries(serviceMailKinds)
      .filter(([kind]) => kind !== "confirmation" || confirmed)
      .map(([kind,label]) => new Option(label,kind)));
    $("outlookCcPanel").open = false;
    $("outlookExtraPanel").open = false;
    ccInput.value = "";
    $("outlookSaveHint").hidden = Boolean(orderId);
    $("outlookPositionWarnings").replaceChildren(...positions.flatMap((position,index) => {
      if (position.description) return [];
      const warning = node("p","inline-error","Kurzbeschreibung fehlt bei „" + (position.label || "Position " + (index + 1)) + "“.");
      warning.append(button("Ergänzen","service-link",() => {
        dialog.close();
        $("servicePositions").children[index]?.querySelector("textarea")?.focus();
      }));
      return [warning];
    }));
    updatePreview();
    dialog.showModal();
  }

  function stage(entry) {
    return entry.sent_at ? "Versand bestätigt" : "Entwurf geöffnet";
  }
  function stageDetails(entry) {
    const by = entry.sent_by || entry.opened_by;
    return serviceMailKinds[entry.mail_kind] + " · " + by + " · " + timestamp.format(new Date(entry.sent_at || entry.opened_at));
  }
  function renderStatus() {
    const entry = latest[0];
    $("serviceMailStatusText").textContent = entry ? stage(entry) + " · " + stageDetails(entry) : "Anfrage noch offen";
    $("confirmServiceMail").hidden = !entry || Boolean(entry.sent_at);
    $("confirmServiceMail").disabled = busy || Boolean(document.body.dataset.rolePreview);
    $("serviceMailHistory").hidden = latest.length <= 1;
    $("serviceMailHistoryRows").replaceChildren(...latest.slice(1).map(item => {
      const row = node("li","",stage(item) + " · " + stageDetails(item));
      if (!item.sent_at && !document.body.dataset.rolePreview) {
        const action = button("Versand bestätigen","service-link",() => record("PUT",{id:item.id}));
        action.disabled = busy;
        row.append(" ",action);
      }
      return row;
    }));
  }

  async function refresh() {
    if (!orderId || !orderDialog.open || busy) return;
    const request = ++generation;
    try {
      const {entries} = await fleetApi.serviceMail(orderId);
      if (request !== generation) return;
      latest = entries;
      renderStatus();
    } catch (failure) {
      if (request === generation && !latest.length) $("serviceMailStatusText").textContent = failure.message;
    }
  }

  async function record(method, data) {
    if (!orderId || busy) return;
    const id = orderId;
    ++generation;
    busy = true;
    $("openOutlook").disabled = true;
    renderStatus();
    error("serviceMailError");
    try {
      await fleetApi.serviceMail(id,method,data);
    } catch (failure) {
      if (orderId === id) error("serviceMailError",failure.message);
    } finally {
      if (orderId === id) {
        busy = false;
        $("openOutlook").disabled = false;
        renderStatus();
        refresh();
      }
    }
  }

  dialog.addEventListener("input", updatePreview);
  link.addEventListener("click",event => {
    if (!link.hasAttribute("href")) {
      event.preventDefault();
      return;
    }
    if (orderId) record("POST",{id:crypto.randomUUID(),kind:kindSelect.value});
    dialog.close();
  });
  $("openOutlook").addEventListener("click",openPreview);
  $("confirmServiceMail").addEventListener("click",() => {
    if (latest[0] && !latest[0].sent_at) record("PUT",{id:latest[0].id});
  });
  document.addEventListener("fleet-auto-sync",refresh);
  return {
    open(order) {
      ++generation;
      orderId = order?.id ?? "";
      latest = [];
      busy = false;
      $("openOutlook").disabled = false;
      $("serviceMailStatus").hidden = !orderId;
      $("serviceMailHistory").open = false;
      renderStatus();
      refresh();
    }
  };
}
