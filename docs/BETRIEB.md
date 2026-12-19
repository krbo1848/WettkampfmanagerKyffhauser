# Betrieb des Wettkampfportals

## Test und Mailbetrieb

Die Demo enthält bekannte Testkonten. Für den getrennten Mailbetrieb eine **neue Datenbank** und HTTPS vor dem Node-Server verwenden. Die Anwendung verweigert den Wechsel zwischen Demo- und Mailbetrieb mit derselben Datenbank. Die Demo-Zugänge und der Demo-Reset sind im Mailbetrieb deaktiviert. Der initiale Wettkampf ist eine zu bearbeitende Vorlage ohne Teilnehmende. Bei Compose einen eigenen Projektnamen für die separaten Volumes verwenden, z. B. `docker compose -p kyff-mail up --build -d`.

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

Der Mailzugang prüft Nummer, Geburtsdatum und einen einmaligen sechsstelligen Code. Der Code gilt fünf Minuten, maximal fünf Fehlversuche. Die Sitzung läuft nach acht Stunden ab und wird bei Neustart oder Änderung des Kontozugangs ungültig. Sitzungen und Codes liegen im Speicher einer einzigen Node-Instanz. Der Mailversand erfolgt über Nodemailer ohne dauerhafte Warteschlange. Meldung, Bestätigung, Rückgabe, Startplanfreigabe, Verschiebung und Veröffentlichungswechsel lösen Benachrichtigungen aus. Dokumente werden im Portal abgerufen.

Mitglieder über die CSV-Vorlage inklusive Spalte `E-Mail` importieren. Unter **Mitglieder verwalten** die Aufgaben in der Spalte Portalzugang aufklappen und einzeln anhaken. Nach einer Änderung muss sich die Person erneut anmelden. Bei mehreren Aufgaben erscheint die Auswahl „Meine Aufgabe“. Je Sitzung ist eine Aufgabe aktiv. Das Basiskonto aus der Umgebung bleibt separat. Ein Vereinsschießwart sieht seine eigene Kameradschaft. Mitglieder mit gespeicherten Starts können nicht direkt gelöscht werden.

## PostgreSQL und Übernahme

1. Alte Anwendung stoppen und den SQLite-Bestand sichern. In Compose denselben Projektnamen für das vorhandene `portal-data` verwenden. Bei einer externen Datei eine konsistente Sicherung als `/app/.data/portal.sqlite` im Volume bereitstellen, **bevor** die Anwendung erstmals mit leerer PostgreSQL-Datenbank startet.
2. `KYFF_PG_PASSWORD` in `.env` setzen und `docker compose up --build -d` ausführen. Die Datenbank hat keinen veröffentlichten Port.
3. Nur bei leerer Metadatentabelle wird die SQLite-Datei lesend geöffnet, die Integrität geprüft, Startnummern und Rollen ergänzt und der Inhalt inklusive PDF-Dateien in einer Transaktion übernommen. Der Rückvergleich muss vor dem Commit erfolgreich sein. Ohne Datei entsteht der Startbestand des jeweiligen Betriebsmodus. Bei Folgestarts zählt nur PostgreSQL.
4. `docker compose logs web db backup` prüfen, Kalender, Starts, Kontrollwerte und PDF-Dateien stichprobenartig vergleichen. Die SQLite-Quelle enthält nach dem Wechsel keine neuen Eingaben mehr.

Für automatisierte Tests mit einer separaten PostgreSQL-Testdatenbank die `PG*`-Variablen und `KYFF_TEST_PG=1` setzen und `npm test` ausführen. Das Testkonto braucht das Recht, temporäre Testschemata anzulegen und wieder zu löschen.

## Sicherungen und Wiederherstellung

Vor dem ersten Start mit Phase 3 eine Sicherung anlegen. PostgreSQL ersetzt `score_series.score` (Ringe) transaktional durch `score_series.tenths` (ganzzahlige Zehntel). SQLite schreibt Serien beim nächsten Speichern als ganzzahlige Zehntel. Ältere Programmversionen benötigen bei einem Rückwechsel die zugehörige alte Sicherung. Manuelle Nachweise ohne gespeichertes Wertungsverfahren bitte im Wettkampfbüro erneut bestätigen.

Auf einem Rechner mit Docker und Compose ab 2.20.2 im Projektordner `npm run test:compose` ausführen. Der Test startet eine eigene Demo mit zufälligem Projektnamen und Port. Er wartet auf die erste automatische Sicherung, stellt sie in einer zweiten Datenbank wieder her und vergleicht die Anzahl der Meisterschaften, Termine, Mitglieder, Startnummern und Serien. Danach entfernt er die Container und Volumes des Testprojekts.

**PostgreSQL:** Der Compose-Dienst `backup` erzeugt täglich einen `pg_dump` im Custom-Format und prüft das Inhaltsverzeichnis. Dateien älter als 14 Tage werden bereinigt. Für einen Rücksicherungstest mit PostgreSQL 17 eine leere Datenbank anlegen und `pg_restore --exit-on-error --no-owner -d ZIELDATENBANK DATEI.dump` ausführen. Inhalt vor Umschaltung prüfen. Das Sicherungsvolume liegt auf demselben Host, daher auch extern sichern.

**SQLite:** Bei gesetztem `KYFF_BACKUP_DIR` wird beim Start und alle 24 Stunden eine konsistente SQLite-Online-Sicherung erstellt. Die letzten 14 Sicherungsdateien bleiben erhalten.

Zur Wiederherstellung alle schreibenden Prozesse stoppen. Die aktuelle Datenbank inklusive `-wal` und `-shm` separat aufbewahren. Eine Sicherung auf einen **neuen Pfad** kopieren, mit SQLite `PRAGMA integrity_check;` prüfen, unter demselben Authentifizierungsmodus mit `KYFF_DATABASE` auf diesen Pfad starten und Stichproben bei Starts und Rechnungen durchführen. Kein altes WAL zu einer Sicherung kopieren.

## Abnahme vor dem Regelbetrieb

Der lokale Build ist ein Testsystem. Noch vor Ort zu testen sind HTTPS, der tatsächliche SMTP-Versand und das Rollenmodell mit den zuständigen Vereinen. Der aktuelle Beleg ist als Muster gekennzeichnet. Aussteller, Zahlungsweg, Steuertext, verbindlicher Nummernkreis, Umgang mit Gutschriften und Aufbewahrung müssen mit der Geschäftsstelle abgeglichen werden. SQLite behält 2.000 Protokolleinträge, PostgreSQL führt das Protokoll fortlaufend. In der Oberfläche sind die letzten 50 sichtbar. Löschfristen sind noch festzulegen.
