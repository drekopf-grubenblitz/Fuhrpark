"use strict";
const inspectionCatalogs = {
  "LKW": [
    {
      "id": "lkw-01",
      "section": "Persönliche Papiere",
      "label": "Personalausweis",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-02",
      "section": "Persönliche Papiere",
      "label": "FQN-Karte",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-03",
      "section": "Persönliche Papiere",
      "label": "Fahrerkarte",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-04",
      "section": "Persönliche Papiere",
      "label": "Fahrerlaubnis",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-05",
      "section": "Persönliche Papiere",
      "label": "PSA-Tasche",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-06",
      "section": "Persönliche Papiere",
      "label": "ADR-Schein",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-07",
      "section": "Fahrzeugpapiere",
      "label": "Fahrzeugschein für Zugmaschine, gegebenenfalls Auflieger/Anhänger",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-08",
      "section": "Fahrzeugpapiere",
      "label": "Zertifikat Entsorgungsfachbetrieb",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-09",
      "section": "Fahrzeugpapiere",
      "label": "Schriftliche Weisung GGVS/ADR",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-10",
      "section": "Fahrzeugpapiere",
      "label": "Original-Ausfertigung der Genehmigung nach GüKG einschließlich Genehmigungsnummer",
      "extra": "text",
      "safety": false
    },
    {
      "id": "lkw-11",
      "section": "Fahrzeugpapiere",
      "label": "Versicherungsbestätigung",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-12",
      "section": "Fahrzeugpapiere",
      "label": "Schadenspostkarte",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-13",
      "section": "Entsorgungsunterlagen",
      "label": "Begleit-/Übernahmeschein",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-14",
      "section": "Entsorgungsunterlagen",
      "label": "Entsorgungsnachweis",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-15",
      "section": "Sichtkontrolle",
      "label": "Kennzeichen",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-16",
      "section": "Sichtkontrolle",
      "label": "TÜV/HU einschließlich relevantem Termin",
      "extra": "date",
      "safety": false
    },
    {
      "id": "lkw-17",
      "section": "Sichtkontrolle",
      "label": "AU einschließlich relevantem Termin",
      "extra": "date",
      "safety": false
    },
    {
      "id": "lkw-18",
      "section": "Sichtkontrolle",
      "label": "SP einschließlich relevantem Termin",
      "extra": "date",
      "safety": false
    },
    {
      "id": "lkw-19",
      "section": "Sichtkontrolle",
      "label": "Spiegel",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-20",
      "section": "Sichtkontrolle",
      "label": "Bereifung",
      "extra": "",
      "safety": true
    },
    {
      "id": "lkw-21",
      "section": "Sichtkontrolle",
      "label": "Tachograph einschließlich zusätzlicher Angaben",
      "extra": "text",
      "safety": false
    },
    {
      "id": "lkw-22",
      "section": "Sichtkontrolle",
      "label": "Filter gesäubert",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-23",
      "section": "Sichtkontrolle",
      "label": "Flüssigkeitsverluste",
      "extra": "",
      "safety": true
    },
    {
      "id": "lkw-24",
      "section": "Sichtkontrolle",
      "label": "Beleuchtung",
      "extra": "",
      "safety": true
    },
    {
      "id": "lkw-25",
      "section": "Sichtkontrolle",
      "label": "Kessel-TÜV einschließlich relevantem Termin",
      "extra": "date",
      "safety": false
    },
    {
      "id": "lkw-26",
      "section": "Sichtkontrolle",
      "label": "B3 einschließlich zusätzlicher Angaben",
      "extra": "text",
      "safety": false
    },
    {
      "id": "lkw-27",
      "section": "Kontrolle der Ausrüstung",
      "label": "Warnkleidung",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-28",
      "section": "Kontrolle der Ausrüstung",
      "label": "Sicherheitsschuhe",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-29",
      "section": "Kontrolle der Ausrüstung",
      "label": "Warndreieck",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-30",
      "section": "Kontrolle der Ausrüstung",
      "label": "Besen, Schaufel und Eimer",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-31",
      "section": "Kontrolle der Ausrüstung",
      "label": "Verbandskasten einschließlich Gültigkeitsdatum",
      "extra": "date",
      "safety": false
    },
    {
      "id": "lkw-32",
      "section": "Kontrolle der Ausrüstung",
      "label": "Pylonen",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-33",
      "section": "Kontrolle der Ausrüstung",
      "label": "Warnlampe",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-34",
      "section": "Kontrolle der Ausrüstung",
      "label": "Bindemittel",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-35",
      "section": "Kontrolle der Ausrüstung",
      "label": "Kanalhaken",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-36",
      "section": "Kontrolle der Ausrüstung",
      "label": "Düsen einschließlich zusätzlicher Angaben",
      "extra": "text",
      "safety": false
    },
    {
      "id": "lkw-37",
      "section": "Kontrolle der Ausrüstung",
      "label": "Feuerlöscher",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-38",
      "section": "Ladungssicherung und Wartung",
      "label": "Schläuche",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-39",
      "section": "Ladungssicherung und Wartung",
      "label": "Kupplungsstücke",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-40",
      "section": "Ladungssicherung und Wartung",
      "label": "Letzte Abschmierung einschließlich Datum beziehungsweise Angabe",
      "extra": "date",
      "safety": false
    },
    {
      "id": "lkw-41",
      "section": "Erscheinungsbild",
      "label": "Sauberkeit außen",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-42",
      "section": "Erscheinungsbild",
      "label": "Sauberkeit innen",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-43",
      "section": "Erscheinungsbild",
      "label": "Vakuumfilter sauber",
      "extra": "",
      "safety": false
    },
    {
      "id": "lkw-44",
      "section": "Erscheinungsbild",
      "label": "HD-Filter sauber",
      "extra": "",
      "safety": false
    }
  ],
  "Transporter": [
    {
      "id": "transporter-01",
      "section": "Persönliche Papiere",
      "label": "Personalausweis",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-02",
      "section": "Persönliche Papiere",
      "label": "PSA-Tasche",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-03",
      "section": "Persönliche Papiere",
      "label": "Fahrerlaubnis",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-04",
      "section": "Fahrzeugpapiere",
      "label": "Fahrzeugschein",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-05",
      "section": "Fahrzeugpapiere",
      "label": "Tankkarte (DKV)",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-06",
      "section": "Sichtkontrolle",
      "label": "Kennzeichen",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-07",
      "section": "Sichtkontrolle",
      "label": "TÜV/HU einschließlich relevantem Termin",
      "extra": "date",
      "safety": false
    },
    {
      "id": "transporter-08",
      "section": "Sichtkontrolle",
      "label": "AU einschließlich relevantem Termin",
      "extra": "date",
      "safety": false
    },
    {
      "id": "transporter-09",
      "section": "Sichtkontrolle",
      "label": "Keine Schäden vorhanden",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-10",
      "section": "Sichtkontrolle",
      "label": "Spiegel",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-11",
      "section": "Sichtkontrolle",
      "label": "Bereifung",
      "extra": "",
      "safety": true
    },
    {
      "id": "transporter-12",
      "section": "Sichtkontrolle",
      "label": "Flüssigkeitsverluste",
      "extra": "",
      "safety": true
    },
    {
      "id": "transporter-13",
      "section": "Sichtkontrolle",
      "label": "Beleuchtung",
      "extra": "",
      "safety": true
    },
    {
      "id": "transporter-14",
      "section": "Sichtkontrolle",
      "label": "VDE-Prüfung einschließlich zusätzlicher Angaben",
      "extra": "text",
      "safety": false
    },
    {
      "id": "transporter-15",
      "section": "Sichtkontrolle",
      "label": "HD-Wartung einschließlich zusätzlicher Angaben",
      "extra": "text",
      "safety": false
    },
    {
      "id": "transporter-16",
      "section": "Kontrolle der Ausrüstung",
      "label": "Warnkleidung",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-17",
      "section": "Kontrolle der Ausrüstung",
      "label": "Sicherheitsschuhe",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-18",
      "section": "Kontrolle der Ausrüstung",
      "label": "Warndreieck",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-19",
      "section": "Kontrolle der Ausrüstung",
      "label": "Besen, Schaufel und Eimer",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-20",
      "section": "Kontrolle der Ausrüstung",
      "label": "Verbandskasten",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-21",
      "section": "Kontrolle der Ausrüstung",
      "label": "Pylonen",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-22",
      "section": "Kontrolle der Ausrüstung",
      "label": "Kanalhaken",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-23",
      "section": "Kontrolle der Ausrüstung",
      "label": "Düsen einschließlich zusätzlicher Angaben",
      "extra": "text",
      "safety": false
    },
    {
      "id": "transporter-24",
      "section": "Kontrolle der Ausrüstung",
      "label": "Feuerlöscher",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-25",
      "section": "Ladungssicherung und Vollständigkeit",
      "label": "Werkzeug vollständig",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-26",
      "section": "Ladungssicherung und Vollständigkeit",
      "label": "Ersatzteile vollständig",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-27",
      "section": "Ladungssicherung und Vollständigkeit",
      "label": "Sonstige Ladungssicherung beziehungsweise zusätzliche Angaben",
      "extra": "text",
      "safety": false
    },
    {
      "id": "transporter-28",
      "section": "Erscheinungsbild",
      "label": "Sauberkeit außen",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-29",
      "section": "Erscheinungsbild",
      "label": "Sauberkeit innen",
      "extra": "",
      "safety": false
    },
    {
      "id": "transporter-30",
      "section": "Erscheinungsbild",
      "label": "Sonstige Feststellungen zum Erscheinungsbild",
      "extra": "text",
      "safety": false
    }
  ]
};
