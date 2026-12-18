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

1. Luftgewehr um 09:00 hinzufügen. Luftpistole um 09:30 überschneidet sich damit; um 10:30 ist die Meldung möglich.
2. Mannschaftswunsch setzen, Meldung einreichen und in der Vereinsprüfung bei Bedarf `M1` oder `M2` zuordnen.
3. Meldung bestätigen und anschließend als Landesschießwart den Startplan freigeben.
4. Die Startkarten oder die persönliche Demo-Abrechnung öffnen und über den Browser drucken oder als PDF speichern.

Die Demo speichert ihren Zustand im aktuellen Browser. Rollen sind simuliert, die Abrechnung ist eine Vorschau und die Anzahl freier Plätze basiert auf festgelegten Beispieldaten. Der gemeinsame Mehrbenutzerbetrieb ist der nächste Ausbauschritt.

Fachliche Entscheidungen, Vorbilder und der weitere Ausbau stehen in [docs/PROJEKT.md](docs/PROJEKT.md).
