# Kyffhäuser Wettkampfportal

Selbst gehostetes Portal für Landes- und Bundesmeisterschaften. Die lokale Vorschau verwendet die Beispielsaison 2026 mit Demodaten.

- **Bedienung:** [Bebildertes Handbuch im laufenden Portal](http://localhost:8080/hilfe/) · [Kurzanleitung für Teilnehmer und Helfer](docs/ANLEITUNG.md)
- **Betrieb:** [Docker-Server, Mail und Sicherungen](docs/BETRIEB.md) · [Datenschutz und Aufbewahrung](docs/DATENSCHUTZ.md)
- **Projektstand:** [Technische Entscheidungen](docs/PROJEKT.md) · [Vollbetriebsplan und offene Abnahmen](docs/PLAN-VOLLBETRIEB.md) · [Regelabgleich 2026](docs/REGELABGLEICH-2026.md) · [Generalprobe](docs/GENERALPROBE.md)

**Umgesetzt und technisch geprüft:** mehrtägige Meldung und Vereinsprüfung, Standplanung mit Ausfall und Ersatz, A5-Startkarten, parallele Auswertung, Ergebnisfreigabe, Musterabrechnung und Archiv. Dazu kommen der Urkunden-Editor, Fehlermeldungen im Portal und im Mailbetrieb aktivierbare Mitgliedskonten mit Passwort-Wiederherstellung und Benachrichtigungen.

**Für den Echtbetrieb noch offen:** fachliche Freigabe und Vor-Ort-Probe, der offizielle Klub-Rundlauf, konkrete Geräteadapter sowie Mitgliederdatenquelle und produktive Server-, Mail- und Abrechnungsdaten. Automatische Frist- und Terminerinnerungen folgen separat.

## Saisonvorschau

Für die vollständige Saison `KYFF_SCENARIO=season` und einen neuen SQLite-Pfad setzen. Beispiel in PowerShell mit Node.js 24:

```powershell
npm ci
npm run build
$env:KYFF_SCENARIO="season"
$env:KYFF_DATABASE=".data/saison.sqlite"
$env:KYFF_BACKUP_DIR=".data/sicherungen"
npm start
```

Eine neue Compose-Installation verwendet PostgreSQL 17 und die Beispielsaison. Die einmalige Übernahme einer bestehenden SQLite-Datenbank ist in [Betrieb](docs/BETRIEB.md) beschrieben. **Demo zurücksetzen** betrifft alle Termine, Mitglieder und PDF-Ausschreibungen dieser Datenbank.

Auf der Anmeldeseite der Demo meldet ein Klick unter **Testzugänge** direkt mit dem gewählten Konto an. Über **Abmelden** geht es zurück zur Kontoauswahl.

| Wo testen? | Beispiel |
|---|---|
| BM 2026 an zwei Orten | Mit `1004` / `01.01.1990` „Wettkampf auswählen“ → „Bundesmeisterschaft 2026“ → „Jetzt teilnehmen“. Luftgewehr am 06.09. in Gütersloh wählen, dann „Weitere Disziplin hinzufügen“ → GK-L2 am 12.09. in Siegen. Gesamtbetrag im Beispiel: 23 €. |
| BM Siegen, 12.09.2026 | Als `1003` mit `01.01.1994` die vorbereitete Meldung prüfen. Nach Einreichen prüft `9001` die eingereichten Meldungen und `9002` gibt frei. |
| LM Siegen, 04.07.2026 | Drei freigegebene Teststarts, vorläufige Ergebnisse und offene Musterrechnungen. `9002` kann die Wertung zur Korrektur zurückziehen oder abschließen. `9003` sieht Standplan, Kontrolle, Ringe und Zahlungen im Wettkampfbüro. |
| LM Gütersloh, 27./28.06.2026, BM Gütersloh, 05./06.09.2026 | Zwei Wochenenden mit gemeinsam genutzten Ständen. Vor der ersten Meldung als `9003` konfigurieren. |

Alle Organisationskonten haben im Demobetrieb das Geburtsdatum `01.01.1980`. Die sechs Termine enthalten Testbelegungen und beispielhafte Zuordnungen von Disziplinen zu Zeitrastern. Historische Meldeschlüsse werden nicht automatisch aktiviert. Hinweise zu Betrieb, Sicherung und offenen Punkten: [Betrieb](docs/BETRIEB.md) und [Projekt](docs/PROJEKT.md).

**Startkarten ausprobieren:** Mit `9002` anmelden, „04.07.2026 · Landesmeisterschaft Siegen“ wählen und „Startkarten drucken (A4)“ öffnen. Einseitig auf A4 im Querformat drucken und an der gestrichelten Linie trennen. „Einzelblatt A5“ erzeugt je Start eine eigene A5-Seite. Die drei Beispielstarts sind bereits ausgewertet. Für einen vollständigen Durchlauf einen neuen Start anmelden, bestätigen und freigeben. Danach denselben Wettkampftag als `9005` (Waffenkontrolle), `9006` (Standaufsicht) und `9007` (Auswertung) aufrufen und nach der Startnummer suchen.

**Auswertung ausprobieren:** `9007` / `01.01.1980` → Landesmeisterschaft Siegen, 04.07.2026. Arbeitsplatz z. B. „PC 1“ nennen. Startnummer von der Karte scannen oder eintippen und Enter drücken. Alternativ einen Namen eingeben und den passenden Start anklicken. Zum Test der Sperre dieselbe Karte in einem zweiten Browserfenster mit eigener Anmeldung aufrufen. Bei den bereits gewerteten Beispielen „Abbrechen“ wählen, um die Ergebnisse zu behalten. [Ablauf, Sonderfälle und Reservierung](docs/PROJEKT.md#phase-6--zentrales-auswertungsbüro).

**Live-Ergebnisse ausprobieren:** Als Lea (`1003` / `01.01.1994`) „Ergebnisse“ → „Landesmeisterschaft Siegen 2026“ → „Live-Ergebnisse ansehen“ wählen. „Meine Ergebnisse“ zeigt den eigenen Einzelstart und die Mannschaft. Eine Zeile antippen für Serien oder die drei Einzelergebnisse. Als Kim (`1002` / `01.01.1970`) sind dieselben veröffentlichten Ranglisten aus einem anderen Verein sichtbar. `9002` findet unter „Ergebnisse“ die Abschlussprüfung und die Fristen. Die endgültige Freigabe betrifft die gesamte Meisterschaft. [Ablauf und Regeln](docs/PROJEKT.md#phase-7--live-ergebnisse-und-ranglisten).

**Phase 8 ausprobieren:** `9008` / `01.01.1980` → 04.07.2026 · Landesmeisterschaft Siegen. Der Kassenwart sieht oben die gesamte Meisterschaft und darunter die Rechnungen des ausgewählten Tages. „Nur offene Posten“ filtert nach Restbetrag. Eine CSV lässt sich vor der Buchung prüfen. Die Beispieldaten sind Muster ohne hinterlegte Bankverbindung.

**Urkunden ausprobieren:** Als `9003` unter **Verwaltung → Unterlagen und Abrechnung → Urkunden gestalten** ein Design oder eigenes Hintergrundbild wählen und ein Muster-PDF öffnen. Nach endgültiger Freigabe stehen unter **Ergebnisse** PDF-Ergebnislisten und Sammeldruck bereit. Mitglieder wie `1003` finden ihre fertigen Urkunden unter **Mein Wettkampfarchiv**. [Dokumente, Qualifikation und CSV-Format](docs/PROJEKT.md#phase-8--dokumente-qualifikation-und-finanzen).

**Phase 9 ausprobieren:** Als Verwaltung (`9003` / `01.01.1980`) im Wettkampfbüro „Kontrolle & Ringe“ → „Ergebnisse aus einer Gerätedatei übernehmen“ → „Gerät hinzufügen“. Die Auswertung (`9007` / `01.01.1980`) kann dann am ausgewählten Tag die Vorlage für offene Starts herunterladen und eine Datei im Portalformat prüfen. Für einen Speichertest wird ein freigegebener Start ohne Ergebnis benötigt. Die Siegener Beispielergebnisse sind bereits erfasst. [Dateiformat und Praxistest](docs/PROJEKT.md#phase-9--geräte-und-ergebnisdateien).

## Persönliche Testmeldung Siegen

Mit `KYFF_SCENARIO=siegen` und einer eigenen, neuen `KYFF_DATABASE` (z. B. `.data/siegen-persoenlich.sqlite`) starten. Der Startbestand wird nur beim Anlegen oder Zurücksetzen geladen. Grundlage: Meldebogen und Standplan Siegen 12.09.2026, Startgeld nach Sportschießen Aktuell II/2026. Die 40 Minuten sind der Belegungszeitraum aus dem Zeitraster; der vergangene Meldeschluss wird im Test nicht erzwungen.

- `1001` / `01.01.1980`: GK-L2 um 09:00 Uhr mit `VEREIN-1` eingereicht.
- `1003` / `01.01.1994`: Entwurf GK-L2 um 09:40 Uhr mit derselben Waffe und GK-L4 um 11:00 Uhr ohne gemeinsame Waffe. Zusammen 28 Euro.
- `1004` / `01.01.1990`: neue Meldung. Nach Einreichen des Entwurfs von 1003 ist `VEREIN-1` ab 10:20 Uhr wieder verfügbar.

Für eine gemeinsam genutzte Waffe dieselbe Kennung pro Verein verwenden. Die Auswahl zeigt Kennungen aus eingereichten Vereinsmeldungen und eigenen Entwürfen. Neue Kennungen lassen sich direkt eingeben. Entwürfe reservieren weder Stand noch Waffe. Die Sperre gilt für die Dauer des Starts plus die einstellbare Übergabezeit (Vorgabe 0 Minuten). Die Zuordnung setzt voraus, dass alle Beteiligten dieselbe Kennung angeben.

Interne Projektvorschau für die Organisation von Schießsportwettkämpfen des Kyffhäuserbunds. Die selbst gehostete React-Web-App verwendet Gütersloh/Bundesmeisterschaft 2026 als Beispiel. Zeiten, Preise, Teilnehmer und Platzbelegung sind **Demodaten**.

## Mit Docker testen

Voraussetzung: Docker mit Compose. Vor dem ersten Start `KYFF_PG_PASSWORD` in `.env` auf ein eigenes langes, zufälliges Passwort setzen.

Unter Windows nach der Einrichtung auf **Portal starten.cmd** doppelklicken. Das Skript startet bei Bedarf Docker Desktop, wartet auf den Webserver und öffnet das Portal im Browser. Beim ersten Start von Docker Desktop gegebenenfalls das Einrichtungsfenster abschließen. Alternativ im Projektordner:

```sh
docker compose up --build -d
```

Danach [localhost:8080](http://localhost:8080) öffnen. Bei einem belegten Port `WEB_PORT` in der Umgebung oder in einer lokalen `.env` ändern. `docker compose down` stoppt die Vorschau. Der Datenbestand liegt im Volume `postgres-data`, Sicherungen in `portal-backups`. Das frühere Volume `portal-data` bleibt als mögliche Importquelle erhalten. Compose bindet die App nur lokal.

## Ohne Docker entwickeln

Mit Node.js 24:

```sh
npm ci
npm run dev
npm run build
npm start
```

Vite zeigt die Adresse der Entwicklungsvorschau an. `npm start` liefert den Build aus `dist/` und die API unter [localhost:4173](http://localhost:4173/) aus. Die SQLite-Datei liegt lokal unter `.data/portal.sqlite`; `KYFF_DATABASE` überschreibt den Pfad.

## Prüfen und im internen Git bereitstellen

| Befehl | Prüft |
|---|---|
| `npm test` | API und Wettkampfabläufe auf SQLite |
| `npm run build` | Vite-Produktionsbuild einschließlich Handbuch |
| `npm run test:compose` | PostgreSQL-Demo und Rücksicherung |
| `npm run test:server` | Isoliertes HTTPS-/SMTPS-Profil mit Testpostfach, Rücksicherung und Lastprobe |

Die beiden Docker-Prüfungen benötigen Docker Compose ab 2.24.4 und Node.js 24. Für die Weitergabe ein **privates, leeres Repository** beim internen Git-Anbieter anlegen. Falls noch kein Remote eingetragen ist:

```sh
git remote add origin "<URL-des-internen-Repositorys>"
git push -u origin main
```

In Git gehören Quellcode, Dokumentation und `.env.example`. Zugangsdaten bleiben in der ignorierten `.env` bzw. `.env.server`; produktive Mitgliederlisten, Datenbanken und Sicherungen werden separat abgelegt.

## Demo durchspielen

| Testkonto | Geburtsdatum | Rolle |
|---|---|---|
| `1001` | 01.01.1980 | Mitglied der Muster-Kameradschaft |
| `1002` | 01.01.1970 | Mitglied des Beispiel-Schützenvereins |
| `9001` / `9004` | 01.01.1980 | Vereinsschießwart der jeweiligen Kameradschaft bzw. des Vereins |
| `9002` | 01.01.1980 | Landesschießwart |
| `9003` | 01.01.1980 | Verwaltung und CSV-Import |

1. Mit `1001` anmelden und Luftgewehr auswählen. Um 09:00 Uhr erscheinen zehn Standkacheln. Bei Luftgewehr gilt für dieses Mitglied „Damen Alters“.
2. Einen freien Stand auswählen und die Meldung einreichen. Im zweiten Browserkonto (`1002`) Luftpistole um 09:00 Uhr auswählen. Im gemeinsamen Bereich „Luftdruck 10 m“ ist dieselbe Standnummer jetzt auch dort belegt.
3. Die Meldungen mit dem jeweiligen Vereinszugang prüfen und bestätigen. Mit `9002` den gemeinsamen Startplan freigeben.
4. Im eigenen Startplan die Startkarten mit Verein, Klasse und Standnummer oder die Musterrechnung öffnen und als PDF speichern.

Unter **Wettkampf einrichten → Stände** jeden Bereich einmal mit Standzahl anlegen und die Disziplinen zuordnen. Unter **Startzeiten** die Dauer und Durchgänge angeben, danach die Startgelder und Fristen prüfen. Änderungen in der Übersicht speichern. Zum Zusammenlegen beide Disziplinen demselben Bereich zuordnen und den leeren Bereich entfernen.

**Standpläne 2026** zeigt die neun Zeitraster der LM und BM in Gütersloh sowie der BM in Siegen mit den Kameradschaften aus den PDFs. Nur die Startzeiten können in eine Disziplin kopiert werden. Umbauhinweise sind keine buchbaren Startzeiten und erzeugen keine automatische Sperre. Für Siegen zwei Bereiche anlegen: 100 m mit erster Nummer 1 und Anzahl 3, 50 m mit erster Nummer 4 und Anzahl 1. Den 40-Minuten-Takt bei der Eingabe der Dauer beachten.

Disziplinen und Klassen lassen sich aus den Vorlagen der Kyffhäuser-BM 2026 übernehmen. Das Klassenalter ergibt sich aus Wettkampfjahr minus Geburtsjahr; bestimmte Klassen können zusätzlich ein am Wettkampftag bereits erreichtes Alter verlangen. Parallele weibliche und männliche Klassen mit gleichem Altersbereich sind möglich. Eine offene Klasse gilt ohne Geschlechtstrennung. Ohne passende Klasse ist die Meldung für diese Disziplin gesperrt.

Mitglieder werden über die UTF-8-CSV-Vorlage ergänzt. Die Spalte `Geschlecht` unterstützt `w`, `m`, `d` und leere Werte; ohne eine passende Wertungsgruppe findet keine automatische Zuordnung zu einer getrennten Klasse statt. Ungültige Zeilen oder doppelte Mitgliedsnummern führen dazu, dass die ganze Datei abgelehnt wird. Entwürfe blockieren keinen Stand; beim Einreichen wird er serverseitig auf Verfügbarkeit geprüft und vorläufig reserviert.

Frühere lokale Browser-Demostände bleiben im Browserspeicher; die gemeinsame Datenbank startet mit den Server-Beispieldaten. Der Testlogin mit festen Demokonten ist nicht für Echtdaten oder eine öffentliche Freigabe gedacht.

Fachliche Entscheidungen, Vorbilder und der weitere Ausbau stehen in [docs/PROJEKT.md](docs/PROJEKT.md).
