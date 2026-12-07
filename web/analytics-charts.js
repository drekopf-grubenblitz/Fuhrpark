"use strict";

const insightsChartTypes = {
  bars:"Balken", columns:"Säulen", donut:"Ring", line:"Linie", table:"Tabelle"
};
const insightsPalette = ["#156b47","#5b7c99","#a46a24","#774970","#487b81","#7a823f","#a05342","#365d7e"];
const insightsTone = {past:"#a33830",soon:"#a56813",neutral:"#728981"};
const insightsNumbers = new Intl.NumberFormat("de-DE");
const insightsPercent = new Intl.NumberFormat("de-DE",{style:"percent",maximumFractionDigits:1});

function insightsTable(entries,unit) {
  const scroller = node("div","insights-table-scroll");
  const table = node("table");
  const header = node("thead");
  const heading = node("tr");
  for (const text of ["Kategorie",unit]) {
    const cell = node("th","",text);
    cell.scope = "col";
    heading.append(cell);
  }
  header.append(heading);
  const body = node("tbody");
  for (const {label,value} of entries) {
    const row = node("tr");
    row.append(node("td","",label),node("td","",insightsNumbers.format(value)));
    body.append(row);
  }
  table.append(header,body);
  scroller.append(table);
  return scroller;
}

function insightsBars(entries,vertical) {
  const max = entries.reduce((result,{value})=>Math.max(result,value),0);
  const list = node("ul",vertical ? "insights-columns" : "insights-bars");
  for (const {label,value,tone} of entries) {
    const row = node("li");
    const number = node("strong","",insightsNumbers.format(value));
    const category = node("span","",label);
    const track = node("div","insights-track");
    track.setAttribute("aria-hidden","true");
    const bar = node("div","insights-bar");
    bar.style.setProperty("--bar-size", max ? (value/max*100) + "%" : "0%");
    if (tone) bar.style.backgroundColor = insightsTone[tone];
    track.append(bar);
    if (vertical) {
      category.title = label;
      row.append(number,track,category);
    } else {
      const title = node("div","insights-bar-heading");
      title.append(category,number);
      row.append(title,track);
    }
    list.append(row);
  }
  return list;
}

function insightsDonut(entries) {
  const total = entries.reduce((sum,{value})=>sum + value,0);
  const graph = node("div","insights-donut-layout");
  const ring = node("div","insights-ring");
  ring.setAttribute("aria-hidden","true");
  const center = node("div","insights-ring-center");
  center.append(node("strong","",insightsNumbers.format(total)),node("span","","Gesamt"));
  ring.append(center);
  const legend = node("ul","insights-legend");
  let previous = 0;
  const segments = [];
  for (const [index,{label,value}] of entries.entries()) {
    const color = insightsPalette[index % insightsPalette.length];
    const percent = total ? value/total : 0;
    const end = previous + percent * 100;
    if (value) segments.push(color + " " + previous + "% " + end + "%");
    previous = end;
    const item = node("li");
    const marker = node("span","insights-swatch");
    marker.setAttribute("aria-hidden","true");
    marker.style.backgroundColor = color;
    item.append(marker,node("span","",label),node("strong","",insightsNumbers.format(value) + " · " + insightsPercent.format(percent)));
    legend.append(item);
  }
  if (segments.length) ring.style.background = "conic-gradient(" + segments.join(",") + ")";
  graph.append(ring,legend);
  return graph;
}

function insightsLine(entries) {
  const canvas = node("canvas","insights-line");
  canvas.width = 1200;
  canvas.height = 440;
  canvas.setAttribute("role","img");
  canvas.setAttribute("aria-label","Zeitlicher Verlauf. Die einzelnen Werte stehen unter Als Tabelle anzeigen.");
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.scale(2,2);
  const left = 54, right = 577, top = 14, bottom = 178;
  const max = entries.reduce((result,{value})=>Math.max(result,value),1);
  const step = Math.max(1,Math.ceil(max/4));
  const ceiling = step * 4;
  const y = value => bottom - value/ceiling * (bottom-top);
  const monthIndex = key => Number(key.slice(0,4))*12 + Number(key.slice(5,7));
  const first = monthIndex(entries[0].key), span = monthIndex(entries.at(-1).key) - first;
  const x = key => span ? left + (monthIndex(key)-first)/span*(right-left) : (left+right)/2;
  ctx.font = "15px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.fillStyle = "#53655c";
  for (let value = 0; value <= ceiling; value += step) {
    const height = y(value);
    ctx.strokeStyle = "#dce5de";
    ctx.beginPath();
    ctx.moveTo(left,height);
    ctx.lineTo(right,height);
    ctx.stroke();
    ctx.fillText(insightsNumbers.format(value),left-8,height+5);
  }
  ctx.strokeStyle = "#156b47";
  ctx.lineWidth = 3;
  ctx.beginPath();
  entries.forEach(({key,value},index) => {
    if (index && monthIndex(key) - monthIndex(entries[index-1].key) === 1) ctx.lineTo(x(key),y(value));
    else ctx.moveTo(x(key),y(value));
  });
  ctx.stroke();
  if (entries.length <= 31) {
    ctx.fillStyle = "#156b47";
    for (const {key,value} of entries) {
      ctx.beginPath();
      ctx.arc(x(key),y(value),4,0,Math.PI*2);
      ctx.fill();
    }
  }
  ctx.fillStyle = "#53655c";
  const labelStep = Math.max(1,Math.ceil((entries.length-1)/4));
  let lastX = -Infinity;
  for (const [index,{key}] of entries.entries()) {
    if (index % labelStep && index !== entries.length-1) continue;
    const position = x(key);
    if (position-lastX < 75 || (index !== entries.length-1 && x(entries.at(-1).key)-position < 75)) continue;
    ctx.textAlign = position === left ? "left" : position === right ? "right" : "center";
    ctx.fillText(key.slice(5,7) + "/" + key.slice(0,4),position,bottom+24);
    lastX = position;
  }
  return canvas;
}

function renderInsightsChart(container,entries,unit,type) {
  if (!entries.some(entry=>entry.value)) {
    container.replaceChildren(node("p","history-message dim","Keine Daten für diese Auswahl."));
    return;
  }
  const exact = insightsTable(entries,unit);
  if (type === "table") {
    container.replaceChildren(exact);
    return;
  }
  const diagram = type === "line" ? insightsLine(entries) : type === "donut" ? insightsDonut(entries)
    : insightsBars(entries,type === "columns");
  const details = node("details","insights-data");
  details.append(node("summary","","Als Tabelle anzeigen"),exact);
  container.replaceChildren(...(diagram ? [diagram,details] : [exact]));
}
