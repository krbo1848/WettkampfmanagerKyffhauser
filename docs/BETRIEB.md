# Betrieb des Wettkampfportals

## Test und Mailbetrieb

Die Demo enthält bekannte Testkonten. Für den getrennten Mailbetrieb eine **neue Datenbank** und HTTPS vor dem Node-Server verwenden. Die Anwendung verweigert den Wechsel zwischen Demo- und Mailbetrieb mit derselben Datenbank. Die Demo-Zugänge und der Demo-Reset sind im Mailbetrieb deaktiviert. Der initiale Wettkampf ist eine zu bearbeitende Vorlage ohne Teilnehmende. Bei Compose einen eigenen Projektnamen für die separaten Volumes verwenden, z. B. `docker compose -p kyff-mail up --build -d`.

Die Umgebungsvariablen kommen bei Compose aus der lokalen `.env`; bei direktem Node-Aufruf in der Prozessumgebung setzen. Keine echten Zugangsdaten ins Repository aufnehmen.

| Variable | Inhalt |
|---|---|
| `KYFF_AUTH` | `demo` oder `mail` |
| `KYFF_ADMIN_NUMBER`, `KYFF_ADMIN_BIRTHDATE`, `KYFF_ADMIN_EMAIL` | Erstes Verwaltungskonto: Nummer, Datum `JJJJ-MM-TT`, E-Mail |
| `KYFF_FROM`, `KYFF_SMTP_URL` | Absender und URL `smtps://benutzer:passwort@host:465` mit URL-kodierten Zugangsdaten |
| `KYFF_DATABASE` | Lokale SQLite-Datei, Standard `.data/portal.sqlite` |
| `KYFF_BACKUP_DIR` | Verzeichnis für Sicherungen. Compose nutzt `/app/.backups`. |

Der Mailzugang prüft Nummer, Geburtsdatum und einen einmaligen sechsstelligen Code. Der Code gilt fünf Minuten, maximal fünf Fehlversuche. Die Sitzung läuft nach acht Stunden ab und wird bei Neustart oder Änderung des Kontozugangs ungültig. Sitzungen und Codes liegen im Speicher einer einzigen Node-Instanz. Der Mailversand erfolgt über Nodemailer ohne dauerhafte Warteschlange. Meldung, Bestätigung, Rückgabe, Startplanfreigabe, Verschiebung und Veröffentlichungswechsel lösen Benachrichtigungen aus. Dokumente werden im Portal abgerufen.

Mitglieder über die CSV-Vorlage inklusive Spalte `E-Mail` importieren. Unter **Konfiguration → Mitglieder** können Zugänge gesperrt oder einer Rolle zugeordnet werden. Je Konto gilt eine Rolle. Das Basiskonto aus der Umgebung bleibt separat. Ein Vereinsschießwart sieht die Kameradschaft, deren Bezeichnung in seinem Stammsatz steht. Mitglieder mit gespeicherten Starts können nicht direkt gelöscht werden.

## Sicherungen und Wiederherstellung

Bei gesetztem `KYFF_BACKUP_DIR` wird beim Start und alle 24 Stunden eine konsistente SQLite-Online-Sicherung erstellt. Die letzten 14 Sicherungsdateien bleiben erhalten. Sie umfassen alle Termine, Stammdaten, Meldungen, Ergebnisse, Rechnungsdaten, Änderungsprotokoll und hochgeladene PDFs. Das zweite Compose-Volume liegt auf demselben Host. Für den Ausfall des Hosts separat extern sichern.

Zur Wiederherstellung alle schreibenden Prozesse stoppen. Die aktuelle Datenbank inklusive `-wal` und `-shm` separat aufbewahren. Eine Sicherung auf einen **neuen Pfad** kopieren, mit SQLite `PRAGMA integrity_check;` prüfen, unter demselben Authentifizierungsmodus mit `KYFF_DATABASE` auf diesen Pfad starten und Stichproben bei Starts und Rechnungen durchführen. Kein altes WAL zu einer Sicherung kopieren.

## Abnahme vor dem Regelbetrieb

Der lokale Build ist ein Testsystem. Noch vor Ort zu testen sind Docker, HTTPS, der tatsächliche SMTP-Versand und das Rollenmodell mit den zuständigen Vereinen. Der aktuelle Beleg ist als Muster gekennzeichnet. Aussteller, Zahlungsweg, Steuertext, verbindlicher Nummernkreis, Umgang mit Gutschriften und Aufbewahrung müssen mit der Geschäftsstelle abgeglichen werden. Das Aktionsprotokoll ist auf 2.000 Einträge begrenzt, in der Oberfläche sind die letzten 50 sichtbar. Löschfristen für gespeicherte Wettkämpfe und Belege sind noch festzulegen.
