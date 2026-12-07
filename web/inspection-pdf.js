"use strict";

const inspectionTimestamp = new Intl.DateTimeFormat("de-DE", {
  dateStyle:"medium", timeStyle:"medium", timeZone:"Europe/Berlin"
});
const inspectionDate = value => inspectionTimestamp.format(new Date(value)) + " (Berlin)";
const inspectionStatus = {ok:"In Ordnung", bad:"Mangel", na:"Nicht zutreffend"};

function inspectionPdf(record) {
  function pdfString(value) {
    const windows = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
    const codes = [128,130,131,132,133,134,135,136,137,138,139,140,142,145,146,147,148,149,150,151,152,153,154,155,156,158,159];
    const hex = [...String(value)].map(character => {
      const code = character.codePointAt(0);
      if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) return code.toString(16).padStart(2, "0");
      return (codes[windows.indexOf(character)] ?? 63).toString(16);
    }).join("");
    return "<" + hex + ">";
  }

  const pages = [];
  const images = [];
  let stream, pageImages, y;
  const green = "0.07 0.3 0.2";
  const dark = "0.1 0.17 0.14";
  function text(value, x, height, size = 10, bold = false, color = dark) {
    stream.push("BT " + color + " rg /" + (bold ? "FB" : "FR") + " " + size + " Tf 1 0 0 1 " + x + " " + height + " Tm " + pdfString(value) + " Tj ET");
  }
  function page() {
    stream = [];
    pageImages = [];
    pages.push({stream, images:pageImages});
    stream.push(green + " rg 0 781 595 61 re f");
    text("DREKOPF & GRUBENBLITZ", 42, 812, 13, true, "1 1 1");
    text("Fahrzeugkontrolle · " + record.catalog + " · " + record.plate, 42, 793, 10, false, "1 1 1");
    text(record.number, 42, 29, 9);
    text("Seite " + pages.length, 505, 29, 9);
    y = 751;
  }
  function reserve(height) {
    if (y - height < 55) page();
  }
  const metrics = document.createElement("canvas").getContext("2d");
  function wrap(value, size, bold) {
    metrics.font = (bold ? "bold " : "") + size + "px Arial";
    const lines = [];
    for (const paragraph of String(value).split(/\r?\n/)) {
      let line = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const candidate = line ? line + " " + word : word;
        if (metrics.measureText(candidate).width <= 505) {
          line = candidate;
        } else {
          if (line) lines.push(line);
          line = "";
          for (const character of word) {
            if (metrics.measureText(line + character).width > 505) {
              lines.push(line);
              line = "";
            }
            line += character;
          }
        }
      }
      lines.push(line);
    }
    return lines;
  }
  function paragraph(value, size = 10, bold = false, color = dark) {
    for (const line of wrap(value, size, bold)) {
      const height = size + 4;
      reserve(height);
      text(line, 42, y, size, bold, color);
      y -= height;
    }
  }

  function placePhoto(photo, label) {
    const scale = Math.min(505 / photo.width, 290 / photo.height);
    const width = (photo.width * scale).toFixed(2);
    const height = photo.height * scale;
    const caption = wrap("Foto · " + label + " · " + photo.name, 9, false);
    reserve(height + caption.length * 13 + 13);
    for (const line of caption) {
      text(line, 42, y, 9);
      y -= 13;
    }
    const index = images.push(photo) - 1;
    pageImages.push(index);
    stream.push("q " + width + " 0 0 " + height.toFixed(2) + " 42 " + (y - height).toFixed(2) + " cm /Im" + index + " Do Q");
    y -= height + 12;
  }

  page();
  paragraph("Kontrollprotokoll", 21, true, green);
  paragraph([record.plate, record.vehicle, record.company].filter(Boolean).join(" · "), 11, true);
  paragraph("Gestartet am " + inspectionDate(record.createdAt));
  paragraph("Abgeschlossen am " + inspectionDate(record.completedAt));
  paragraph("Ergebnis: " + Object.values(record.results).filter(answer => answer.status === "bad").length + " Prüfpunkte mit Mangel");
  y -= 14;
  let section = "";
  for (const point of record.items) {
    if (point.section !== section) {
      reserve(68);
      section = point.section;
      paragraph(section, 12, true, green);
    }
    const result = record.results[point.id];
    reserve(44);
    paragraph(point.label + " – " + inspectionStatus[result.status], 10, true, result.status === "bad" ? "0.55 0.13 0.12" : dark);
    if (result.extra) paragraph("Zusatzangabe: " + result.extra);
    if (result.comment) paragraph("Bemerkung: " + result.comment);
    for (const photo of result.photos ?? []) placePhoto(photo, point.label);
    y -= 5;
  }
  reserve(260);
  paragraph("Unterschriften", 13, true, green);
  for (const [role, person] of [
    ["Fahrer", record.signers.driver], ["Fuhrparkverantwortliche Person / Prüfer", record.signers.reviewer]
  ]) {
    reserve(117);
    paragraph(role + ": " + person.name, 11, true);
    paragraph("Unterzeichnet am " + inspectionDate(person.signedAt), 9);
    const top = y;
    stream.push("0.75 0.81 0.77 RG 0.6 w 42 " + (top - 67) + " 201 67 re S");
    stream.push(dark + " RG 1.25 w 1 J 1 j");
    for (const stroke of person.strokes) {
      const path = stroke.map(([x, v], i) => (46 + x * 193).toFixed(2) + " " + (top - 3 - v * 61).toFixed(2) + (i ? " l" : " m"));
      if (path.length > 1) stream.push(path.join(" ") + " S");
    }
    y -= 82;
  }

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count " + pages.length + " /Kids [" + pages.map((_, i) => (5 + i * 2) + " 0 R").join(" ") + "] >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
  ];
  const firstImageObject = 5 + pages.length * 2;
  pages.forEach(({stream:commands, images:pageImageIndices}, i) => {
    const content = commands.join("\n") + "\n";
    const references = pageImageIndices.map(index => "/Im" + index + " " + (firstImageObject + index) + " 0 R").join(" ");
    const xObjects = references ? " /XObject << " + references + " >>" : "";
    objects.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /FR 3 0 R /FB 4 0 R >>" + xObjects + " >> /Contents " + (6 + i * 2) + " 0 R >>");
    objects.push("<< /Length " + content.length + " >>\nstream\n" + content + "endstream");
  });
  // Encode JPEG streams as ASCII hex so object offsets count exactly one byte per character.
  const hexBytes = Array.from({length:256}, (_, index) => index.toString(16).padStart(2, "0"));
  for (const photo of images) {
    const bytes = atob(photo.jpeg.slice(photo.jpeg.indexOf(",") + 1));
    const encoded = Array.from(bytes, byte => hexBytes[byte.charCodeAt(0)]).join("") + ">\n";
    objects.push("<< /Type /XObject /Subtype /Image /Width " + photo.width + " /Height " + photo.height +
      " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length " + encoded.length +
      " >>\nstream\n" + encoded + "endstream");
  }
  let file = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, i) => {
    offsets.push(file.length);
    file += (i + 1) + " 0 obj\n" + object + "\nendobj\n";
  });
  const xref = file.length;
  file += "xref\n0 " + offsets.length + "\n0000000000 65535 f \n" + offsets.slice(1).map(offset => String(offset).padStart(10, "0") + " 00000 n \n").join("");
  file += "trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return new Blob([file], {type:"application/pdf"});
}
