# Betrieb des Wettkampfportals

## Server mit Caddy und Mailzugang

Voraussetzungen: Docker Compose ab 2.24.4, eigene Domain mit passenden DNS-Einträgen, erreichbare Ports 80 und 443, SMTP-Postfach mit implizitem TLS, veröffentlichte [Datenschutzinformation](DATENSCHUTZ.md) und ein getrenntes Sicherungsziel. Der Betrieb ist für **eine** Node-Instanz hinter **einem** unmittelbar vorgeschalteten Caddy vorgesehen. Caddy setzt die Client-IP für die Anmeldebegrenzung. Kein weiterer Proxy ohne Anpassung der Vertrauenskette.

1. Auf dem Server `.env.example` als `.env.server` kopieren. Nur dem Betreiber Leserechte geben. Alle Felder befüllen. `KYFF_DOMAIN` ist der Hostname ohne Protokoll und Pfad. `KYFF_PRIVACY_URL` muss ein vollständiger HTTPS-Link sein. Die Kontodaten und SMTP-URL sind unten beschrieben. Ein eigenes zufälliges PostgreSQL-Passwort wählen.
2. Unter `KYFF_EXTERNAL_BACKUP` den absoluten, bereits eingehängten Pfad zu einem geschützten externen Speicher angeben. Auf dem **eingehängten Ziel** eine leere Datei `.kyff-backup` anlegen. Den Ordner auf Schreibzugriff und freien Platz prüfen. Eine Datei auf demselben Server schützt nicht vor dessen Ausfall.
3. Mit separatem Projektnamen starten. Die Serverergänzung erzwingt Mailbetrieb und entfernt die veröffentlichte Portbindung des Webdienstes. Nur Caddy ist von außen erreichbar. Caddy bezieht und erneuert das Zertifikat selbst. Zertifikatsdaten liegen im Volume `caddy-data`. Die Demo darf nicht unter der Produktivdomain bereitgestellt werden.

```sh
docker compose --env-file .env.server -p kyff-server -f compose.yaml -f compose.server.yaml config --quiet
docker compose --env-file .env.server -p kyff-server -f compose.yaml -f compose.server.yaml up --build --wait --wait-timeout 240
docker compose --env-file .env.server -p kyff-server -f compose.yaml -f compose.server.yaml ps
```

4. Von einem anderen Netz `https://DEINE-DOMAIN` aufrufen. Zertifikat und HTTP-Weiterleitung prüfen. Anmeldung mit dem Verwaltungskonto und Code aus dem echten Postfach durchführen. Abmelden, Testmitglied importieren, Mitgliedszugang und Benachrichtigung prüfen. Für die Abnahme [Generalprobe](GENERALPROBE.md) verwenden.
5. Den Status von `db`, `web` und `backup` sowie die HTTPS-Erreichbarkeit extern überwachen. Alarm bei `unhealthy`, Neustartschleife oder letzter externer Datei älter als 25 Stunden einrichten. Die Compose-Gesundheitsprüfung verschickt selbst keinen Alarm. Im Störungsfall mit denselben Compose-Optionen `logs --tail 100 backup web proxy` aufrufen.

**Zweitkopie:** Nach dem lokalen Dump kopiert der Server die Datei zunächst als `.part`, vergleicht den Inhalt byteweise und benennt sie dann um. Bei Fehlern versucht er die Kopie nach jeweils fünf Minuten erneut. Die lokale tägliche Sicherung läuft weiter. Bei nicht erreichbarem Ziel den Mount und die Markierungsdatei prüfen. Nach einem neuen Mount gegebenenfalls den Dienst `backup` neu erstellen. Auf dem externen Speicher eine eigene Aufbewahrung und Versionierung einrichten; dort löscht das Portal nichts. Dumps enthalten personenbezogene Daten und sind nicht selbst verschlüsselt.

**Am Wettkampftag:** Der Tagesrhythmus kann bis zu einem Tag Eingaben kosten. Vor Beginn, zwischen Durchgängen und nach Abschluss mit den obigen Compose-Optionen `restart backup` ausführen und jeweils die neue fertige Datei an beiden Zielen prüfen. Papierkarten bis zur abgestimmten Freigabe aufbewahren. Vor einem Update den aktuellen Stand sichern, Version und Dateinamen notieren. Bei einer Rücksicherung vor dem Umschalten Schreibzugriffe sperren und den zugehörigen Programmstand verwenden. Niemals zwei beschreibbare Instanzen derselben Meisterschaft betreiben.

## Test und Mailbetrieb

