# Kyffhäuser Wettkampfportal

Interne Projektvorschau für die Organisation von Schießsportwettkämpfen des Kyffhäuserbunds. Die selbst gehostete React-Web-App verwendet Gütersloh/Bundesmeisterschaft 2026 als Beispiel. Zeiten, Preise, Teilnehmer und Platzbelegung sind **Demodaten**.

## Mit Docker testen

Voraussetzung: Docker mit Compose.

```sh
docker compose up --build -d
```

Danach [localhost:8080](http://localhost:8080) öffnen. Bei einem belegten Port `WEB_PORT` in der Umgebung oder in einer lokalen `.env` ändern. `docker compose down` stoppt die Vorschau. Compose bindet die App nur lokal; auf einem Server kann ein HTTPS-Reverse-Proxy sie über `127.0.0.1:8080` bereitstellen.

## Ohne Docker entwickeln

Mit Node.js 24:

```sh
npm ci
npm run dev
npm run build
```

Vite zeigt die Adresse der lokalen Vorschau an. Der Produktionsbuild landet in `dist/`.

## Demo durchspielen

1. Mit Testmitglied `1001` und `01.01.1980` anmelden. Bei Luftgewehr um 09:00 Uhr erscheinen zehn Standkacheln; Stand 2, 5 und 8 sind belegt. Einen freien Stand hinzufügen. Luftpistole um 09:30 überschneidet sich damit; um 10:30 ist die Meldung möglich.
2. Mannschaftswunsch setzen und Meldung einreichen. Als Testmitglied `1002` (gleiches Geburtsdatum, anderer Verein) ist die reservierte Standnummer belegt.
3. Meldungen in der Vereinsprüfung aufrufen, bei Bedarf `M1` oder `M2` zuordnen und bestätigen. Anschließend den Startplan freigeben.
4. Im eigenen Startplan Startkarten mit Verein und Standnummer oder die Musterrechnung mit Anschriften, Rechnungsdaten, Positionen und Zahlungsangaben öffnen und als PDF speichern.

Unter **Konfiguration** lassen sich Wettkampf, Disziplinen, Durchgänge, Anzahl der Stände sowie Aussteller- und Überweisungsdaten hinterlegen. Mitglieder werden über eine UTF‑8-CSV mit der dort verfügbaren Vorlage ergänzt. Der Import ist für Testdaten gedacht; ungültige Zeilen und doppelte Mitgliedsnummern führen dazu, dass die Datei nicht übernommen wird.

Die Demo speichert ihren Zustand im aktuellen Browser. Der Login mit Mitgliedsnummer und Geburtsdatum simuliert das spätere Portal, bietet aber keinen Zugriffsschutz für Echtdaten. Belegte Beispieldurchgänge und eingereichte Meldungen teilen sich die Standkapazität im gleichen Browser. Wettkampf- und Rechnungsdaten sind bei vorhandenen Starts gesperrt. Der gemeinsame Mehrbenutzerbetrieb mit Datenbank, serverseitiger Anmeldung, Rollen und Buchungssperren ist der nächste Ausbauschritt.

Fachliche Entscheidungen, Vorbilder und der weitere Ausbau stehen in [docs/PROJEKT.md](docs/PROJEKT.md).
