# Datenschutz und Aufbewahrung – Arbeitsblatt für den Betreiber

Vor der Freigabe mit Geschäftsstelle und Datenschutzverantwortlichen ausfüllen. Die verbindliche Information für Mitglieder unter `KYFF_PRIVACY_URL` veröffentlichen. Das Portal verlinkt sie vor und nach der Anmeldung.

- Verantwortlicher und Kontakt: ____________________
- Kontakt für Auskunft, Berichtigung und Löschung: ____________________
- Zwecke und Rechtsgrundlagen, Empfänger, Hosting- und Mailanbieter: ____________________
- Regelung für Minderjährige, Ergebnisveröffentlichung und persönliche Archive: ____________________

## Daten und Zugriff

| Bestand | Zugriff und Zweck | Fristbeginn / Frist / Zuständigkeit |
|---|---|---|
| Mitgliedsnummer, Geburtsdatum, E-Mail, Anschrift, Aufgaben | Anmeldung, Verwaltung, persönliche Dokumente | offen |
| Meldungen, Mannschaften, Klassenzuweisungen und Nachweise | Teilnehmer, eigener Verein und zuständige Funktionsträger je Aufgabe | offen |
| Startkarten, Stempel, Scheibennummern, Einzelschüsse | Wettkampfabwicklung, Nachprüfung und Korrekturen | offen |
| Freigegebene Ranglisten mit Namen und Verein | Für angemeldete Benutzer vereinsübergreifend sichtbar und als endgültige Liste abrufbar | offen |
| Rechnungen, Storno, Zahlungseingänge und Buchungskennungen | Persönliche Rechnung, Verwaltung und Kasse; Vereinsübersichten nach Berechtigung | offen |
| Änderungsprotokoll, Serverprotokolle, E-Mails | Nachvollziehbarkeit und Betriebsstörungen | offen |
| Sicherungen, Papierunterlagen, lokale Downloads | Wiederherstellung bzw. Arbeitsunterlagen | offen |

Keine Diagnosen oder Ausweiskopien in Freitextfeldern hinterlegen. Bei Sonderklassen nur die für die Entscheidung erforderlichen Angaben dokumentieren. Zugriff auf Papierkarten, Ausdrucke, Postfächer und externe Sicherungen auf die jeweiligen Verantwortlichen beschränken.

## Technisch umgesetzt und organisatorisch zu regeln

- Sitzungen und Einmalcodes liegen im Arbeitsspeicher. Codes gelten fünf Minuten, Sitzungen acht Stunden. Kontozugangsänderungen verwerfen laufende Sitzungen und offene Codes. Für die Anmeldung wird ein technisch notwendiges Sitzungscookie verwendet.
- Für aktivierte Konten speichert das Portal die bestätigte E-Mail-Adresse und einen gesalzenen Passwort-Hash. Offene Aktivierungsfreigaben sind sieben Tage verwendbar. Nachrichten im E-Mail-Ausgang werden nach erfolgreicher SMTP-Übergabe entfernt; fehlgeschlagene Nachrichten bleiben zur Bearbeitung sichtbar.
- Beim Ausscheiden Aufgaben entziehen und Konto sperren. Konten ohne Starts können in der Verwaltung gelöscht werden. **Archivieren löscht keine Daten.** Bei gespeicherten Starts sind Löschung, Einschränkung oder Anonymisierung mit den Verantwortlichen zu entscheiden und gesondert umzusetzen.
- PostgreSQL speichert das Änderungsprotokoll fortlaufend. Die letzten 50 sichtbaren Aktionen sind keine Löschfrist. SQLite begrenzt das Protokoll auf 2.000 Einträge. Es gibt keine automatische fachliche Löschung von Mitgliedern, Ergebnissen oder Rechnungen.
- Automatische lokale PostgreSQL-Dumps werden nach `find -mtime +14` bereinigt. Manuelle Sicherungen und externe Kopien haben eigene Fristen. Die zuständige Person prüft diese Fristen am Speicherziel. Nach Rücksicherung zwischenzeitliche Sperren und Löschentscheidungen vor der Freigabe erneut anwenden.
- Bei einer Anfrage Identität prüfen, betroffene Bestände einschließlich Ausdrucke und Exporte erfassen, Entscheidung und Umsetzung dokumentieren. Regelmäßig Aufgaben, Empfängerkreise und erreichte Fristen prüfen.