Die Demo enthält bekannte Testkonten. Für den getrennten Mailbetrieb eine **neue Datenbank** und HTTPS vor dem Node-Server verwenden. Die Anwendung verweigert den Wechsel zwischen Demo- und Mailbetrieb mit derselben Datenbank. Die Demo-Zugänge und der Demo-Reset sind im Mailbetrieb deaktiviert. Der initiale Wettkampf ist eine zu bearbeitende Vorlage ohne Teilnehmende. Für den Server immer beide oben genannten Compose-Dateien und einen eigenen Projektnamen verwenden.

Die Umgebungsvariablen kommen bei Compose aus der lokalen `.env`; bei direktem Node-Aufruf in der Prozessumgebung setzen. Keine echten Zugangsdaten ins Repository aufnehmen.

| Variable | Inhalt |
|---|---|
| `KYFF_AUTH` | `demo` oder `mail` |
| `KYFF_ADMIN_NUMBER`, `KYFF_ADMIN_BIRTHDATE`, `KYFF_ADMIN_EMAIL` | Erstes Verwaltungskonto: Nummer, Datum `JJJJ-MM-TT`, E-Mail |
| `KYFF_FROM`, `KYFF_SMTP_URL` | Absender und URL `smtps://benutzer:passwort@host:465` mit URL-kodierten Zugangsdaten |
| `KYFF_STORAGE` | `postgres` in Compose, ohne Angabe SQLite für lokale Entwicklung |
| `KYFF_PG_PASSWORD` | Datenbankpasswort für Compose, vor Initialisierung in `.env` setzen |
| `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`, `PGDATABASE` | Bei direktem Node-Aufruf mit PostgreSQL |
| `KYFF_DATABASE` | SQLite-Pfad, bei PostgreSQL einmalige Importquelle, in Compose `/app/.data/portal.sqlite` |
| `KYFF_BACKUP_DIR` | Verzeichnis für SQLite-Sicherungen bei lokalem Betrieb |

## Konten und Mail

Mitglieder wählen einmalig **Konto aktivieren** und bestätigen ihre persönliche E-Mail-Adresse. Eine passende Adresse aus vertrauenswürdigen Stammdaten erlaubt die direkte Aktivierung. Fehlt sie oder weicht sie ab, prüft die Kameradschaft unter **Vereinsprüfung → Kontoaktivierungen** die Zuordnung über einen bekannten Kontakt und gibt sie frei. Die Verwaltung kann dieselbe Prüfung unter **Mitglieder und Organisation → Kontoaktivierungen und E-Mail-Ausgang** erledigen. Danach startet das Mitglied die Aktivierung erneut. Jede bestätigte Konto-Adresse ist eindeutig. Der CSV-Import ändert keine bestätigten Konto-Adressen.

Die Anmeldung erfolgt mit E-Mail-Adresse und Passwort. Organisationskonten brauchen eine vertrauenswürdige Adresse in den Stammdaten und bei jeder Neuanmeldung zusätzlich einen E-Mail-Code. Das Basiskonto aus der Umgebung verwendet weiterhin **Verwaltungszugang** mit Nummer, Geburtsdatum und Einmalcode. Die Codes gelten fünf Minuten, sind an den anfordernden Browser gebunden und erlauben höchstens fünf Fehlversuche. Code-Anforderungen und Anmeldeversuche sind pro IP begrenzt. Passwörter werden als gesalzener scrypt-Hash gespeichert. Sitzungen und Codes liegen im Speicher; Sitzungen laufen nach acht Stunden ab und werden durch Passwortwechsel oder Änderungen am Zugang ungültig.

Mitglieder können auch ohne Spalte `E-Mail` importiert werden. Unter **Mitglieder verwalten** werden Aufgaben in der Spalte Portalzugang zugewiesen. Bei mehreren Aufgaben erscheint die Auswahl **Meine Aufgabe**. Ein Vereinsschießwart sieht seine eigene Kameradschaft. Mitglieder mit gespeicherten Starts können nicht direkt gelöscht werden.

Meldung, Bestätigung, Rückgabe, Startplanfreigabe, Verschiebung und Veröffentlichungswechsel legen Nachrichten zusammen mit der fachlichen Änderung in einer dauerhaften Versandwarteschlange ab. Der Versand läuft im Hintergrund. Nach drei fehlgeschlagenen Versuchen kann die Verwaltung im **E-Mail-Ausgang** erneut anstoßen. Ein Versandfehler ändert keine Meldung. Die SMTP-Annahme bestätigt nur die Übergabe an den Mailserver. Dokumente werden im Portal abgerufen.

## PostgreSQL und Übernahme

