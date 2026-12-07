"use strict";

const groups = {
  identity: "Fahrzeugstammdaten",
  company: "Organisation",
  finance: "Finanzierung und Maut",
  inspections: "Prüftermine"
};
const fields = [
  ["plate", "Kennzeichen", "text", "identity"],
  ["make", "Hersteller", "text", "identity"],
  ["model", "Modell", "text", "identity"],
  ["vin", "Fahrzeugidentifikationsnummer (FIN)", "text", "identity", "FIN"],
  ["registered", "Erstzulassung", "date", "identity"],
  ["type", "Fahrzeugtyp", "text", "identity"],
  ["body", "Aufbau", "text", "identity"],
  ["classBody", "Bezeichnung Fahrzeugklasse und Aufbau", "text", "identity", "Fahrzeugklasse und Aufbau"],
  ["machine", "Selbstfahrendes Arbeitsgerät", "boolean", "identity"],
  ["tires", "Bereifung", "text", "identity"],
  ["company", "Gesellschaft", "company", "company"],
  ["department", "Abteilung", "text", "company"],
  ["leased", "Leasing", "boolean", "finance"],
  ["leaseEnd", "Aktiver Leasingvertrag bis", "date", "finance"],
  ["loan", "Darlehen", "boolean", "finance"],
  ["loanEnd", "Aktives Darlehen bis", "date", "finance"],
  ["toll", "Maut Toll Collect", "text", "finance"],
  ["hu", "Nächste Hauptuntersuchung", "month", "inspections", "HU"],
  ["au", "Nächste Abgasuntersuchung", "month", "inspections", "AU"],
  ["sp", "Nächste Sicherheitsprüfung", "month", "inspections", "SP"],
  ["adr", "Nächste GGVS T9 (ADR-Zulassungsbescheinigung)", "month", "inspections", "GGVS T9 / ADR"],
  ["tank", "Nächste Tankprüfung (Haupt-/Zwischenprüfung)", "month", "inspections", "Tankprüfung"],
  ["uvv", "UVV-Prüfung Ladebordwand", "month", "inspections", "UVV Ladebordwand"],
  ["tacho", "Tachoprüfung", "month", "inspections"]
].map(([key, label, type, group, short = label]) => ({key, label, type, group, short}));
const fieldByKey = new Map(fields.map(field => [field.key, field]));
const inspectionKeys = fields.filter(field => field.group === "inspections").map(field => field.key);
const defaultColumns = ["plate", "make", "model", "type", "company", "department", "hu", "sp"];
const companies = ["DREKOPF", "GRUBENBLITZ"];
const dataKey = "dg-fuhrpark-vehicles-v1";
const prefsKey = "dg-fuhrpark-preferences-v1";
const collator = new Intl.Collator("de", {numeric:true, sensitivity:"base"});
const monthFormat = new Intl.DateTimeFormat("de-DE", {month:"long", year:"numeric", timeZone:"UTC"});
const dateFormat = new Intl.DateTimeFormat("de-DE", {day:"2-digit", month:"2-digit", year:"numeric", timeZone:"UTC"});
const $ = id => document.getElementById(id);
const monthAt = offset => {
  const today = new Date();
  const month = new Date(today.getFullYear(), today.getMonth() + offset, 1);
  return [month.getFullYear(), String(month.getMonth() + 1).padStart(2, "0")].join("-");
};
const glyphs = {
  plus:'<path d="M12 5v14M5 12h14"/>',
  truck:'<path d="M3 5h12v13H3zM15 9h4l3 4v5h-7M3 18h2m4 0h8m4 0h1"/><circle cx="7" cy="18" r="2" fill="var(--icon-bg,white)"/><circle cx="19" cy="18" r="2" fill="var(--icon-bg,white)"/>',
  building:'<path d="M4 21h16M6 21V4h12v17M10 8h.01M14 8h.01M10 12h.01M14 12h.01M10 21v-5h4v5"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-9 4v3m0 1h.01"/>',
  upload:'<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>',
  download:'<path d="M12 4v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  chevron:'<path d="m6 9 6 6 6-6"/>',
  filter:'<path d="M3 5h18l-7 8v5l-4 2v-7z"/>',
  columns:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M9 5v14m6-14v14"/>',
  left:'<path d="m14 6-6 6 6 6"/>',
  right:'<path d="m10 6 6 6-6 6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  sort:'<path d="m8 10 4-4 4 4m-8 4 4 4 4-4"/>',
  ascending:'<path d="m7 14 5-5 5 5"/>',
  descending:'<path d="m7 10 5 5 5-5"/>'
};
function icon(name, className = "") {
  return '<svg class="' + className + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + glyphs[name] + "</svg>";
}
function node(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}
function button(label, className, action) {
  const element = node("button", className, label);
  element.type = "button";
  element.addEventListener("click", action);
  return element;
}
function readLocal(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}
function writeLocal(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}
function savePreferences() {
  try {
    writeLocal(prefsKey, {columns:state.columns, pageSize:state.pageSize});
  } catch {
    notify("Die Ansicht konnte in diesem Browser nicht gespeichert werden.");
  }
}
let records = [];
let fleetLoad = 0;
const preferences = readLocal(prefsKey, {});
const state = {
  columns:Array.isArray(preferences.columns) ? [...new Set(["plate", ...preferences.columns.filter(key => fieldByKey.has(key))])] : defaultColumns,
  pageSize:[10, 25, 50].includes(preferences.pageSize) ? preferences.pageSize : 10,
  filters:{}, query:"", due:false, sortKey:null, descending:false, page:0
};
let editing = null;
let pendingImport = null;
let draftFilters = {};
let draftColumns = [];
let toastTimer;
const normalized = value => String(value ?? "").trim().toLocaleLowerCase("de");
const compact = value => normalized(value).normalize("NFKC").replace(/[\s‐‑‒–—-]+/g, "");
function companyName(value) {
  const text = normalized(value);
  return companies.find(company => text.includes(normalized(company))) ?? String(value ?? "").trim();
}
function monthStatus(value) {
  if (!value) return "";
  if (value < monthAt(0)) return "past";
  if (value <= monthAt(1)) return "soon";
  return "";
}
const hasDue = row => inspectionKeys.some(key => monthStatus(row[key]));
function format(field, value) {
  if (!value) return "";
  if (["date", "month"].includes(field.type)) {
    const date = canonicalDate(value, field.type);
    if (!date) return value;
    if (field.type === "month") return monthFormat.format(new Date(date + "-01T00:00:00Z"));
    return dateFormat.format(new Date(date + "T00:00:00Z"));
  }
  return value;
}
function matches(field, value, filter) {
  if (filter.mode === "empty") return !value;
  if (filter.mode === "filled") return Boolean(value);
  if (field.type === "month" || field.type === "date") {
    return Boolean(value && (!filter.from || value >= filter.from) && (!filter.to || value <= filter.to));
  }
  const exact = filter.mode === "equals" || field.type === "boolean" || field.type === "company" || field.key === "department";
  const normalize = ["plate", "vin"].includes(field.key) ? compact : normalized;
  const input = normalize(value);
  const target = normalize(filter.value);
  return exact ? input === target : input.includes(target);
}
function matchingRows() {
  const terms = normalized(state.query).split(/\s+/).filter(Boolean);
  const filters = Object.entries(state.filters);
  const rows = records.filter(row => {
    const searchable = terms.length ? fields.map(field => normalized(format(field, row[field.key]))).join(" ") : "";
    const identifiers = terms.length ? [compact(row.plate), compact(row.vin)] : [];
    return terms.every(term => searchable.includes(term) || (compact(term) && identifiers.some(value => value && value.includes(compact(term))))) &&
      (!state.due || hasDue(row)) && filters.every(([key, filter]) => matches(fieldByKey.get(key), row[key], filter));
  });
  const sortKey = state.sortKey ?? "plate";
  if (sortKey) {
    rows.sort((a, b) => {
      const first = a[sortKey] ?? "";
      const second = b[sortKey] ?? "";
      if (!first || !second) return Number(!first) - Number(!second);
      return collator.compare(first, second) * (state.descending ? -1 : 1);
    });
  }
  return rows;
}
function updateFilter(key, value) {
  if (value) state.filters[key] = value;
  else delete state.filters[key];
  state.page = 0;
  render();
}
function clearFilters() {
  state.filters = {};
  state.query = "";
  state.due = false;
  state.page = 0;
  $("query").value = "";
  render();
}
function fillSelect(control, initial, values) {
  control.replaceChildren(new Option(initial, ""), ...values.map(value => new Option(value, value)));
}
function uniqueValues(key, previous = "") {
  const values = records.map(row => row[key]).filter(Boolean);
  if (key === "company") values.push(...companies);
  if (previous) values.push(previous);
  return [...new Set(values)].sort(collator.compare);
}
function renderToolbar() {
  const rows = records;
  $("totalValue").textContent = rows.length;
  $("drekopfValue").textContent = rows.filter(row => row.company === companies[0]).length;
  $("grubenblitzValue").textContent = rows.filter(row => row.company === companies[1]).length;
  $("dueValue").textContent = rows.filter(hasDue).length;
  $("statDrekopf").setAttribute("aria-pressed", state.filters.company?.value === companies[0]);
  $("statGrubenblitz").setAttribute("aria-pressed", state.filters.company?.value === companies[1]);
  $("statDue").setAttribute("aria-pressed", state.due);
  for (const [key, placeholder] of [["company", "Alle Gesellschaften"], ["department", "Alle Abteilungen"]]) {
    const value = state.filters[key]?.value ?? "";
    fillSelect($(key), placeholder, uniqueValues(key, value));
    $(key).value = value;
  }
  const active = Object.entries(state.filters);
  const count = active.length + Number(state.due);
  $("filterCount").textContent = count;
  $("filterCount").hidden = !count;
  const chips = $("activeFilters");
  chips.replaceChildren();
  for (const [key, filter] of active) {
    const field = fieldByKey.get(key);
    const description = field.short + " · " + filterDescription(field, filter);
    const chip = button(description, "chip", () => updateFilter(key));
    chip.setAttribute("aria-label", "Filter entfernen – " + description);
    chip.insertAdjacentHTML("beforeend", icon("close"));
    chips.append(chip);
  }
  if (state.due) {
    const chip = button("Prüfung fällig", "chip", () => {
      state.due = false;
      state.page = 0;
      render();
    });
    chip.insertAdjacentHTML("beforeend", icon("close"));
    chips.append(chip);
  }
  if (count || state.query) chips.append(button("Filter zurücksetzen", "chip reset", clearFilters));
  chips.hidden = !chips.childElementCount;
}
function filterDescription(field, filter) {
  if (filter.mode === "empty") return "Leer";
  if (filter.mode === "filled") return "Ausgefüllt";
  if (filter.from && filter.to) return format(field, filter.from) + " bis " + format(field, filter.to);
  if (filter.from) return "ab " + format(field, filter.from);
  if (filter.to) return "bis " + format(field, filter.to);
  return filter.value;
}
function renderHead(visible) {
  const headerRow = node("tr");
  for (const field of visible) {
    const th = node("th");
    th.scope = "col";
    const sorted = state.sortKey === field.key;
    if (sorted) th.setAttribute("aria-sort", state.descending ? "descending" : "ascending");
    const inner = node("div", "th-inner");
    const sort = button(field.short, "sort", () => {
      state.descending = sorted ? !state.descending : false;
      state.sortKey = field.key;
      state.page = 0;
      render();
    });
    sort.title = field.label + " sortieren";
    sort.insertAdjacentHTML("beforeend", icon(sorted ? (state.descending ? "descending" : "ascending") : "sort", "sort-icon"));
    const filter = button("", "column-filter" + (state.filters[field.key] ? " active" : ""), () => openFilters(field.key));
    filter.innerHTML = icon("filter");
    filter.setAttribute("aria-label", "Filtern nach " + field.label);
    filter.title = filter.getAttribute("aria-label");
    inner.append(sort, filter);
    th.append(inner);
    headerRow.append(th);
  }
  $("tableHead").replaceChildren(headerRow);
}
function tableCell(field, row) {
  const value = row[field.key];
  const cell = node("td");
  if (field.key === "plate") {
    const plate = button(value, "plate", () => openVehicle(row));
    plate.title = "Fahrzeug " + value + " öffnen";
    cell.append(plate);
  } else if (!value) {
    const empty = node("span", "dim", "–");
    empty.setAttribute("aria-label", "Kein Eintrag");
    cell.append(empty);
  } else if (field.key === "company") {
    const style = value === companies[1] ? "gb" : "ok";
    cell.append(node("span", "pill " + style, value));
  } else if (field.type === "boolean") {
    cell.append(node("span", value === "Ja" ? "pill ok" : "dim", value));
  } else if (field.group === "inspections") {
    const status = monthStatus(value);
    const display = format(field, value);
    const date = status ? button(display, "pill due-pill " + status, () => {
      document.dispatchEvent(new CustomEvent("create-service-from-vehicle", {detail:row.id}));
    }) : node("span", "", display);
    if (status) {
      const label = status === "past" ? "Überfällig" : "Fällig bis Ende des Folgemonats";
      date.title = label + " · Serviceauftrag anlegen";
      date.setAttribute("aria-label", field.label + " · " + display + " · " + date.title);
    }
    cell.append(date);
  } else {
    cell.textContent = format(field, value);
  }
  return cell;
}
function renderTable() {
  const rows = matchingRows();
  const columns = state.columns.map(key => fieldByKey.get(key));
  const pageCount = Math.max(1, Math.ceil(rows.length / state.pageSize));
  state.page = Math.min(state.page, pageCount - 1);
  const start = state.page * state.pageSize;
  const end = Math.min(rows.length, start + state.pageSize);
  renderHead(columns);
  const bodyRows = rows.slice(start, end).map(row => {
    const tr = node("tr");
    tr.append(...columns.map(field => tableCell(field, row)));
    return tr;
  });
  $("tableBody").replaceChildren(...bodyRows);
  $("resultSummary").textContent = rows.length + " von " + records.length + " Fahrzeugen";
  $("tableScroll").hidden = !rows.length;
  $("empty").hidden = Boolean(rows.length);
  const hasVehicles = Boolean(records.length);
  $("emptyTitle").textContent = hasVehicles ? "Keine passenden Fahrzeuge" : "Ihr Fahrzeugbestand ist leer";
  $("emptyText").textContent = hasVehicles ? "Ändern Sie die Suche oder die aktiven Filter." : "Legen Sie ein Fahrzeug an oder importieren Sie eine CSV-Datei.";
  $("emptyAction").textContent = hasVehicles ? "Filter zurücksetzen" : "Fahrzeug anlegen";
  $("range").textContent = rows.length ? (start + 1) + "–" + end + " von " + rows.length : "0 Fahrzeuge";
  $("previous").disabled = state.page === 0;
  $("next").disabled = state.page >= pageCount - 1;
  $("exportButton").disabled = !rows.length;
}
function render() {
  renderToolbar();
  renderTable();
}
function fieldGroup(label, child) {
  const group = node("fieldset", "field-group");
  group.append(node("legend", "", label), child);
  return group;
}
function labeled(label, control, full = false) {
  const wrapper = node("label", full ? "field full" : "field");
  wrapper.append(node("span", "", label), control);
  return wrapper;
}
function input(type, value = "") {
  const control = node("input");
  control.type = type;
  control.value = value;
  if (type === "month" && control.type === "text") {
    control.placeholder = "JJJJ-MM";
    control.pattern = "[0-9]{4}-(0[1-9]|1[0-2])";
  }
  return control;
}
function openFilters(key) {
  draftFilters = structuredClone(state.filters);
  $("filterSearch").value = "";
  renderFilterFields(key);
  $("filterDialog").showModal();
  if (key) {
    const target = $("filter-" + key);
    target.scrollIntoView({block:"start"});
    target.querySelector("summary").focus();
  } else {
    $("filterSearch").focus();
  }
}
function renderFilterFields(openKey) {
  const elements = [];
  for (const [group, label] of Object.entries(groups)) {
    const list = node("div");
    for (const field of fields.filter(item => item.group === group)) {
      const saved = draftFilters[field.key] ?? {};
      const details = node("details", "filter-item");
      details.id = "filter-" + field.key;
      details.dataset.search = normalized(field.label + " " + field.short);
      details.open = field.key === openKey || Boolean(draftFilters[field.key]);
      details.append(node("summary", "", field.label + (saved.mode ? " · " + filterDescription(field, saved) : "")));
      const controls = node("div", "filter-controls");
      const mode = node("select");
      const isCalendar = ["date", "month"].includes(field.type);
      const isChoice = ["company", "boolean"].includes(field.type) || field.key === "department";
      const modes = isCalendar ? [["range", "Zeitraum"]] : isChoice ? [["equals", "Auswahl"]] : [["contains", "Enthält"], ["equals", "Ist genau"]];
      for (const [value, text] of [...modes, ["empty", "Ist leer"], ["filled", "Ist ausgefüllt"]]) {
        mode.append(new Option(text, value));
      }
      mode.value = saved.mode ?? modes[0][0];
      controls.append(labeled("Bedingung", mode, true));
      const from = input(field.type, saved.from ?? "");
      const to = input(field.type, saved.to ?? "");
      const value = isChoice ? node("select") : input("text", saved.value ?? "");
      if (isChoice) {
        fillSelect(value, "Beliebig", field.type === "boolean" ? ["Ja", "Nein"] : uniqueValues(field.key, saved.value));
        value.value = saved.value ?? "";
      }
      const values = isCalendar ? [labeled("Von", from), labeled("Bis", to)] : [labeled("Wert", value, true)];
      controls.append(...values);
      function updateDraft() {
        const modeValue = mode.value;
        const needsValue = !["empty", "filled"].includes(modeValue);
        for (const control of values) control.hidden = !needsValue;
        const filter = {mode:modeValue};
        if (needsValue && isCalendar) {
          filter.from = from.value;
          filter.to = to.value;
        } else if (needsValue) {
          filter.value = value.value.trim();
        }
        if (!needsValue || filter.from || filter.to || filter.value) draftFilters[field.key] = filter;
        else delete draftFilters[field.key];
        details.querySelector("summary").textContent = field.label + (draftFilters[field.key] ? " · " + filterDescription(field, filter) : "");
      }
      mode.addEventListener("change", updateDraft);
      for (const control of [from, to, value]) {
        control.addEventListener("input", updateDraft);
        control.addEventListener("change", updateDraft);
      }
      updateDraft();
      details.append(controls);
      list.append(details);
    }
    elements.push(fieldGroup(label, list));
  }
  $("filterFields").replaceChildren(...elements);
  searchFilterFields();
}
function searchFilterFields() {
  const value = normalized($("filterSearch").value);
  for (const group of $("filterFields").children) {
    const entries = [...group.querySelectorAll("details")];
    entries.forEach(entry => {
      entry.hidden = !entry.dataset.search.includes(value);
    });
    group.hidden = entries.every(entry => entry.hidden);
  }
}
function openColumns(keys = state.columns) {
  draftColumns = [...keys];
  renderColumnFields();
  $("columnDialog").showModal();
}
function renderColumnFields() {
  const elements = Object.entries(groups).map(([group, label]) => {
    const list = node("div");
    for (const field of fields.filter(item => item.group === group)) {
      const control = input("checkbox");
      control.checked = draftColumns.includes(field.key);
      control.disabled = field.key === "plate";
      control.addEventListener("change", () => {
        if (control.checked) draftColumns.push(field.key);
        else draftColumns = draftColumns.filter(key => key !== field.key);
      });
      const row = node("label", "check");
      row.append(control, node("span", "", field.label));
      list.append(row);
    }
    return fieldGroup(label, list);
  });
  $("columnFields").replaceChildren(...elements);
}
function openVehicle(row = null) {
  editing = row;
  $("vehicleTitle").textContent = row ? row.plate + " bearbeiten" : "Fahrzeug anlegen";
  $("deleteVehicle").hidden = !row;
  $("vehicleServices").hidden = !row;
  $("vehicleHistory").hidden = !row;
  $("vehicleInspections").hidden = !row;
  $("vehicleMileage").hidden = !row;
  $("vehicleDocuments").hidden = !row;
  $("vehicleComments").hidden = !row;
  $("mileageHistory").open = false;
  renderMileage(row);
  const elements = Object.entries(groups).map(([group, label]) => {
    const grid = node("div", "form-grid");
    for (const field of fields.filter(item => item.group === group)) {
      const value = row?.[field.key] ?? "";
      const isBoolean = field.type === "boolean";
      const isCompany = field.type === "company";
      const control = isBoolean ? node("select") : input(isCompany ? "text" : field.type, value);
      if (isBoolean) {
        fillSelect(control, "Keine Angabe", ["Ja", "Nein"]);
        control.value = value;
      }
      if (isCompany || field.key === "department") {
        const list = node("datalist");
        list.id = "values-" + field.key;
        for (const option of uniqueValues(field.key, value)) list.append(new Option(option, option));
        control.setAttribute("list", list.id);
        grid.append(list);
      }
      if (field.key === "plate") {
        control.required = true;
        control.autocapitalize = "characters";
      }
      control.name = field.key;
      const entry = labeled(field.label + (field.key === "plate" ? " *" : ""), control);
      if (group === "inspections") {
        const description = input("text", row?.inspectionDescriptions?.[field.key] ?? "");
        description.name = "inspection-description-" + field.key;
        description.maxLength = 500;
        const item = node("div","inspection-date-field");
        item.append(entry,labeled("Kurzbeschreibung · " + field.short,description));
        grid.append(item);
      } else {
        grid.append(entry);
      }
    }
    return fieldGroup(label, grid);
  });
  $("vehicleFields").replaceChildren(...elements);
  $("vehicleDialog").showModal();
  if (row) $("vehicleDialog").dispatchEvent(new Event("vehicle-opened"));
}
async function loadFleetVehicles() {
  const request = ++fleetLoad;
  try {
    const result = await fleetApi.records("vehicles");
    if (request === fleetLoad) {
      $("fleetSyncStatus").textContent = "Gemeinsamer Fahrzeugbestand · automatisch synchronisiert";
      if (sameFleetRecords(records,result.records)) return;
      records = result.records;
      render();
      if ($("vehicleDialog").open && editing) renderMileage(records.find(row => row.id === editing.id));
      document.dispatchEvent(new Event("fleet-vehicles-changed"));
    }
  } catch (error) {
    if (request === fleetLoad) $("fleetSyncStatus").textContent = error.message;
  }
}

