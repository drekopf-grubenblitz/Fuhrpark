"use strict";

(() => {
  const panel = $("analyticsView");
  const results = $("insightsResults");
  const settingsKey = "dg-fuhrpark-auswertungen-v2";
  const oldSettings = readLocal("dg-fuhrpark-auswertungen-v1",{});
  const stored = readLocal(settingsKey,{});
  const berlinDay = new Intl.DateTimeFormat("sv-SE",{dateStyle:"short",timeZone:"Europe/Berlin"});
  const monthLabel = new Intl.DateTimeFormat("de-DE",{month:"short",year:"numeric",timeZone:"UTC"});
  const serviceStatuses = {open:"Offen",requested:"Termin gewünscht",planned:"Geplant",confirmed:"Bestätigt",closed:"Erledigt"};
  const controlStatuses = ["Entwurf","Abgeschlossen"];
  const deadlineStatuses = ["Überfällig","Dieser Monat","Folgemonat","Später"];
  const deadlineTones = {Überfällig:"past","Dieser Monat":"soon",Folgemonat:"soon",Später:"neutral"};
  const vehicleGroups = {company:"Gesellschaft",department:"Abteilung",type:"Fahrzeugtyp"};
  const datasets = {
    inventory:{label:"Fahrzeugbestand",unit:"Fahrzeuge",groups:{type:vehicleGroups.type,department:vehicleGroups.department,
      company:vehicleGroups.company,make:"Hersteller",model:"Modell",body:"Aufbau",registration:"Erstzulassungsjahr",leased:"Leasing",loan:"Darlehen"}},
    deadlines:{label:"Prüffristen",unit:"Prüfungen",groups:{status:"Friststatus",inspection:"Prüfart",month:"Fälligkeitsmonat",...vehicleGroups},statuses:deadlineStatuses},
    services:{label:"Serviceaufträge",unit:"Aufträge",groups:{status:"Auftragsstatus",service:"Serviceart",month:"Terminmonat",workshop:"Werkstatt",...vehicleGroups},statuses:Object.values(serviceStatuses)},
    controls:{label:"Fahrzeugkontrollen",unit:"Kontrollen",groups:{status:"Kontrollstatus",catalog:"Checkliste",month:"Monat",...vehicleGroups},statuses:controlStatuses}
  };
  const filterIds = {company:"insightsCompany",department:"insightsDepartment",type:"insightsVehicleType",
    period:"insightsPeriod",from:"insightsFrom",until:"insightsUntil"};
  const filterDefaults = {company:"",department:"",type:"",period:"all",from:"",until:""};
  const sorting = {default:"Standard",high:"Größte zuerst",low:"Kleinste zuerst",alphabet:"A bis Z"};
  const limits = {all:"Alle Kategorien",5:"Top 5 + Weitere",10:"Top 10 + Weitere",20:"Top 20 + Weitere"};
  let serviceOrders = [], controls = [];
  let loading = false, renderedDay = "";
  const available = {services:false,controls:false};
  let unavailable = [];
  let views = Array.isArray(stored.views) ? stored.views : [];
  const cards = new Map();

  function defaultCards() {
    return Object.entries(datasets).map(([source,dataset])=>({
      id:source,source,group:Object.keys(dataset.groups)[0],chart:"bars",sort:"default",limit:"all",status:"",title:""
    }));
  }
  function chartOptions(group) {
    return Object.entries(insightsChartTypes).filter(([chart])=>chart !== "line" || group === "month");
  }
  function normalizeCard(card) {
    const dataset = datasets[card.source];
    const group = Object.hasOwn(dataset.groups,card.group) ? card.group : Object.keys(dataset.groups)[0];
    const chart = chartOptions(group).some(([option])=>option === card.chart) ? card.chart : "bars";
    return {
      id:card.id || crypto.randomUUID(),source:card.source,group,chart,
      sort:Object.hasOwn(sorting,card.sort) ? card.sort : "default",
      limit:Object.hasOwn(limits,card.limit) ? card.limit : "all",
      status:dataset.statuses?.includes(card.status) ? card.status : "",title:typeof card.title === "string" ? card.title : ""
    };
  }
  function normalizeConfig(value) {
    return {
      filters:{...filterDefaults,...value?.filters},showSummary:value?.showSummary !== false,
      charts:Array.isArray(value?.charts) ? value.charts.filter(card=>card && Object.hasOwn(datasets,card.source)).map(normalizeCard) : defaultCards()
    };
  }
  const migrated = {
    filters:{company:oldSettings.company || "",period:oldSettings.period || "all"},
    charts:defaultCards().filter(card=>!Array.isArray(oldSettings.hidden) || !oldSettings.hidden.includes(card.id))
      .map(card=>card.id === "inventory" ? {...card,group:oldSettings.group} : card)
  };
  let config = normalizeConfig(stored.current ?? migrated);

  function saveSettings() {
    try {
      writeLocal(settingsKey,{current:config,views});
      return true;
    } catch {
      notify("Die Einstellungen konnten in diesem Browser nicht gespeichert werden.");
      return false;
    }
  }

  function options(control, choices, value) {
    const signature = JSON.stringify(choices);
    if (control.dataset.choices !== signature) {
      control.replaceChildren(...choices.map(([key,label])=>new Option(label,key)));
      control.dataset.choices = signature;
    }
    control.value = value;
  }

  function vehicleValue(vehicle,key) {
    if (key === "company") return vehicle?.company || "Ohne Gesellschaft";
    if (key === "department") return vehicle?.department || "Ohne Abteilung";
    if (key === "type") return vehicle?.type || "Ohne Fahrzeugtyp";
    if (key === "registration") return vehicle?.registered?.slice(0,4) || "Ohne Angabe";
    return vehicle?.[key] || "Ohne Angabe";
  }
  function populateFilters() {
    const choices = [
      ["company","Alle Gesellschaften",records,companies],
      ["department","Alle Abteilungen",records.filter(vehicle=>!config.filters.company || vehicleValue(vehicle,"company") === config.filters.company),[]],
      ["type","Alle Fahrzeugtypen",records.filter(vehicle=>
        (!config.filters.company || vehicleValue(vehicle,"company") === config.filters.company) &&
        (!config.filters.department || vehicleValue(vehicle,"department") === config.filters.department)),[]]
    ];
    for (const [key,label,rows,defaults] of choices) {
      const current = config.filters[key];
      const values = [...new Set([...defaults,...rows.map(vehicle=>vehicleValue(vehicle,key)),...(current ? [current] : [])])].sort(collator.compare);
      options($(filterIds[key]),[["",label],...values.map(value=>[value,value])],current);
    }
    for (const key of ["period","from","until"]) $(filterIds[key]).value = config.filters[key];
    $("insightsCustomPeriod").hidden = config.filters.period !== "custom";
    $("insightsShowSummary").checked = config.showSummary;
  }

  function timePeriod(filters,today) {
    if (filters.period === "custom") return {from:filters.from,until:filters.until};
    if (filters.period === "all" || !["30","90","365"].includes(filters.period)) return {from:"",until:""};
    const date = new Date(today + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate()-Number(filters.period)+1);
    return {from:date.toISOString().slice(0,10),until:today};
  }
  function analyticsDate(order) {
    return (calendarServiceAppointment(order)?.value || order.updatedAt || "").slice(0,10);
  }
  function controlDate(item) {
    const date = new Date(item.completedAt || item.createdAt);
    return Number.isNaN(date.valueOf()) ? "" : berlinDay.format(date);
  }
  function model(today) {
    const {filters} = config;
    const {from,until} = timePeriod(filters,today);
    const invalidPeriod = Boolean(from && until && from > until);
    const dateMatches = date => !invalidPeriod && (!from || date >= from) && (!until || Boolean(date && date <= until));
    const scoped = ["company","department","type"].some(key=>filters[key]);
    const vehicles = records.filter(vehicle=>["company","department","type"].every(key=>!filters[key] || vehicleValue(vehicle,key) === filters[key]));
    const matchingIds = new Set(vehicles.map(vehicle=>vehicle.id));
    const byId = new Map(records.map(vehicle=>[vehicle.id,vehicle]));
    const matchesVehicle = row => !scoped || matchingIds.has(row.vehicleId);
    const month = today.slice(0,7);
    const next = new Date(today.slice(0,7) + "-01T12:00:00Z");
    next.setUTCMonth(next.getUTCMonth()+1);
    const following = next.toISOString().slice(0,7);
    const deadlineStatus = monthKey => monthKey < month ? "Überfällig" : monthKey === month ? "Dieser Monat" : monthKey === following ? "Folgemonat" : "Später";
    const workshops = new Map((workshopDirectory.search("") ?? []).map(workshop=>[workshop.id,workshop.name]));
    return {
      invalidPeriod,from,until,
      inventory:vehicles.map(vehicle=>({vehicle})),
      deadlines:vehicles.flatMap(vehicle=>inspectionKeys.flatMap(key=>{
        const date = vehicle[key];
        return /^\d{4}-(0[1-9]|1[0-2])$/.test(date) ? [{vehicle,month:date,status:deadlineStatus(date),inspection:fieldByKey.get(key).short}] : [];
      })),
      services:serviceOrders.filter(matchesVehicle).map(order=>({vehicle:byId.get(order.vehicleId),date:analyticsDate(order),
        status:serviceStatuses[serviceOrderStage(order)],service:order.type || "Ohne Serviceart",open:!order.closed,
        workshop:workshops.get(order.workshopId) || (order.workshopId ? "Werkstatt nicht verfügbar" : "Ohne Werkstatt")
      })).filter(row=>dateMatches(row.date)),
      controls:controls.filter(matchesVehicle).map(item=>({vehicle:byId.get(item.vehicleId),date:controlDate(item),
        status:item.completedAt ? "Abgeschlossen" : "Entwurf",catalog:item.catalog || "Ohne Checkliste"
      })).filter(row=>dateMatches(row.date))
    };
  }

  function groupedEntries(card,data) {
    const rows = card.status ? data[card.source].filter(row=>row.status === card.status) : data[card.source];
    const isMonth = card.group === "month";
    const isTimeline = isMonth && card.chart === "line";
    const defaultStatuses = card.group === "status" ? (card.status ? [card.status] : datasets[card.source].statuses) : [];
    const counts = new Map((defaultStatuses ?? []).map(status=>[status,0]));
    for (const row of rows) {
      const key = isMonth ? row.month ?? row.date?.slice(0,7) : row[card.group] ?? vehicleValue(row.vehicle,card.group);
      if (key) counts.set(key,(counts.get(key) ?? 0)+1);
    }
    if (isTimeline && counts.size) {
      const months = [...counts.keys()].sort();
      const cutToPeriod = card.source === "services" || card.source === "controls";
      const start = (cutToPeriod && data.from ? data.from.slice(0,7) : months[0]);
      const end = (cutToPeriod && data.until ? data.until.slice(0,7) : months.at(-1));
      const date = new Date(start + "-01T12:00:00Z");
      const finish = new Date(end + "-01T12:00:00Z");
      const span = (finish.getUTCFullYear()-date.getUTCFullYear())*12 + finish.getUTCMonth()-date.getUTCMonth();
      if (span <= 240) {
        while (date <= finish) {
          const key = date.toISOString().slice(0,7);
          if (!counts.has(key)) counts.set(key,0);
          date.setUTCMonth(date.getUTCMonth()+1);
        }
      }
    }
    const categoryOrder = (a,b) => collator.compare(a[0],b[0]);
    const high = (a,b) => b[1]-a[1] || categoryOrder(a,b);
    let entries = [...counts];
    if (!isTimeline && card.limit !== "all" && entries.length > Number(card.limit)) {
      entries.sort(high);
      const omitted = entries.splice(Number(card.limit));
      entries.push([null,omitted.reduce((total,[,count])=>total+count,0)]);
    }
    const others = entries.at(-1)?.[0] === null ? entries.pop() : null;
    if (isTimeline || (card.sort === "default" && ["month","registration"].includes(card.group))) entries.sort(categoryOrder);
    else if (card.sort === "high" || (card.sort === "default" && card.group !== "status")) entries.sort(high);
    else if (card.sort === "low") entries.sort((a,b)=>a[1]-b[1] || categoryOrder(a,b));
    else if (card.sort === "alphabet") entries.sort(categoryOrder);
    else if (defaultStatuses && card.group === "status") {
      entries.sort((a,b)=>defaultStatuses.indexOf(a[0])-defaultStatuses.indexOf(b[0]));
    }
    if (others) entries.push(others);
    return entries.map(([key,value])=>({
      key,label:key === null ? "Weitere Kategorien" : isMonth ? monthLabel.format(new Date(key + "-01T12:00:00Z")) : key,value,
      tone:card.source === "deadlines" && card.group === "status" ? deadlineTones[key] : undefined
    }));
  }

  function makeSelect(label,choices,value,change) {
    const control = node("select");
    options(control,choices,value);
    control.addEventListener("change",()=>change(control.value));
    return {control,field:labeled(label,control)};
  }

  function updateCard(card,changes) {
    Object.assign(card,normalizeCard({...card,...changes}));
    saveSettings();
    render();
  }

  function rebuildCards() {
    const kept = new Set(config.charts.map(card=>card.id));
    for (const id of cards.keys()) if (!kept.has(id)) cards.delete(id);
    for (const [index,card] of config.charts.entries()) {
      if (!cards.has(card.id)) cards.set(card.id,cardEditor(card));
      const view = cards.get(card.id);
      view.up.disabled = index === 0;
      view.down.disabled = index === config.charts.length-1;
      results.append(view.element);
    }
    for (const child of [...results.children]) if (!kept.has(child.dataset.chartId)) child.remove();
  }
  function moveCard(card,direction) {
    const index = config.charts.indexOf(card);
    const target = index + direction;
    if (target < 0 || target >= config.charts.length) return;
    [config.charts[index],config.charts[target]] = [config.charts[target],config.charts[index]];
    rebuildCards();
    cards.get(card.id).settings.querySelector("summary").focus();
    saveSettings();
  }
  function removeCard(card) {
    config.charts = config.charts.filter(item=>item !== card);
    rebuildCards();
    $("insightsNewChart").focus();
    saveSettings();
    render();
  }
  function cardEditor(card) {
    const source = datasets[card.source];
    const element = node("section","inventory insights-card");
    element.dataset.chartId = card.id;
    const title = node("h2");
    title.tabIndex = -1;
    const description = node("p");
    const plot = node("div","insights-plot");
    const settings = node("details","insights-card-config");
    const summary = node("summary","","Einstellungen");
    const fields = node("div","insights-card-fields");
    const bind = key => value=>updateCard(card,{[key]:value});
    const group = makeSelect("Gruppieren nach",Object.entries(source.groups),card.group,bind("group"));
    const chart = makeSelect("Diagrammart",chartOptions(card.group),card.chart,bind("chart"));
    const sort = makeSelect("Sortierung",Object.entries(sorting),card.sort,bind("sort"));
    const limit = makeSelect("Kategorien anzeigen",Object.entries(limits).sort(([a],[b])=>a === "all" ? -1 : b === "all" ? 1 : Number(a)-Number(b)),card.limit,bind("limit"));
    const caption = input("text",card.title);
    caption.placeholder = source.label;
    caption.maxLength = 70;
    caption.addEventListener("input",()=>{
      card.title = caption.value.trim();
      updateCardTitle(card,title,summary);
      saveSettings();
    });
    fields.append(labeled("Titel",caption),group.field,chart.field,sort.field,limit.field);
    if (source.statuses) fields.append(makeSelect("Status",[["","Alle Status"],...source.statuses.map(status=>[status,status])],card.status,bind("status")).field);
    const actions = node("div","insights-card-actions");
    const up = button("Nach oben","button",()=>moveCard(card,-1));
    const down = button("Nach unten","button",()=>moveCard(card,1));
    const copy = button("Duplizieren","button",()=>{
      const next = {...card,id:crypto.randomUUID()};
      config.charts.splice(config.charts.indexOf(card)+1,0,next);
      rebuildCards();
      saveSettings();
      render();
      cards.get(next.id).title.focus();
    });
    const remove = button("Auswertung entfernen","button danger-outline",()=>removeCard(card));
    actions.append(up,down,copy,remove);
    settings.append(summary,fields,actions);
    const header = node("div","insights-card-heading");
    header.append(title,description);
    element.append(header,settings,plot);
    return {element,title,description,plot,settings,summary,up,down,chart,sort,limit};
  }

  function updateCardTitle(card,title,summary) {
    title.textContent = card.title || datasets[card.source].label;
    summary.setAttribute("aria-label","Einstellungen für " + title.textContent);
  }

  function readCard(card,data) {
    const view = cards.get(card.id);
    const dataset = datasets[card.source];
    updateCardTitle(card,view.title,view.summary);
    view.description.textContent = [dataset.groups[card.group],insightsChartTypes[card.chart],card.status].filter(Boolean).join(" · ");
    options(view.chart.control,chartOptions(card.group),card.chart);
    const line = card.chart === "line";
    view.sort.field.hidden = line;
    view.limit.field.hidden = line;
    if (Object.hasOwn(available,card.source) && !available[card.source]) {
      view.plot.replaceChildren(node("p","history-message dim",loading || !unavailable.length ? "Daten werden geladen …" : "Daten sind derzeit nicht verfügbar."));
    } else if (data.invalidPeriod && Object.hasOwn(available,card.source)) {
      view.plot.replaceChildren(node("p","history-message dim","Wähle einen gültigen Zeitraum."));
    } else {
      const tableWasOpen = Boolean(view.plot.querySelector("details[open]"));
      const tableHadFocus = view.plot.contains(document.activeElement);
      renderInsightsChart(view.plot,groupedEntries(card,data),dataset.unit,card.chart);
      const details = view.plot.querySelector("details");
      if (details) {
        details.open = tableWasOpen;
        if (tableHadFocus) details.querySelector("summary").focus({preventScroll:true});
      }
    }
  }

  function render() {
    if (panel.hidden) return;
    populateFilters();
    renderedDay = berlinDay.format(new Date());
    const data = model(renderedDay);
    const summary = [
      ["Fahrzeuge",data.inventory.length],["Überfällige Prüfungen",data.deadlines.filter(row=>row.status === "Überfällig").length],
      ["Offene Serviceaufträge",available.services && !data.invalidPeriod ? data.services.filter(row=>row.open).length : null],
      ["Abgeschlossene Kontrollen",available.controls && !data.invalidPeriod ? data.controls.filter(row=>row.status === "Abgeschlossen").length : null]
    ];
    $("insightsSummary").hidden = !config.showSummary;
    $("insightsSummary").replaceChildren(...summary.map(([label,value])=>{
      const card = node("div","inventory insights-stat");
      card.append(node("strong","",value === null ? "–" : insightsNumbers.format(value)),node("span","",label));
      return card;
    }));
    for (const card of config.charts) readCard(card,data);
    const messages = [];
    if (data.invalidPeriod) messages.push("Das Bis-Datum muss am oder nach dem Von-Datum liegen.");
    if (unavailable.length) messages.push("Aktualisierung fehlgeschlagen: " + unavailable.join(" und ") + ".");
    if (!config.charts.length) messages.push("Füge eine Auswertung hinzu, um ein Diagramm oder eine Tabelle anzuzeigen.");
    $("insightsStatus").textContent = messages.join(" ");
  }

  async function refresh() {
    if (panel.hidden || loading) return;
    loading = true;
    const [services,inspections] = await Promise.allSettled([fleetApi.records("services"),fleetApi.records("inspections"),workshopDirectory.refresh()]);
    const oldUnavailable = unavailable.join();
    let changed = false;
    unavailable = [];
    if (services.status === "fulfilled") {
      const next = services.value.records;
      changed ||= !available.services || !sameFleetRecords(serviceOrders,next);
      serviceOrders = next;
      available.services = true;
    } else unavailable.push("Serviceaufträge");
    if (inspections.status === "fulfilled") {
      const next = inspections.value.records;
      changed ||= !available.controls || !sameFleetRecords(controls,next);
      controls = next;
      available.controls = true;
    } else unavailable.push("Fahrzeugkontrollen");
    loading = false;
    if (changed || oldUnavailable !== unavailable.join() || renderedDay !== berlinDay.format(new Date())) render();
  }

  function setView(next) {
    config = normalizeConfig(next);
    cards.clear();
    results.replaceChildren();
    rebuildCards();
    saveSettings();
    render();
  }
  function updateViews(selected = "") {
    options($("insightsSavedView"),[["","Ansicht auswählen"],...views.map(view=>[view.id,view.name])],selected);
    $("insightsLoadView").disabled = !selected;
    $("insightsDeleteView").disabled = !selected;
  }
  function loadSavedView() {
    const view = views.find(item=>item.id === $("insightsSavedView").value);
    if (view) setView(view.config);
  }
  for (const [key,id] of Object.entries(filterIds)) {
    $(id).addEventListener("change",()=>{
      config.filters[key] = $(id).value;
      if (key === "company") Object.assign(config.filters,{department:"",type:""});
      if (key === "department") config.filters.type = "";
      saveSettings();
      render();
    });
  }
  $("insightsShowSummary").addEventListener("change",event=>{
    config.showSummary = event.target.checked;
    saveSettings();
    render();
  });
  options($("insightsNewChart"),Object.entries(datasets).map(([source,dataset])=>[source,dataset.label]),"inventory");
  $("insightsAddChart").addEventListener("click",()=>{
    const source = $("insightsNewChart").value;
    const next = normalizeCard({source});
    config.charts.push(next);
    rebuildCards();
    saveSettings();
    render();
    const view = cards.get(next.id);
    view.settings.open = true;
    view.title.focus();
  });
  $("insightsReset").addEventListener("click",()=>{
    setView({});
    updateViews();
    notify("Standardansicht geladen.");
  });
  $("insightsSavedView").addEventListener("change",event=>updateViews(event.target.value));
  $("insightsLoadView").addEventListener("click",loadSavedView);
  $("insightsSaveView").addEventListener("click",()=>{
    const nameInput = $("insightsViewName");
    const name = nameInput.value.trim();
    if (!name) {
      notify("Gib der Ansicht einen Namen.");
      nameInput.focus();
      return;
    }
    if (views.some(view=>normalized(view.name) === normalized(name))) {
      notify("Dieser Name ist bereits vergeben. Wähle bitte einen anderen.");
      nameInput.focus();
      return;
    }
    const view = {id:crypto.randomUUID(),name,config:structuredClone(config)};
    views = [...views,view];
    if (saveSettings()) notify("Ansicht gespeichert.");
    nameInput.value = "";
    updateViews(view.id);
  });
  $("insightsDeleteView").addEventListener("click",()=>{
    const id = $("insightsSavedView").value;
    views = views.filter(view=>view.id !== id);
    saveSettings();
    updateViews();
  });
  updateViews();
  rebuildCards();
  $("analyticsNav").addEventListener("click",()=>{ render(); refresh(); });
  document.addEventListener("fleet-auto-sync",refresh);
  document.addEventListener("fleet-vehicles-changed",render);
  document.addEventListener("fleet-workshops-changed",render);
})();
