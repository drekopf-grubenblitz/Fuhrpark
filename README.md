# Drekopf & Grubenblitz Fuhrparkmanagement – Firmenserver

Diese Version hat dieselbe Fuhrpark-Oberfläche wie Version 17 und startet mit einem leeren Bestand. Sie benötigt Node.js 24 LTS (ab 24.15), Microsoft Entra ID und Cloudflare Turnstile. Fuhrparkdaten, PDFs, Fotos, Anhänge und Rollen werden zentral in der lokalen SQLite-Datenbank gespeichert. Das Repository enthält nur den Code und leere Datenbankmigrationen.

## 1. Microsoft und Turnstile vorbereiten

1. Im Microsoft Entra Admin Center eine **Web-App** für Konten **nur in diesem Organisationsverzeichnis** registrieren. Die App-ID und die Verzeichnis-ID übernehmen.
2. Unter **Authentication** die Plattform **Web** und die exakte Redirect-URI eintragen, zum Beispiel `https://fuhrpark.example.org/auth/callback`. Ein Client-Geheimnis anlegen und dessen Wert geschützt verwahren. Für Kollegen aus einem zweiten Microsoft-Verzeichnis kann eure IT Gastkonten im gewählten Verzeichnis einrichten. Für den Fuhrpark gilt jeweils die Objekt-ID im freigegebenen Verzeichnis.
3. In Entra **Conditional Access** für diese Anwendung **Mehrstufige Authentifizierung** verlangen. Den Geltungsbereich für Administratoren, Bearbeiter und gegebenenfalls Gastkonten prüfen. Diese anwendungsbezogene Richtlinie benötigt die passende Entra-Lizenz. MFA wird von der produktiven Entra-Richtlinie erzwungen und ist im Testcode nicht nachgebildet. Falls bereits ein gültiger MFA-Nachweis vorliegt, kann Entra ihn abhängig von eurer Richtlinie wiederverwenden.
4. In Cloudflare ein Turnstile-Widget für den exakten Host der Fuhrparkadresse erstellen. Den öffentlichen Site Key und den privaten Secret Key übernehmen. Eigene Schlüssel für Test und Produktion verwenden.

## 2. Auf dem Firmenserver starten

1. `.env.example` nach `.env` kopieren. `PUBLIC_ORIGIN` muss der exakten HTTPS-Fuhrparkadresse ohne abschließenden Schrägstrich entsprechen. In `ADMIN_ENTRA_OBJECT_ID` kommt die **Objekt-ID des ersten Administrators im Microsoft-Verzeichnis**, in `ADMIN_EMAIL` seine Firmenadresse. Die Objekt-ID ist etwas anderes als die Client-ID der App. Die Datei nur für das Dienstkonto lesbar machen und aus Versionsverwaltung und Uploads heraushalten.
2. In einem Terminal im Projektordner ausführen

   ```bash
   npm ci --omit=dev
   npm run build
   npm start
   ```

3. Node lauscht nur auf `127.0.0.1:8080`. Richtet auf demselben Server einen HTTPS-Reverse-Proxy für die Firmenadresse ein und leitet an diesen Loopback-Port weiter. Auch `/auth/callback` muss unter der HTTPS-Adresse ankommen. Der Proxy muss mindestens 50 MiB pro Upload erlauben. Veröffentlicht nur den HTTPS-Proxy. Der Node-Port, die SQLite-Datenbank und die Konfiguration sind intern. Für den späteren Dauerbetrieb den Prozess mit dem betriebssystemüblichen Dienstmanager unter einem eigenen Dienstkonto ausführen.
4. Für den Betrieb verwendet die App ausgehend `login.microsoftonline.com` und `challenges.cloudflare.com`. Beide Verbindungen müssen von eurem Server erreichbar sein. Bei eingeschränkten Firmennetzen muss der Browser die genannten Dienste für die Anmeldung erreichen.

## 3. Benutzer verwalten und abnehmen

- Erster Login mit dem in `.env` angegebenen Administratorkonto. Der Server legt den geschützten ersten Zugang an.
- Unter **Benutzerverwaltung → Benutzer anlegen** Namen, Firmen-E-Mail-Adresse, Objekt-ID aus Entra und Rolle hinterlegen. Die Berechtigung richtet sich nach der stabilen Objekt-ID. Die Adresse dient der Anzeige und Kommunikation.
- Den direkten Aufruf einer Fahrzeugdatei ohne Sitzung testen. Einen Bearbeiter anmelden und einen Serviceauftrag speichern. Prüfen, dass ein Bearbeiter keine Benutzer verwalten kann. Einen gesperrten Zugang testen und die Entra-Anmeldeprotokolle auf die angewendete MFA-Richtlinie prüfen.
- Vor der Datenübernahme ein Backup-Konzept einrichten. Für eine Offline-Sicherung den Dienst stoppen und das gesamte persistente Verzeichnis aus `DATA_DIR` sichern. Die bestehenden Datensätze, Benutzerzuordnungen und Anhänge der früheren Installation müssen bei Bedarf mit einem separaten, geprüften Migrationslauf übernommen werden.
- `npm test` prüft die lokale Datenbank und Serverlogik mit temporären Testdaten. Die echte Anmeldung lässt sich nach Einrichtung von Entra und Turnstile in der Testinstanz abnehmen.

## Hinweise zur Anmeldung

Abmelden beendet die Fuhrpark-Sitzung. Eine bestehende Microsoft-Sitzung im Browser bleibt dabei bestehen. Ein neuer Zugang muss von einem Fuhrpark-Administrator freigegeben werden. Ein erfolgreiches CAPTCHA verleiht keine Berechtigung.