async function updateRecords(update) {
  if (document.body.dataset.rolePreview) {
    notify("Die Bearbeitervorschau ist schreibgeschützt.");
    return false;
  }
  let saved = 0;
  try {
    const {records:current} = await fleetApi.records("vehicles");
    const next = update(current);
    const before = new Map(current.map(row=>[row.id,row]));
    const retained = new Set(next.map(row=>row.id));
    const steps = next.filter(row=>row !== before.get(row.id)).map(row=>({id:row.id,revision:before.get(row.id)?.revision,record:row}));
    steps.push(...current.filter(row=>!retained.has(row.id)).map(row=>({id:row.id,revision:row.revision,remove:true})));
    for (let index = 0; index < steps.length; index += 100) {
      const result = await fleetApi.mutate("vehicles",steps.slice(index,index+100));
      saved += result.saved.length;
      if (result.conflicts.length) throw new VehicleError("Mindestens ein Fahrzeug wurde zwischenzeitlich geändert oder das Kennzeichen ist vergeben.");
    }
    await loadFleetVehicles();
    return true;
  } catch (error) {
    notify((saved ? saved + " Fahrzeuge gespeichert. " : "") + error.message);
    await loadFleetVehicles();
    return false;
  }
}
class VehicleError extends Error {}

const mileageNumber = new Intl.NumberFormat("de-DE");
const mileageDate = new Intl.DateTimeFormat("de-DE", {
  dateStyle:"medium", timeStyle:"medium", timeZone:"Europe/Berlin"
});