1. Alte Anwendung stoppen und den SQLite-Bestand sichern. In Compose denselben Projektnamen für das vorhandene `portal-data` verwenden. Bei einer externen Datei eine konsistente Sicherung als `/app/.data/portal.sqlite` im Volume bereitstellen, **bevor** die Anwendung erstmals mit leerer PostgreSQL-Datenbank startet.
2. `KYFF_PG_PASSWORD` in `.env` setzen und `docker compose up --build -d` ausführen. Die Datenbank hat keinen veröffentlichten Port.
3. Nur bei leerer Metadatentabelle wird die SQLite-Datei lesend geöffnet, die Integrität geprüft, Startnummern und Rollen ergänzt und der Inhalt inklusive PDF-Dateien in einer Transaktion übernommen. Der Rückvergleich muss vor dem Commit erfolgreich sein. Ohne Datei entsteht der Startbestand des jeweiligen Betriebsmodus. Bei Folgestarts zählt nur PostgreSQL.
4. `docker compose logs web db backup` prüfen, Kalender, Starts, Kontrollwerte und PDF-Dateien stichprobenartig vergleichen. Die SQLite-Quelle enthält nach dem Wechsel keine neuen Eingaben mehr.

Für automatisierte Tests mit einer separaten PostgreSQL-Testdatenbank die `PG*`-Variablen und `KYFF_TEST_PG=1` setzen und `npm test` ausführen. Das Testkonto braucht das Recht, temporäre Testschemata anzulegen und wieder zu löschen.

## Sicherungen und Wiederherstellung

Vor dem ersten Start mit Phase 3 eine Sicherung anlegen. PostgreSQL ersetzt `score_series.score` (Ringe) transaktional durch `score_series.tenths` (ganzzahlige Zehntel). SQLite schreibt Serien beim nächsten Speichern als ganzzahlige Zehntel. Ältere Programmversionen benötigen bei einem Rückwechsel die zugehörige alte Sicherung. Manuelle Nachweise ohne gespeichertes Wertungsverfahren bitte im Wettkampfbüro erneut bestätigen.

Auf einem Rechner mit Docker und Compose ab 2.20.2 im Projektordner `npm run test:compose` ausführen. Der Test startet eine eigene Demo mit zufälligem Projektnamen und Port. Er wartet auf die erste automatische Sicherung, stellt sie in einer zweiten Datenbank wieder her und vergleicht die Anzahl der Meisterschaften, Termine, Mitglieder, Startnummern und Serien. Anschließend meldet er ein Testmitglied an, startet nur die Testdatenbank neu und prüft, ob die Sitzung weiter funktioniert. Danach entfernt er die Container und Volumes des Testprojekts.

**PostgreSQL:** Der Compose-Dienst `backup` erzeugt täglich einen `pg_dump` im Custom-Format und prüft das Inhaltsverzeichnis. Dateien älter als 14 Tage werden bereinigt. Für einen Rücksicherungstest mit PostgreSQL 17 eine leere Datenbank anlegen und `pg_restore --exit-on-error --no-owner -d ZIELDATENBANK DATEI.dump` ausführen. Inhalt vor Umschaltung prüfen. Das Sicherungsvolume liegt auf demselben Host, daher auch extern sichern.

**SQLite:** Bei gesetztem `KYFF_BACKUP_DIR` wird beim Start und alle 24 Stunden eine konsistente SQLite-Online-Sicherung erstellt. Die letzten 14 Sicherungsdateien bleiben erhalten.

Zur Wiederherstellung alle schreibenden Prozesse stoppen. Die aktuelle Datenbank inklusive `-wal` und `-shm` separat aufbewahren. Eine Sicherung auf einen **neuen Pfad** kopieren, mit SQLite `PRAGMA integrity_check;` prüfen, unter demselben Authentifizierungsmodus mit `KYFF_DATABASE` auf diesen Pfad starten und Stichproben bei Starts und Rechnungen durchführen. Kein altes WAL zu einer Sicherung kopieren.

## Abnahme vor dem Regelbetrieb

Der lokale Build ist ein Testsystem. Noch vor Ort zu testen sind HTTPS, der tatsächliche SMTP-Versand und das Rollenmodell mit den zuständigen Vereinen. Der aktuelle Beleg ist als Muster gekennzeichnet. Aussteller, Zahlungsweg, Steuertext, verbindlicher Nummernkreis, Umgang mit Gutschriften und Aufbewahrung müssen mit der Geschäftsstelle abgeglichen werden. SQLite behält 2.000 Protokolleinträge, PostgreSQL führt das Protokoll fortlaufend. In der Oberfläche sind die letzten 50 sichtbar. Löschfristen sind noch festzulegen.
