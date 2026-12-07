"use strict";

(() => {
  const chapters = [
    {
      id:"fahrzeuge", title:"Fahrzeuge finden und pflegen", keywords:"kennzeichen fin erstzulassung leistung filter suche spalten import liste gesellschaft abteilung",
      intro:"Die Fahrzeugübersicht zeigt den gemeinsamen Bestand. Über das Kennzeichen öffnest du die Fahrzeugakte.",
      steps:["Nutze die Suche oder filtere direkt im Spaltenkopf. Mehrere Filter lassen sich miteinander kombinieren.",
        "Unter Spalten kannst du die Anzeige zusammenstellen. Ein Klick auf eine Überschrift sortiert die Tabelle.",
        "Öffne das Kennzeichen, ändere die Stammdaten und bestätige mit Fahrzeug speichern."],
      image:["handbook-fahrzeuge.webp","Fahrzeugübersicht mit Suche, Spalten und zwei Beispielfahrzeugen"], target:"vehiclesNav"
    },
    {
      id:"import",title:"CSV und alte Browserdaten übernehmen",keywords:"csv import vorlage excel migration umzug browser backup übertragen gemeinsam",
      intro:"Fahrzeug-CSV und frühere Browserdaten lassen sich in den gemeinsamen Bestand übernehmen.",
      steps:["Für neue Stammdaten öffne Fahrzeuge → CSV importieren. Lade bei Bedarf die CSV-Vorlage herunter.",
        "Prüfe in der Vorschau, was neu angelegt und was aktualisiert wird. Bestehende Fahrzeuge werden über das Kennzeichen abgeglichen. Leere Zellen in mitgelieferten Spalten leeren vorhandene Werte.",
        "Wenn im früheren Browserprofil lokale Daten liegen, erscheint unter Fahrzeuge die einmalige Aktion Browserdaten übernehmen. Die Vorschau zeigt erkannte Einträge und Konflikte. Nach Bestätigung sind die übernommenen Daten und Dateien für die berechtigten Nutzer sichtbar."],
      target:"vehiclesNav"
    },
    {
      id:"akten",title:"Kilometer, Dateien und interne Kommentare",keywords:"akte kilometerstand historie dateien fahrzeugschein kommentare löschen durchstreichen notiz revisionshistorie zeitstempel",
      intro:"Die Fahrzeugakte bündelt Kilometerhistorie, Fahrzeugdateien und interne Kommentare. Die Kommentar-Chronik steht auch in gespeicherten Serviceaufträgen zur Verfügung.",
      steps:["Öffne das Kennzeichen. Gib unter Kilometerstand den neuen Wert ein. Beim Speichern wird der Eintrag mit Datum und Uhrzeit versehen. Ältere Werte bleiben in der Kilometerhistorie.",
        "Unter Fahrzeugdateien kannst du Anhänge hinzufügen und herunterladen.",
        "Ein neuer Kommentar erhält automatisch Autor, Datum und Uhrzeit. Durchstreichen und Wiederherstellen werden protokolliert. Administratoren können Kommentare löschen. In der Chronik bleiben der Zeitpunkt und die Person, die gelöscht hat, sichtbar."],
      image:["handbook-akte.webp","Fahrzeugakte eines Beispielfahrzeugs mit Kilometerstand und Fahrzeugkontrollen"], target:"vehiclesNav"
    },
    {
      id:"service",title:"Serviceauftrag und Werkstattanfrage",keywords:"hu uvv sp au adr tachoprüfung fälligkeit auftrag serviceposition werkstatt outlook mail cc betreff terminerinnerung terminbestätigung versand reparatur buchung",
      intro:"Serviceaufträge kannst du frei anlegen oder aus fälligen Prüfungen des Fahrzeugs vorbelegen lassen.",
      steps:["Klicke in der Fahrzeugübersicht auf einen farblich markierten Prüftermin oder wähle im neuen Serviceauftrag ein Fahrzeug. Fällige Prüfungen werden als einzelne Positionen übernommen. Bereits offen eingeplante Prüfungen werden verlinkt.",
        "Prüfe die Kurzbeschreibungen, wähle bei Bedarf eine Werkstatt aus und trage das Wunschdatum für die Reparatur ein.",
        "Öffne E-Mail vorbereiten. Prüfe Werkstattadresse und Betreff mit Kennzeichen und Servicearten. Bei Bedarf kannst du CC, E-Mail-Art und weitere Angaben auswählen.",
        "Die Standard-Reparaturanfrage enthält die Kurzbeschreibungen und das eingetragene Reparaturwunschdatum. Sende den Entwurf manuell in Outlook und klicke im gespeicherten Auftrag auf Versand bestätigen.",
        "Mit Geplant von, Geplant bis und Bestätigter Termin verfolgst du die Abstimmung. Dateien und interne Kommentare bleiben beim gespeicherten Auftrag."],
      image:["handbook-service.webp","Maske für einen Serviceauftrag am Beispielfahrzeug"], target:"servicesNav"
    },
    {
      id:"kontrollen",title:"Fahrzeugkontrolle mit Fotos und PDF",keywords:"checkliste lkw transporter prüfpunkt sicherheit mangel bilder fotos unterschrift fahrer prüfer abgeschlossen protokoll entwurf",
      intro:"Du startest die Kontrolle aus der Fahrzeugakte und wählst die Checkliste für LKW oder Transporter.",
      steps:["Bewerte die Prüfpunkte und ergänze Bemerkungen. Fotos kannst du am jeweiligen Prüfpunkt hinzufügen. Einen begonnenen Stand kannst du als Entwurf speichern.",
        "Fahrer und die prüfende Person tragen ihre Namen ein und unterschreiben in den getrennten Feldern.",
        "Schließe die Kontrolle ab. Unter Fahrzeugkontrollen findest du das PDF mit Fotos und Unterschriften sowie, falls vorhanden, die separat abrufbaren Kontrollfotos."],
      target:"vehiclesNav"
    },
    {
      id:"kalender",title:"Servicekalender nutzen",keywords:"kalender tag woche monat datum termin bestätigung ansicht zeitplanung",
      intro:"Der Reiter Kalender zeigt die Werkstatttermine nach Tag, Woche oder Monat.",
      steps:["Wechsle die Ansicht mit Tag, Woche oder Monat. Mit Heute springst du zum aktuellen Zeitraum.",
        "Ein Fragezeichen zeigt einen unbestätigten Termin. Der Kalender verwendet zuerst das Reparaturwunschdatum, sonst den Wunschtermin oder den geplanten Termin. Ein bestätigter Termin ersetzt diesen Eintrag.",
        "Klicke auf einen Eintrag, um den Auftrag zu öffnen. Über Ohne Termin findest du offene Aufträge ohne Datum."],
      target:"calendarNav"
    },
    {
      id:"werkstaetten",title:"Werkstätten und Kontakte pflegen",keywords:"anschrift adresse telefon anrufen kontakt mail standard werkstatt-id csv import notizen",
      intro:"Unter Stammdaten findest du die Werkstätten mit ihren Kontakten.",
      steps:["Lege eine Werkstatt an und erfasse Anschrift, Ansprechpartner, Telefonnummern und E-Mail-Adressen. Für Serviceanfragen kannst du eine E-Mail-Adresse als Standard markieren.",
        "Per CSV lassen sich mehrere Kontakte derselben Werkstatt importieren. Die Vorschau zeigt Neuanlagen, Aktualisierungen und Zeilenfehler.",
        "Klicke auf eine Telefonnummer oder E-Mail-Adresse, um die zugehörige Telefon- oder Mail-App zu öffnen."],
      target:"workshopsNav"
    },
    {
      id:"auswertungen",title:"Auswertungen konfigurieren",keywords:"dashboard diagramm balken säulen ring linie tabelle statistik kennzahl filter auswertungen gesellschaft zeitraum gruppe abteilung ansicht",
      intro:"Stelle deine Auswertungsseite aus Fahrzeugbestand, Prüffristen, Serviceaufträgen und Fahrzeugkontrollen zusammen.",
      steps:["Setze Filter für Gesellschaft, Abteilung und Fahrzeugtyp. Der Zeitraum grenzt Serviceaufträge und Fahrzeugkontrollen ein. Bei Aufträgen zählt der Termin im Servicekalender, ersatzweise das Änderungsdatum. Bei Kontrollen zählt der Abschluss oder bei Entwürfen die Anlage.",
        "Wähle unter Auswertung hinzufügen eine Datenquelle. Öffne auf der Karte die Einstellungen für Gruppierung, Diagrammart, Titel, Sortierung und Kategorien. Ein Liniendiagramm steht bei Gruppierung nach Monat zur Verfügung.",
        "Dupliziere eine Karte für einen zweiten Blick auf dieselben Daten. Mit Nach oben und Nach unten änderst du die Reihenfolge. Unter Als Tabelle anzeigen stehen die exakten Werte.",
        "Speichere unter Gespeicherte Ansichten eine Kombination aus Filtern und Karten. Die gespeicherten Ansichten bleiben im jeweiligen Browser. Die Auswertungen verwenden den gemeinsamen Datenstand."],
      image:["handbook-auswertung.webp","Beispiel für Kennzahlen und Balkendiagramme der Fuhrparkauswertung"], target:"analyticsNav"
    },
    {
      id:"gemeinsam",title:"Gemeinsamer Bestand und Web-App",keywords:"browser gerät freigabe admin bearbeiter internet synchronisierung zugriff icon installieren pwa",
      intro:"Freigeschaltete Nutzer arbeiten mit den zentralen Daten. Offene Ansichten holen Änderungen regelmäßig nach.",
      steps:["Die Anmeldung erfolgt über das Microsoft-Firmenkonto. Die Fuhrpark-Administration hinterlegt die Entra-Objekt-ID und die Rolle in der Benutzerverwaltung.",
        "Die Benutzerverwaltung ist Administratoren vorbehalten. Bearbeiter verwenden die gemeinsam gespeicherten Fuhrparkfunktionen.",
        "Zum Installieren nutze App installieren, wenn dein Browser die Aktion anbietet, oder die Installationsfunktion im Browsermenü. Die App benötigt eine Internetverbindung."],
      target:"vehiclesNav"
    }
  ];
  const inspectionDemoSteps = [
    [0,"Fahrzeug öffnen"],[6.5,"Checkliste"],[9.75,"Prüfpunkt"],[13,"Fotos"],[16.25,"Unterschriften"],[19.5,"Abschluss"],[22.75,"PDF"]
  ];
  const demoSeconds = {fahrzeuge:13,import:16,akten:16,service:20,kontrollen:26,kalender:13,werkstaetten:16,auswertungen:16,gemeinsam:13};
  const query = $("handbookSearch");
  const article = $("handbookArticle");
  let active = chapters[0];

  function key(value) {
    return normalized(value).normalize("NFD").replace(/\p{Diacritic}/gu,"").replace(/ß/g,"ss");
  }

  function demoPlayer(chapter) {
    const source = "/handbook-demo-" + chapter.id;
    const figure = node("figure","handbook-demo");
    const video = node("video");
    video.controls = true;
    video.muted = true;
    video.playsInline = true;
    video.preload = "none";
    video.poster = source + ".webp";
    video.src = source + ".mp4";
    video.setAttribute("aria-label","Stumme Klickdemo: " + chapter.title);
    const caption = node("figcaption","","Klickdemo · " + demoSeconds[chapter.id] + " Sek. · ohne Ton");
    const fallback = node("p","handbook-demo-error","Das Video konnte nicht abgespielt werden.");
    fallback.hidden = true;
    const download = node("a","","Video öffnen");
    download.href = video.src;
    download.target = "_blank";
    download.rel = "noopener";
    fallback.append(" ",download);
    video.addEventListener("error",()=>{ fallback.hidden = false; });
    figure.append(video,caption,fallback);
    if (chapter.id === "kontrollen") {
      const topics = node("div","handbook-demo-steps");
      topics.setAttribute("role","group");
      topics.setAttribute("aria-label","Zu einem Schritt im Video springen");
      topics.append(...inspectionDemoSteps.map(([second,label])=>button(label,"button",()=>{
        video.currentTime = second;
        video.play().catch(()=>{});
      })));
      figure.append(topics);
    }
    return figure;
  }

  function showChapter(chapter, moveFocus = false) {
    active = chapter;
    const heading = node("h2","",chapter.title);
    heading.tabIndex = -1;
    const steps = node("ol");
    steps.append(...chapter.steps.map(text=>node("li","",text)));
    article.replaceChildren(heading,node("p","",chapter.intro),...(chapter.id === "gemeinsam" ? [] : [demoPlayer(chapter)]),steps);
    if (chapter.image) {
      const [source,alt] = chapter.image;
      const figure = node("figure");
      const image = node("img");
      image.src = "/" + source;
      image.alt = alt;
      image.loading = "lazy";
      figure.append(image,node("figcaption","","Screenshot mit Beispieldaten"));
      article.append(figure);
    }
    const nav = node("div","actions");
    const captions = {vehiclesNav:"Fahrzeuge öffnen",servicesNav:"Serviceaufträge öffnen",calendarNav:"Kalender öffnen",
      workshopsNav:"Stammdaten öffnen",analyticsNav:"Auswertungen öffnen"};
    nav.append(button(captions[chapter.target],"button",() => $(chapter.target).click()));
    article.append(nav);
    if (moveFocus) heading.focus({preventScroll:true});
  }

  function search(moveFocus = false) {
    const terms = key(query.value).split(/\s+/).filter(Boolean);
    const matches = chapters.map(chapter=>{
      const title = key(chapter.title);
      const content = key([chapter.title,chapter.keywords,chapter.intro,...chapter.steps].join(" "));
      return {chapter,score:terms.every(term=>content.includes(term))
        ? 1 + terms.reduce((sum,term)=>sum+(title.includes(term) ? 2 : 0),0) : 0};
    }).filter(item=>item.score).sort((a,b)=>b.score-a.score).map(item=>item.chapter);
    $("handbookResults").textContent = matches.length === 1 ? "1 Thema" : matches.length + " Themen";
    if (!matches.length) article.replaceChildren(node("h2","","Keine passenden Themen"),node("p","","Versuche es mit einem kürzeren Suchbegriff, etwa „CSV“, „Kalender“ oder „PDF“."));
    else if (!matches.includes(active) || moveFocus) showChapter(matches[0],moveFocus);
    else if (!article.children.length || article.firstElementChild.textContent !== active.title) showChapter(active);
    $("handbookTopics").replaceChildren(...matches.map(chapter=>{
      const item = button(chapter.title,"handbook-topic",() => {
        showChapter(chapter,true);
        search();
      });
      if (chapter === active) item.setAttribute("aria-current","true");
      return item;
    }));
  }

  query.addEventListener("input",() => search());
  query.addEventListener("keydown",event => {
    if (event.key === "Enter") { event.preventDefault(); search(true); }
    if (event.key === "Escape" && query.value) { query.value = ""; search(); }
  });
  document.querySelectorAll(".section-nav button:not(#handbookNav)").forEach(control=>control.addEventListener("click",()=>{
    if ($("handbookView").hidden) article.querySelector("video")?.pause();
  }));
  $("handbookNav").addEventListener("click",() => { search(); query.focus({preventScroll:true}); });
})();