function setMileageTime(element, value) {
  element.dateTime = value;
  element.textContent = mileageDate.format(new Date(value)) + " (Berlin)";
}

function renderMileage(vehicle) {
  const [current, ...history] = vehicle?.mileageEntries ?? [];
  $("mileageValue").textContent = current ? mileageNumber.format(current.km) + " km" : "Noch kein Kilometerstand erfasst";
  $("mileageTimestamp").hidden = !current;
  if (current) setMileageTime($("mileageTimestamp"), current.recordedAt);
  $("editMileage").textContent = current ? "Kilometerstand aktualisieren" : "Kilometerstand erfassen";
  $("mileageHistory").hidden = !history.length;
  $("mileageHistorySummary").textContent = "Kilometerhistorie (" + history.length + ")";
  $("mileageEntries").replaceChildren(...history.map(entry => {
    const item = node("li", "history-entry mileage-entry");
    const timestamp = node("time", "dim");
    setMileageTime(timestamp, entry.recordedAt);
    item.append(node("strong", "", mileageNumber.format(entry.km) + " km"), timestamp);
    return item;
  }));
}

function openMileage() {
  const vehicle = records.find(row => row.id === editing?.id);
  if (!vehicle) {
    notify("Dieses Fahrzeug ist nicht mehr im Bestand.");
    return;
  }
  $("mileagePlate").textContent = vehicle.plate;
  $("mileageDialogTitle").textContent = $("editMileage").textContent;
  const input = $("mileageInput");
  input.value = vehicle.mileageEntries?.[0]?.km ?? "";
  $("mileageDialog").showModal();
  input.select();
}

