"use strict";

function calendarServiceAppointment(order) {
  if (order.confirmed) return {kind:"confirmed",value:order.confirmed};
  const wish = order.repairWish || order.desired;
  if (order.closed && order.planned) return {kind:"planned",value:order.planned};
  if (wish) return {kind:"desired",value:wish};
  return order.planned ? {kind:"planned",value:order.planned} : null;
}

function createServiceCalendar({openOrder, vehicleName, appointment}) {
  const localDay = new Intl.DateTimeFormat("sv-SE", {dateStyle:"short", timeZone:"Europe/Berlin"});
  const monthLabel = new Intl.DateTimeFormat("de-DE", {month:"long", year:"numeric", timeZone:"UTC"});
  const dayLabel = new Intl.DateTimeFormat("de-DE", {weekday:"long", day:"numeric", month:"long", year:"numeric", timeZone:"UTC"});
  const shortDate = new Intl.DateTimeFormat("de-DE", {day:"numeric", month:"2-digit", year:"numeric", timeZone:"UTC"});
  const weekdays = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  const appointmentLabel = {confirmed:"Bestätigt", planned:"Geplant", desired:"Wunschtermin"};
  const today = () => localDay.format(new Date());
  const toDate = key => new Date(key + "T00:00:00Z");
  const toKey = date => date.toISOString().slice(0, 10);
  const content = $("calendarContent");
  let selected = today();
  let mode = "month";
  let orders = [];
  let loading = false;
  let loadError = false;

  function addDays(key, count) {
    const date = toDate(key);
    date.setUTCDate(date.getUTCDate() + count);
    return toKey(date);
  }

  function firstDayOfWeek(key) {
    return addDays(key, -((toDate(key).getUTCDay() + 6) % 7));
  }

  function move(direction) {
    if (mode === "month") {
      const date = toDate(selected.slice(0, 7) + "-01");
      date.setUTCMonth(date.getUTCMonth() + direction);
      selected = toKey(date);
    } else {
      selected = addDays(selected, direction * (mode === "week" ? 7 : 1));
    }
    draw();
  }

  function calendarRange() {
    if (mode === "day") {
      return {first:selected, last:selected, period:dayLabel.format(toDate(selected))};
    }
    if (mode === "week") {
      const first = firstDayOfWeek(selected);
      const last = addDays(first, 6);
      return {first, last, period:shortDate.formatRange(toDate(first), toDate(last))};
    }
    const first = selected.slice(0, 7) + "-01";
    const nextMonth = toDate(first);
    nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
    return {first, last:addDays(toKey(nextMonth), -1), period:monthLabel.format(toDate(first))};
  }

  function eventsInRange(first, last) {
    if (loadError) return [];
    const matching = [];
    for (const order of orders) {
      const appointment = calendarServiceAppointment(order);
      if (!appointment) continue;
      const {kind,value} = appointment;
      const key = value.slice(0, 10);
      if (key >= first && key <= last) matching.push({order, key, kind, time:value.slice(11, 16)});
    }
    return matching.sort((a, b) => a.key.localeCompare(b.key) || a.time.localeCompare(b.time) || collator.compare(a.order.type, b.order.type));
  }

  function eventList(events) {
    const list = node("ul", "calendar-events");
    for (const {order, kind, time} of events) {
      const item = node("li");
      const action = button("", "calendar-event " + kind, () => openOrder(order));
      action.dataset.calendarOrder = order.id;
      const tentative = kind !== "confirmed" && !order.closed;
      const details = [time, appointmentLabel[kind], order.closed ? "Erledigt" : tentative ? "Unbestätigt" : ""].filter(Boolean).join(" · ");
      const title = vehicleName(order) + " · " + (serviceNames(order.type,order.positions).join(" + ") || order.type);
      action.append(node("strong","",(tentative ? "? · " : "") + title),node("small","",details));
      if (kind !== "desired" && order.plannedEnd) action.append(node("small","","Geplant bis " + appointment(order.plannedEnd)));
      item.append(action);
      list.append(item);
    }
    return list;
  }

  function buildGrid(first, last, events) {
    const scroller = node("div", "calendar-grid-scroll");
    scroller.tabIndex = 0;
    scroller.setAttribute("aria-label", "Kalender, horizontal scrollbar");
    const grid = node("div", "calendar-grid" + (mode === "week" ? " calendar-week" : ""));
    weekdays.forEach(label => grid.append(node("div", "calendar-weekday", label)));
    const from = firstDayOfWeek(first);
    const until = addDays(firstDayOfWeek(last), 6);
    const currentDay = today();
    const byDay = new Map();
    for (const event of events) {
      if (!byDay.has(event.key)) byDay.set(event.key, []);
      byDay.get(event.key).push(event);
    }
    for (let key = from; key <= until; key = addDays(key, 1)) {
      const date = key;
      const inRange = key >= first && key <= last;
      const cell = node("div", "calendar-cell" + (inRange ? "" : " outside") + (key === currentDay ? " today" : ""));
      const label = mode === "week" ? key.slice(8) + "." + key.slice(5, 7) + "." : String(Number(key.slice(8)));
      const day = button(label, "calendar-date", () => {
        selected = date;
        mode = "day";
        draw();
        $("calendarPeriod").focus({preventScroll:true});
      });
      day.setAttribute("aria-label", "Tagesansicht für " + dayLabel.format(toDate(key)));
      if (key === currentDay) day.setAttribute("aria-current", "date");
      cell.append(day);
      if (byDay.has(key)) cell.append(eventList(byDay.get(key)));
      grid.append(cell);
    }
    scroller.append(grid);
    return scroller;
  }

  function draw() {
    if ($("calendarView").hidden) return;
    const {first, last, period} = calendarRange();
    $("calendarPeriod").textContent = period;
    const events = eventsInRange(first, last);
    $("calendarCount").textContent = loading ? "Termine werden geladen …" : loadError ? "Termine konnten nicht geladen werden." : events.length === 1 ? "1 Termin" : events.length + " Termine";
    $("calendarRetry").hidden = !loadError || loading;
    const undated = orders.filter(order => !order.closed && !calendarServiceAppointment(order)).length;
    $("calendarUndated").hidden = loading || loadError || !undated;
    $("calendarUndated").textContent = "Ohne Termin (" + undated + ")";
    for (const control of document.querySelectorAll("[data-calendar-mode]")) {
      control.setAttribute("aria-pressed", String(control.dataset.calendarMode === mode));
    }
    const orderId = document.activeElement?.dataset.calendarOrder;
    const scroll = content.querySelector(".calendar-grid-scroll")?.scrollLeft ?? 0;
    if (mode === "day") {
      const agenda = node("div", "calendar-agenda");
      if (events.length) agenda.append(eventList(events));
      else if (!loading && !loadError) agenda.append(node("p", "calendar-empty", "Für diesen Tag sind keine Servicetermine erfasst."));
      content.replaceChildren(agenda);
    } else {
      const grid = buildGrid(first, last, events);
      content.replaceChildren(grid);
      grid.scrollLeft = scroll;
    }
    if (orderId) {
      const replacement = [...content.querySelectorAll("[data-calendar-order]")].find(action => action.dataset.calendarOrder === orderId);
      (replacement ?? $("calendarPeriod")).focus({preventScroll:true});
    }
  }

  $("calendarPrevious").addEventListener("click", () => move(-1));
  $("calendarNext").addEventListener("click", () => move(1));
  $("calendarToday").addEventListener("click", () => {
    selected = today();
    draw();
  });
  document.querySelectorAll("[data-calendar-mode]").forEach(control => {
    control.addEventListener("click", () => {
      mode = control.dataset.calendarMode;
      draw();
    });
  });
  return {
    render(entries, state) {
      orders = entries;
      loading = state.loading;
      loadError = state.loadError;
      draw();
    }
  };
}
