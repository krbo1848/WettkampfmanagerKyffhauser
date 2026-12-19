# Generalprobe – Saison 2026

## Technischer Test

Im Projektordner mit Docker Compose ab 2.24.4 und Node 24:

```sh
npm ci
npm test
npm run build
npm run test:compose
npm run test:server
```

`test:compose` prüft die Demo mit PostgreSQL und die Rücksicherung in eine zweite Datenbank. `test:server` verwendet ein eigenes Compose-Projekt mit zufälligem Namen, lokalen Ports, Caddy-Testzertifikat und einem lokalen Mailpit-Postfach. Es wird kein Testzertifikat auf dem Rechner installiert. Der Test prüft die verschlüsselte Zustellung und Einlösung eines Einmalcodes, die Abmeldung, die Sperre des Demo-Resets sowie die Wiederherstellung der Zweitkopie aus einem temporären Verzeichnis. Nach dem Lauf entfernt er die Testvolumes und das Testverzeichnis.

Die Lastprobe startet im selben Testprojekt eine eigene API mit einem separaten PostgreSQL-Schema und künstlichen Daten. Sie nutzt den Saisonkalender 2026 mit sechs Tagen, 20 Vereinen, 500 Mitgliedern, 250 Teilnehmern, 600 freigegebenen Starts und 60 Mannschaften über mehrere Tage. Fünf Sitzungen der Auswertung speichern gleichzeitig unterschiedliche Starts. 100 angemeldete Mitglieder rufen währenddessen und anschließend je einmal ihren Stand ab. Der Test prüft unter anderem die Sitzungstrennung, die Starts nach dem Speichern, die Sperre derselben Karte, eine zu hohe Ringzahl und einen verfrühten Abschluss.

**Lokaler Messlauf:** 200 Abrufe, Median 986 ms, 95. Perzentil 1.756 ms, Maximum 1.801 ms. Die erste Runde einschließlich fünf Erfassungen dauerte 2.538 ms. Das sind API-Zeiten im Docker-Testsystem. Internetverbindung, Drucker, Browserdarstellung, externe Mailzustellung und längerer Dauerbetrieb sind gesondert zu prüfen.

## Vor-Ort-Protokoll

Ort: __________ Datum: __________ Version: __________ Leitung: __________

Separate Testveranstaltung mit erfundenen Daten einrichten. Eine Person beobachtet und notiert, wo Hilfe nötig ist. Teilnehmer sollen die erste Aufgabe ohne Einweisung erledigen. Für die Standprobe Papierkarten, Stempel, Scheiben, Drucker und Scanner bereitlegen. Keine Testzahlungen anweisen.

| Aufgabe | Erwartung | OK / Beobachtung |
|---|---|---|
| Erstnutzer meldet sich an und findet seinen Wettkampf | Code angekommen, richtige Meisterschaft gewählt | |
| Zwei Personen buchen denselben Stand | Nur eine Buchung gelingt, die andere Person kann neu wählen | |
| Zwei Personen nutzen dieselbe Waffe | Startzeiten und Übergabe passen | |
| Eine Person wählt mehrere Disziplinen | Kosten und Zeiten vor dem Einreichen verständlich | |
| Verein bildet ein Team an zwei Tagen | Alle drei Personen gehören zur selben Wertung | |
| Startkarten auf A4 und A5 drucken | Schnitt, Schrift, Stempelfeld und QR-Code passen | |
| Kontrolle, Stand und Auswerter arbeiten auf Papier | Nummern und Summe bleiben eindeutig zugeordnet | |
| Fünf PCs, zweimal dieselbe Karte | Eine Bearbeitung je Karte, sonst freie Parallelbearbeitung | |
| Ganzring und Zehntel, falscher Ringwert | Richtige Nachkommastellen, unzulässiger Wert blockiert | |
| Internet an einem Test-PC trennen, dann wieder verbinden | Formular bleibt offen, Wert genau einmal gespeichert | |
| Nichtantritt, Rückfrage und Korrektur | Richtiger Status, Korrekturgrund im Protokoll | |
| Team zunächst unvollständig, dann vollständig | Platzierung erst nach drittem Ergebnis | |
| LM abschließen, BM-Anmeldung prüfen | Fehlende Ergebnisse verhindern Abschluss, Qualifikation erst nach Freigabe | |
| Kasse, Urkunde, Archiv und Abmeldung | Dokumente nur im vorgesehenen Umfang abrufbar | |
| Sicherung vom echten Zweitziel in Testdatenbank laden | Stichprobe stimmt mit Karten und Rechnungen überein | |

**Bei Standortausfall:** Uhrzeit und zuletzt bestätigte Startnummern notieren. Papierkarten mit noch ungeklärtem Speicherstatus separat sammeln. Auf Papier weiterarbeiten. Nach Rückkehr zuerst den tatsächlichen Stand je Karte prüfen, fehlende Einträge nachtragen, Summen vergleichen. Keinen unabhängigen zweiten Datenbestand beschreiben. Eine automatische lokale Umschaltung mit späterer Synchronisation ist eine eigene Ausbaustufe.

Offene Punkte, Verantwortliche und Termin für Wiederholung: ______________________

Freigabe durch Wettkampfleitung und Betreiber: ______________________