async function storeMileage(event) {
  event.preventDefault();
  const vehicleId = editing?.id;
  const input = $("mileageInput");
  const km = input.valueAsNumber;
  if (!vehicleId || !Number.isSafeInteger(km) || km < 0) return;
  const dialog = $("mileageDialog");
  const save = $("saveMileage");
  if (save.disabled) return;
  dialog.setAttribute("aria-busy", "true");
  for (const control of event.currentTarget.elements) control.disabled = true;
  const saved = await updateRecords(current => {
    if (!current.some(row => row.id === vehicleId)) {
      throw new VehicleError("Dieses Fahrzeug wurde bereits gelöscht.");
    }
    const entry = {km, recordedAt:new Date().toISOString()};
    return current.map(row => row.id === vehicleId
      ? {...row, mileageEntries:[entry, ...(row.mileageEntries ?? [])]}
      : row);
  });
  for (const control of $("mileageForm").elements) control.disabled = false;
  dialog.removeAttribute("aria-busy");
  if (saved) {
    dialog.close();
    renderMileage(records.find(row => row.id === vehicleId));
    notify("Kilometerstand gespeichert");
  }
}

async function storeVehicle(event) {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  for (const key of Object.keys(data)) data[key] = data[key].trim();
  data.plate = data.plate.toLocaleUpperCase("de");
  data.company = companyName(data.company);
  data.inspectionDescriptions = {};
  for (const key of inspectionKeys) {
    const field = "inspection-description-" + key;
    if (data[field]) data.inspectionDescriptions[key] = data[field];
    delete data[field];
  }
  if (!compact(data.plate)) {
    notify("Bitte geben Sie ein Kennzeichen ein.");
    return;
  }
  const original = editing;
  const editingId = original?.id;
  const control = $("saveVehicle");
  control.disabled = true;
  const saved = await updateRecords(current => {
    if (editingId && !current.some(row => row.id === editingId)) {
      throw new VehicleError("Dieses Fahrzeug wurde bereits gelöscht.");
    }
    if (current.some(row => row.id !== editingId && compact(row.plate) === compact(data.plate))) {
      throw new VehicleError("Dieses Kennzeichen ist bereits im Bestand erfasst.");
    }
    if (editingId) {
      const patch = Object.fromEntries(Object.entries(data).filter(([key,value]) => key !== "inspectionDescriptions" && value !== (original[key] ?? "")));
      const latest = current.find(row=>row.id === editingId);
      const descriptions = {...latest.inspectionDescriptions};
      for (const key of inspectionKeys) {
        const before = original.inspectionDescriptions?.[key] ?? "";
        const after = data.inspectionDescriptions[key] ?? "";
        if (before !== after) {
          if (after) descriptions[key] = after;
          else delete descriptions[key];
        }
      }
      return current.map(row => row.id === editingId ? {...row,...patch,inspectionDescriptions:descriptions} : row);
    }
    return [...current, {id:crypto.randomUUID(), ...data}];
  });
  control.disabled = false;
  if (saved) {
    $("vehicleDialog").close();
    render();
    notify("Fahrzeug gespeichert");
  }
}
function confirmVehicleDeletion() {
  if (!editing) return;
  $("deleteMessage").textContent = "Das Fahrzeug " + editing.plate + " wird dauerhaft aus dem Bestand gelöscht.";
  $("deleteDialog").showModal();
}
async function deleteVehicle() {
  if (!editing) return;
  const {id, plate} = editing;
  const control = $("confirmDelete");
  control.disabled = true;
  const deleted = await updateRecords(current => current.filter(row => row.id !== id));
  control.disabled = false;
  if (deleted) {
    $("deleteDialog").close();
    $("vehicleDialog").close();
    editing = null;
    render();
    ($("tableBody").querySelector("button.plate") ?? $("emptyAction")).focus({preventScroll:true});
    notify("Fahrzeug " + plate + " gelöscht");
  }
}
function notify(message) {
  clearTimeout(toastTimer);
  const toast = $("toast");
  const openDialog = [...document.querySelectorAll("dialog[open]")].at(-1);
  (openDialog ?? document.body).append(toast);
  toast.textContent = message;
  toast.hidden = false;
  toastTimer = setTimeout(() => { toast.hidden = true; }, 5000);
}
function csvEscape(value) {
  const text = String(value ?? "");
  const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(text) ? "'" + text : text;
  return '"' + safe.replace(/"/g, '""') + '"';
}
function exportCsv(rows, filename, columns = fields) {
  const lines = [
    columns.map(field => csvEscape(field.label)).join(";"),
    ...rows.map(row => columns.map(field => csvEscape(row[field.key])).join(";"))
  ];
  const url = URL.createObjectURL(new Blob(["\uFEFF", lines.join("\r\n"), "\r\n"], {type:"text/csv;charset=utf-8"}));
  const link = node("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, "");
  const header = clean.split(/\r?\n/, 1)[0].replace(/"([^"]|"")*"/g, "");
  const delimiter = header.includes(";") ? ";" : header.includes("\t") ? "\t" : ",";
  const table = [];
  let row = [];
  let value = "";
  let quoted = false;
  function finishRow() {
    row.push(value);
    if (row.some(cell => cell.trim())) table.push(row);
    row = [];
    value = "";
  }
  for (let index = 0; index < clean.length; index += 1) {
    const character = clean[index];
    if (character === '"') {
      if (quoted && clean[index + 1] === '"') {
        value += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (quoted) {
      value += character;
    } else if (character === delimiter) {
      row.push(value);
      value = "";
    } else if (character === "\r" || character === "\n") {
      finishRow();
      if (character === "\r" && clean[index + 1] === "\n") index += 1;
    } else {
      value += character;
    }
  }
  if (quoted) throw new Error("Die Datei enthält ein offenes Anführungszeichen.");
  finishRow();
  return table;
}
function headerKey(value) {
  return normalized(value).normalize("NFKC").replace(/[^a-z0-9äöüß]/g, "");
}
const importHeaders = new Map();
for (const field of fields) {
  for (const name of [field.label, field.short, field.key]) importHeaders.set(headerKey(name), field);
}
for (const [label, key] of Object.entries({
  "Amtliches Kennzeichen":"plate", "Fahrzeugart":"type", "Fahrzeugtypen":"type", "Marke":"make",
  "Fahrgestellnummer":"vin", "EZ":"registered", "Firma":"company", "Mandant":"company",
  "GGVS T9":"adr", "ADR":"adr", "UVV Ladebordwand":"uvv", "Tankprüfung":"tank",
  "Nächste HU":"hu", "Nächste AU":"au", "Nächste SP":"sp", "Maut":"toll"
})) importHeaders.set(headerKey(label), fieldByKey.get(key));

function canonicalDate(value, type) {
  const iso = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(value);
  const localMonth = /^(\d{1,2})[./](\d{4})$/.exec(value);
  const localDate = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value);
  let year, month, day;
  if (iso) [, year, month, day] = iso;
  else if (localMonth) [, month, year] = localMonth;
  else if (localDate) [, day, month, year] = localDate;
  if (!year || Number(year) < 1 || Number(month) < 1 || Number(month) > 12) return "";
  const monthValue = year + "-" + month.padStart(2, "0");
  if (type === "month") return monthValue;
  if (!day) return "";
  const date = monthValue + "-" + day.padStart(2, "0");
  const parsed = new Date(date + "T00:00:00Z");
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date ? "" : date;
}
function coerceCell(field, source) {
  let value = source.trim();
  if (/^'[\s]*[=+\-@]/.test(value)) value = value.slice(1);
  if (!value) return "";
  if (field.type === "company") return companyName(value);
  if (field.key === "plate") return value.toLocaleUpperCase("de");
  if (field.type === "boolean") {
    if (["ja", "j", "yes", "true", "1", "x"].includes(normalized(value))) return "Ja";
    if (["nein", "n", "no", "false", "0"].includes(normalized(value))) return "Nein";
    throw new Error(field.label + " erwartet Ja oder Nein.");
  }
  if (field.type === "date" || field.type === "month") {
    const date = canonicalDate(value, field.type);
    if (!date) throw new Error(field.label + (field.type === "month" ? " erwartet einen gültigen Monat (MM.JJJJ)." : " erwartet ein gültiges Datum (TT.MM.JJJJ)."));
    return date;
  }
  return value;
}
function stageCsv(text) {
  const [header, ...body] = parseCsv(text);
  if (!header || !body.length) throw new Error("Die CSV-Datei enthält keine Fahrzeugzeilen.");
  const columns = header.map(name => importHeaders.get(headerKey(name)));
  const mapped = columns.filter(Boolean);
  if (!mapped.some(field => field.key === "plate")) throw new Error("Die Spalte „Kennzeichen“ fehlt.");
  if (new Set(mapped.map(field => field.key)).size !== mapped.length) throw new Error("Mindestens eine Fahrzeugspalte kommt mehrfach vor.");
  const incoming = [];
  const seen = new Set();
  for (const [index, cellRow] of body.entries()) {
    try {
      if (cellRow.length !== header.length) throw new Error("Die Anzahl der Zellen weicht von der Kopfzeile ab.");
      const row = {};
      columns.forEach((field, position) => {
        if (field) row[field.key] = coerceCell(field, cellRow[position]);
      });
      const plate = compact(row.plate);
      if (!plate) throw new Error("Ein Kennzeichen fehlt.");
      if (seen.has(plate)) throw new Error("Das Kennzeichen „" + row.plate + "“ kommt mehrfach vor.");
      seen.add(plate);
      incoming.push(row);
    } catch (error) {
      throw new Error("Datensatz " + (index + 1) + " · " + error.message);
    }
  }
  return {incoming, ignored:header.filter((_, index) => !columns[index]).filter(Boolean)};
}
function importMessage(text, error = false) {
  $("importSummary").textContent = text;
  $("importSummary").classList.toggle("error", error);
  $("importSummary").hidden = false;
}
function openImport() {
  pendingImport = null;
  $("csvFile").value = "";
  $("importSummary").hidden = true;
  $("commitImport").disabled = true;
  $("importDialog").showModal();
}
async function previewImport() {
  const file = $("csvFile").files[0];
  pendingImport = null;
  $("commitImport").disabled = true;
  $("importSummary").hidden = true;
  if (!file) return;
  try {
    const bytes = await file.arrayBuffer();
    let content;
    try {
      content = new TextDecoder("utf-8", {fatal:true}).decode(bytes);
    } catch {
      content = new TextDecoder("windows-1252").decode(bytes);
    }
    if ($("csvFile").files[0] !== file || !$("importDialog").open) return;
    pendingImport = stageCsv(content);
    const {records: current} = await fleetApi.records("vehicles");
    if ($("csvFile").files[0] !== file || !$("importDialog").open) return;
    const currentPlates = new Set(current.map(row => compact(row.plate)));
    const updates = pendingImport.incoming.filter(row => currentPlates.has(compact(row.plate))).length;
    const inserts = pendingImport.incoming.length - updates;
    const skipped = pendingImport.ignored.length ? " Nicht zugeordnete Spalten: " + pendingImport.ignored.join(", ") + "." : "";
    importMessage(inserts + " neu · " + updates + " werden aktualisiert." + skipped);
    $("commitImport").disabled = false;
  } catch (error) {
    if ($("csvFile").files[0] === file) importMessage(error.message, true);
  }
}
async function importRecords() {
  if (!pendingImport) return;
  const {incoming} = pendingImport;
  const control = $("commitImport");
  control.disabled = true;
  const imported = await updateRecords(current => {
    const byPlate = new Map(current.map(row => [compact(row.plate), row]));
    for (const row of incoming) {
      const plate = compact(row.plate);
      const record = byPlate.get(plate);
      byPlate.set(plate, {...(record ?? {id:crypto.randomUUID()}), ...row});
    }
    return [...byPlate.values()];
  });
  control.disabled = false;
  if (imported) {
    $("importDialog").close();
    state.sortKey = null;
    state.descending = false;
    clearFilters();
    notify(incoming.length + " Fahrzeuge importiert");
    pendingImport = null;
  }
}
document.querySelectorAll("[data-icon]").forEach(element => { element.innerHTML = icon(element.dataset.icon); });
document.querySelectorAll("[data-close]").forEach(control => {
  control.addEventListener("click", () => control.closest("dialog").close());
});
document.querySelectorAll("dialog").forEach(dialog => {
  dialog.addEventListener("click", event => {
    if (event.target !== dialog || dialog.hasAttribute("data-no-backdrop-close") || dialog.getAttribute("aria-busy") === "true") return;
    const {left, right, top, bottom} = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
});
$("newVehicle").addEventListener("click", () => openVehicle());
$("vehicleForm").addEventListener("submit", storeVehicle);
$("editMileage").addEventListener("click", openMileage);
$("mileageForm").addEventListener("submit", storeMileage);
$("mileageDialog").addEventListener("cancel", event => {
  if ($("saveMileage").disabled) event.preventDefault();
});
$("deleteVehicle").addEventListener("click", confirmVehicleDeletion);
$("confirmDelete").addEventListener("click", deleteVehicle);
$("statTotal").addEventListener("click", clearFilters);
$("statDrekopf").addEventListener("click", () => updateFilter("company", {mode:"equals", value:companies[0]}));
$("statGrubenblitz").addEventListener("click", () => updateFilter("company", {mode:"equals", value:companies[1]}));
$("statDue").addEventListener("click", () => {
  state.due = !state.due;
  state.page = 0;
  render();
});
for (const key of ["company", "department"]) {
  $(key).addEventListener("change", event => {
    const value = event.target.value;
    updateFilter(key, value ? {mode:"equals", value} : undefined);
  });
}
$("query").addEventListener("input", event => {
  state.query = event.target.value;
  state.page = 0;
  render();
});
$("openFilters").addEventListener("click", () => openFilters());
$("filterSearch").addEventListener("input", searchFilterFields);
$("clearDraft").addEventListener("click", () => {
  draftFilters = {};
  renderFilterFields();
});
$("applyFilters").addEventListener("click", () => {
  for (const [key, value] of Object.entries(draftFilters)) {
    const field = fieldByKey.get(key);
    for (const bound of ["from", "to"]) {
      if (!value[bound]) continue;
      const date = canonicalDate(value[bound], field.type);
      if (!date) {
        notify(field.label + " · Bitte geben Sie einen gültigen Zeitraum ein.");
        return;
      }
      value[bound] = date;
    }
    if (value.from && value.to && value.from > value.to) {
      notify(field.label + " · Das Enddatum liegt vor dem Startdatum.");
      return;
    }
  }
  state.filters = draftFilters;
  state.page = 0;
  $("filterDialog").close();
  render();
});
$("openColumns").addEventListener("click", () => openColumns());
$("allColumns").addEventListener("click", () => {
  draftColumns = fields.map(field => field.key);
  renderColumnFields();
});
$("defaultColumns").addEventListener("click", () => {
  draftColumns = [...defaultColumns];
  renderColumnFields();
});
$("applyColumns").addEventListener("click", () => {
  state.columns = draftColumns;
  savePreferences();
  $("columnDialog").close();
  render();
});
$("pageSize").value = state.pageSize;
$("pageSize").addEventListener("change", event => {
  state.pageSize = Number(event.target.value);
  state.page = 0;
  savePreferences();
  renderTable();
});
$("previous").addEventListener("click", () => {
  state.page -= 1;
  $("tableScroll").scrollTop = 0;
  renderTable();
});
$("next").addEventListener("click", () => {
  state.page += 1;
  $("tableScroll").scrollTop = 0;
  renderTable();
});
$("emptyAction").addEventListener("click", () => records.length ? clearFilters() : openVehicle());
$("importButton").addEventListener("click", openImport);
$("exportButton").addEventListener("click", () => exportCsv(matchingRows(), "Fuhrpark_Gefiltert.csv"));
$("downloadTemplate").addEventListener("click", () => exportCsv([], "Fuhrpark_Importvorlage.csv"));
$("csvFile").addEventListener("change", previewImport);
$("commitImport").addEventListener("click", importRecords);
document.addEventListener("fleet-auto-sync",loadFleetVehicles);
function syncVisibleFleet() {
  if (!document.hidden) document.dispatchEvent(new Event("fleet-auto-sync"));
}
document.addEventListener("visibilitychange",syncVisibleFleet);
setInterval(syncVisibleFleet,10000);
render();
loadFleetVehicles();
