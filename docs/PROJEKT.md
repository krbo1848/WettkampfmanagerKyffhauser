# Projekt: Kyffhäuser Wettkampfportal

## Phase 1 – Bedienung und Design

- Mitglieder: Geburtsdatum mit acht Ziffern eingeben, Wettkampf auswählen, in vier Schritten anmelden. Die Startseite hebt Rückfragen und Entwürfe hervor und zeigt Startzeit, Startgeld und nach Freigabe auch die Kontrollzeit. Startkarten und Rechnung lassen sich direkt öffnen. Die begonnene Auswahl bleibt beim Zurückgehen im selben Browser-Tab erhalten. Nach der Frage zur gemeinsamen Waffe erscheint automatisch ein freier Startvorschlag. Über „Andere Zeit oder anderen Stand wählen“ lässt sich dieser anpassen. „Weiter zur Übersicht“ speichert den Entwurf auf dem Server. Über „Start ändern“ kann man ihn korrigieren. Erst „Anmeldung abschicken“ reserviert den Stand.
- Vereinsschießwart: neue Anmeldungen, Mannschaften, Rückfragen und bestätigte Anmeldungen. Die Sammelbestätigung prüft den aktuellen Stand erneut.
- Landesschießwart: offene Vereinsprüfungen, bestätigte Starts und konkrete Mannschaftsprobleme. Die Freigabe prüft dieselben Mannschaftsregeln wie die Übersicht. Nach der Freigabe führen die Aufgaben zu den Startkarten und Ergebnissen.
- Verwaltung: im Kalender einen Termin als Vorlage auswählen und eine Kopie anlegen. Die Kopie ist bis zur Veröffentlichung nur für die Verwaltung sichtbar. In sieben Schritten Wettkampf, Disziplinen, Stände, Zeiten, Startgelder und Fristen prüfen und in der Übersicht veröffentlichen. Änderungen vor dem Speichern bleiben im geöffneten Tab erhalten. Vorhandene Anmeldungen sperren die Einrichtung.
- Praxistest: ohne Anleitung anmelden, eine Startzeit vorschlagen lassen, zur Startseite zurückgehen, die Auswahl fortsetzen und abschicken. Anschließend prüfen, ob der Teilnehmer den Status versteht und seine Anmeldung wiederfindet.

## Phase 2 – Datenbank und Meisterschaftsstruktur

Im Kalender ist die Vorlage für die Stände und Zeiten unabhängig von der Meisterschaft wählbar. Bei „Neue Meisterschaft“ werden Name und Art eingetragen, das Jahr ergibt sich aus dem Wettkampftag. Für weitere Orte unter „Gehört zu“ die bestehende Meisterschaft wählen. Neue Entwürfe bleiben bis zur Veröffentlichung für Mitglieder verborgen. Ältere PostgreSQL-Bestände erhalten beim Start die fehlenden Meisterschaftsdaten. Das Protokoll zeigt bei Verschiebungen, Kontrollen und Ergebniskorrekturen die Werte vor und nach der Änderung.

PostgreSQL speichert Stammdaten, Rollen, Meisterschaften, Orte, Wettkampftage, Disziplinen, Klassen, Durchgänge, Anmeldungen, Einzelstarts, Kontrollen, Ergebnisse, Serien, Rechnungen, Qualifikationen, PDF-Ausschreibungen und das Protokoll in getrennten Tabellen. Die Anwendung liest die Saison für die bisherigen Regeln zusammenhängend und schreibt nur geänderte Datensätze. Gleichzeitige Ergebniseingaben sperren den konkreten Start; Buchungen und Freigaben sind davon getrennt exklusiv abgesichert. Vor der Generalprobe die Leseleistung mit realistischen Datenmengen prüfen.

Startnummern werden serverseitig vergeben und bleiben bei einer Verschiebung gleich. Die Karten zeigen die Nummer im Browser und im PDF. Die Verwaltung kann mehrere Aufgaben je Mitglied freigeben. Die aktive Aufgabe bestimmt die sichtbaren Daten und erlaubten Aktionen. Die Datenübernahme, Versionsprüfungen und Rollenwechsel wurden lokal mit PostgreSQL 17 geprüft. Mannschaftszuordnungen, Scheibennummern und Zahlungsstatus bleiben vorerst Bestandteile der Start-, Kontroll- und Rechnungsdaten; eigenständige Fachmodelle folgen in den jeweiligen Ausbaustufen.

Am 19.12.2026 lief `npm run test:compose` unter Windows mit WSL 2 und Docker Desktop erfolgreich durch. Nach der Wiederherstellung der automatischen Sicherung in eine separate Testdatenbank stimmten die Anzahlen überein: 2 Meisterschaften, 6 Wettkampftage, 5 Mitglieder, 6 Startnummern und 9 Wertungsserien.

## Phase 3 – Sportordnung und Wertungsprogramme

Unter „Wettkampf einrichten → Disziplinen“ zeigt die Verwaltung Schusszahl, Serien und Ringwertung. Klick auf „Programm ändern“ öffnet die Einstellungen. Die Klasse kann Anzahl der Serien und Ringwertung überschreiben. Die Übersicht zeigt das wirksame Programm pro Klasse. „Frühere Regelstände“ zeigt ersetzte Programme und Klassen dieses Termins. Jeder Start erhält eine Kopie seines Programms; nach dem ersten Start ist die Konfiguration gesperrt.

Die 26 Vorlagen verwenden die BM-Ausschreibung 2026 §§ 7–9 und die KB-Sportordnung vom 28.02.2023. Lichtpunkt, GK-L, UHR und Schüler bei LG, LG-A und LP: 2 × 10; Englisch Match: 6 × 10; sonst 3 × 10. Papierziele und Wertungsblöcke sind getrennt. LG-A und KK-A sind entsprechend der Qualifikationstabelle auf Zehntel voreingestellt. Abweichende Ausschreibungen und Sonderübungen vor Veröffentlichung prüfen. Für ältere Vorlagen können Beh I und Beh II in Schritt 2 ergänzt werden. Die Freigabe mit Nachweis prüft Alter und Wertungsgruppe.

In der Auswertung bleiben unvollständige Serien als Zwischenstand gespeichert. Sie fehlen in der Rangliste und blockieren die endgültige Freigabe. Die neue Siegen-Demo verwendet für GK-L2 zwei Serien pro Person (555 Mannschaftsringe). Bereits erfasste längere Programme bleiben als „Altbestand“ separat sichtbar. Diese Ergebnisse werden nicht automatisch als Qualifikation übernommen.

## Phase 4 – Anmeldung und Mannschaften

Im Kalender wählen Mitglieder eine Meisterschaft. Zu jeder Disziplin erscheinen passende Tage, Orte und Gebühren. „Weiter zur Übersicht“ speichert einen Entwurf. Über „Start ändern“ lässt sich auch der Tag wechseln. Die Übersicht summiert alle offenen Entwürfe der Meisterschaft. Bereits eingereichte Meldungen werden über ihre Tageskarte angezeigt und können dort innerhalb der Frist zurückgezogen werden.

`PUT /selection` prüft die übergebenen Tage in einer gemeinsamen Transaktion, einschließlich Meldungs- und Konfigurationsversionen. Bei einem Konflikt bleibt der vorige Stand aller Tage erhalten. Eine Verschiebung im Entwurf übernimmt die Startnummer. Persönliche Zeiten, Standbelegung und Waffenübergabe werden auch gegen andere zeitgleiche Veranstaltungen geprüft. Nach dem Einreichen bleiben Vereinsbestätigung, Rückfragen, Fristen, Freigabe und Rechnungen pro Wettkampftag getrennt.

Die Vereinsübersicht zählt Personen, Starts und Dreiergruppen über die Meisterschaft. „Mannschaften“ zeigt auch andere Tage. Ein Vorschlag verteilt offene Wünsche auf freie M-Nummern. Die Zuordnung gilt innerhalb von Meisterschaft, Kameradschaft bzw. Kreisverband, Disziplin und Mannschaftsklasse bzw. Mischgruppe. Vor der Tagesfreigabe werden Belegung, Berechtigung und Besetzung nochmals geprüft. Bei tageübergreifenden Teams müssen alle drei Starts bestätigt sein. Nach der ersten Teilfreigabe ist die Aufstellung für Mitglied und Verein gesperrt.

Unter „Meine Aufgaben → Mannschaften ändern“ kann der Landesschießwart einen bestätigten oder freigegebenen Einzelstart gegen einen anderen in der Mannschaft tauschen. Beide Einzelstarts bleiben erhalten. Die Startnummern und die Begründung werden protokolliert. Vor dem ersten Schuss ist eine ausdrückliche Bestätigung nötig, weil die App den tatsächlichen Schuss am Stand nicht erkennt. Bereits eingegebene Serien sperren die Umbesetzung auch nach einer Korrektur auf leere Serien. Geänderte Karten erneut drucken.

- K-Nummern: KV-Mannschaften derselben Klasse (Senioren I oder II, jeweils auch Damen, Beh I oder II). Den Kreisverband und die Zugehörigkeit prüft der Landesschießwart anhand der Nachweise.
- A-Nummern: Auffüllung aus Alters- und Seniorenklassen in „Schützen“ (außer KK) oder aus Klasse II bis IV in Klasse I. Stammklasse, Anschlag und Vorrang sind manuell zu prüfen. Die ursprüngliche Einzelklasse bleibt erhalten.
- Weitere Auffüllungen, Sonder-Doppelstarts bei KK und der Nachweis des Dreistellungskampfs sind offen. Keine automatische Ausnahme von der Ein-Start-Regel.

## Phase 5 – Startkarten und Wettkampftag

Nach der Freigabe erhält jeder Einzelstart eine eigene A5-Karte mit maschinenlesbarer und ausgeschriebener Startnummer. Der QR-Code enthält nur die Ziffern einschließlich führender Nullen. Er ist kein Zugangsschlüssel. Die vollständige Nummer öffnet im Suchfeld den passenden Start des ausgewählten Tages. Namen und Teilnummern filtern die Liste.

- **Druck:** Das PDF enthält standardmäßig zwei Karten nebeneinander auf A4 quer, bei ungerader Anzahl bleibt die letzte rechte Hälfte frei. A5 hoch ist separat wählbar. Nachdruck übernimmt die aktuelle Zuordnung, Zeit, Stand und bereits dokumentierte Kontrollen bzw. Scheibennummern. Die Startnummer bleibt gleich. Mitglieder drucken eigene Karten, Vereine die ihrer Kameradschaft, Landesschießwart und Verwaltung alle freigegebenen Starts des Tages.
- **Papierablauf:** Anwesenheit und Kontrolle ankreuzen, Startkarte am Stand abgeben, Scheibennummern von/bis und weitere Nummern ergänzen, Standaufsicht unterschreibt. Karte und Scheiben gemeinsam ins Auswertungsbüro bringen. Die Karte enthält die zum gespeicherten Programm passende Anzahl Serienfelder sowie Gesamt und Prüfvermerk. Am Stand ist kein PC erforderlich.
- **Optionale digitale Begleitung:** Die Waffenkontrolle meldet Anwesenheit, geprüfte Waffe oder Nichtantritt je Start. Die Standaufsicht erfasst die Scheibennummern und kann die Übergabe bestätigen. Fehlt die digitale Kontrolle, muss sie dafür den Vermerk auf der Papierkarte prüfen. Das Auswertungsbüro übernimmt die Papierkontrolle bei der Ergebniseingabe. Eine Übergabe sperrt weitere Änderungen an den Stationen; Korrekturen erfolgen über die Auswertung. Gleichzeitige Eingaben prüfen die Revision des Starts. Übergabe, Kontrollen und Korrekturen stehen im Änderungsprotokoll.
- **Prüfstand:** QR-Codes aus gerenderten A4- und A5-PDFs dekodiert, Serienraster bis 20 Felder geprüft. Praxisprobe mit Drucker und Handscanner steht aus.

## Phase 6 – Zentrales Auswertungsbüro

1. Pro Auswerter mit eigener Berechtigung am PC anmelden, Wettkampftag prüfen und den Arbeitsplatz benennen. Die Bezeichnung wird im Browser gespeichert. Für den USB-2D-Scanner Tastaturmodus mit abschließendem Enter wählen. Ein Smartphone ist nicht erforderlich.
2. Karte scannen oder Startnummer eintippen. Die vollständige Nummer öffnet den Einzelstart auch ohne Enter. Bei manueller Eingabe mit Enter dürfen führende Nullen fehlen. Die Namenssuche zeigt eine Auswahlliste. Schütze, Disziplin, Klasse, Stand, Uhrzeit und gegebenenfalls Mannschaft mit der Karte vergleichen.
3. Papierkontrolle gegebenenfalls mit Enter bestätigen und Scheiben eintragen. Digitale Angaben werden übernommen. Nummern wie `101–105, 109` werden auf Überschneidungen mit anderen Starts im selben Standbereich des Tages geprüft. Bei Abweichungen beide Karten prüfen oder den Start mit Rückfrage zurückstellen. Ob die Nummernkreise vor Ort so geführt werden, ist noch abzustimmen.
4. Serien oder Einzelschüsse der Reihe nach eintragen. Enter geht weiter, nach dem letzten Ring zum Speichern, ein weiteres Enter bestätigt. Die Zehntelwertung akzeptiert Komma und Punkt. Einzelschüsse ergeben automatisch die Serien; auch angefangene Serien bleiben mit den einzelnen Schüssen erhalten. Nach erfolgreicher Übertragung ist das Scan-Feld wieder aktiv.
5. „Zur Prüfung zurückstellen“ mit einer Notiz speichern. Unter „Rückfragen“ die Karte wieder öffnen und nach Klärung bei „Wertung“ wieder „Ringe erfassen“ wählen. Fehlende Ergebnisse und Rückfragen sind auch beim Landesschießwart im Wettkampfbüro sichtbar. Unvollständige und zurückgestellte Starts zählen nicht für Ranglisten oder Qualifikation und blockieren die endgültige Freigabe. Nichtantritt ohne Ringe sowie begründeter Abbruch oder Disqualifikation schließen den Start ohne Platzierung ab.
6. Für Korrekturen die Karte erneut aufrufen. Änderungen abgeschlossener Ergebnisse, schon erfasster Ringwerte und übergebener Scheibennummern erfordern einen Grund. Die Verwaltung sieht Zeit, Konto, Startnummer, Begründung und vorherige/neue Werte im Änderungsprotokoll. Die endgültige Freigabe sperrt weitere Eingaben.

**Parallelbetrieb:** `/reserve` bindet eine Karte an Sitzung und Bearbeitungsvorgang. Sichtbar sind Name und Arbeitsplatz. Nach Tastatur- oder Zeigereingaben erneuert der Browser die Reservierung in 15-Sekunden-Intervallen. Sie verfällt drei Minuten nach der letzten Erneuerung. Abbrechen gibt die Karte frei; `/result` prüft Reservierung und Revision und gibt sie beim Speichern in derselben Transaktion frei. Die PostgreSQL-Zeilensperre wird nur während der kurzen Transaktion gehalten. Für die gemeinsame Scheibenprüfung werden Schreibvorgänge mit Scheibennummern je Tag nacheinander ausgeführt.

**Verbindungsabbruch:** Bei fehlender Bestätigung das Formular offen lassen. Die Eingaben bleiben dort sichtbar, auch wenn die Reservierung ausläuft. Nach Wiederverbindung den Stand prüfen, bei Bedarf erneut reservieren und speichern. Hat jemand den Start inzwischen geändert, kann die alte Eingabe ihn nicht überschreiben. Ein ungespeichertes Formular übersteht keinen Seitenwechsel oder Neustart.

**Getestet:** Fünf gleichzeitige Reservierungsversuche auf dieselbe Karte, Ablauf und Übernahme, parallele unterschiedliche Karten in zwei Chrome-Sitzungen, Ausfall beim Speichern und erneute Übertragung, Zehntel und 30 Einzelschüsse. Scans per Tastatureingabe simuliert. Die Prüfung mit gedruckten Karten und realem USB-Scanner steht aus.

## Ziel und Vorbilder

Die App bündelt Ausschreibung, Mitgliedermeldung, Mannschaften, Startplan, Startgeld und Auswertung für Wettkämpfe an unterschiedlichen Orten.

| Vorbild | Was ins Projekt einfließt |
|---|---|
| [BDS Meisterschaft](https://bdsmeisterschaft.de/) | Disziplin wählen und anschließend eine freie Startzeit auswählen. |
| [BDMP / EasyScore](https://www.bdmp.de/sport/auswertungsprogramm) | Wettkampf und Auswertung im Browser verwalten; Ergebnisse exportierbar halten. |
| [DSB-Ergebnisportal](https://www.dsb.de/schiesssport/top-events/deutsche-meisterschaft/ergebnisportal) | Laufende Auswertung und freigegebene Platzierungen als unterschiedliche Ansichten behandeln. |
| [Ponka](https://ponka.de/so-funktionierts) | Freie Plätze direkt anzeigen, Standplanung und Startkarten aus denselben Meldedaten ableiten. |
| [WM-Shot Online](https://wm-shot-online.de/) | Startgebühren und Überweisung bei der Anmeldung berücksichtigen; Ergebnisse mobil zugänglich machen. |

Die visuelle Gestaltung ist an den [Kyffhäuserbund](https://www.kyffhaeuserbund.de/) angelehnt: Petrol als Leitfarbe, dunkles Grün und ein warmer Goldakzent. Die Vorschau verwendet ein eigenes Turmsymbol.

## Fachlicher Ablauf

- Veranstalter konfigurieren Ort, Stände, parallele Kapazität, Disziplinen, Gebühren und Startdauer pro Wettkampf. Mitgliedermeldeschluss, Vereinsprüffrist, offizielle Abgabe und Ergebnisabgabe bleiben getrennt.
- Mitglieder wählen Disziplin, Startzeit und die konkrete Standnummer über Kacheln für freie und belegte Stände. Bei Luftgewehr um 09:00 Uhr können beispielsweise die Stände 1 bis 10 angezeigt werden. Eingereichte Meldungen reservieren die gewählten Stände vorläufig; Vereinsbestätigung macht sie verbindlich. Offene Reservierungen laufen spätestens zum Ende der Vereinsprüffrist ab.
- Jede Disziplin definiert ihre eigenen Wertungsklassen. Ein Mitglied sieht bei der Meldung nur seine zugeordnete Klasse. Die Vorlagen beruhen auf der KB-Schießsportordnung vom 28.02.2023, Kapitel IX, S. 42a/42b, und der BM-Ausschreibung vom 01.04.2026, §§ 6–9. Die Zuordnung prüft disziplinspezifisch Altersbereich, Wertungsgruppe und gegebenenfalls ein vollendetes Mindestalter am Wettkampftag. Klassen teilen sich die Belegung desselben Durchgangs.
- Mehrere Disziplinen können gleichzeitig denselben Standbereich nutzen. Belegt ist die Kombination aus Bereich und Nummer vom Start bis unmittelbar vor Ende. Das gilt auch bei versetzten Zeiten und unterschiedlichen Laufzeiten. Beispiel Siegen laut Meldebogen 12.09.2026: GK-L2 und GK-L3 über 100 m, GK-L4 über 50 m. Ob die 100-m-Disziplinen dieselben Bahnen nutzen, legt der Veranstalter fest.
- Der Vereinsschießwart prüft Meldungen und bildet Mannschaften. Der Landesschießwart gibt den Gesamtstartplan frei. Dann stehen Startkarten bereit und die persönliche PDF-Rechnung wird je Mitglied erzeugt. Eine reine Zeitverschiebung ändert den Rechnungsbetrag nicht.
- Startkarten enthalten Name, Kameradschaft, Start- und Kontrollzeit, Disziplin, Klasse, Mannschaft, Stand, Kontroll- und Serienfelder sowie Platz für Scheibennummern. Einzel- und Sammeldruck siehe Phase 5.
- Die persönliche Rechnung wird per Überweisung bezahlt, Zahlungseingänge werden zunächst manuell abgeglichen. Die lokale Rechnung ist getrennt von der offiziellen Bundesrechnung an den Landesschießwart.
- Admins erfassen die Ergebnisse je Start. Einzel- und Mannschaftswertungen entstehen nach Disziplin und Wertungsklasse. Ungeklärte Gleichstände werden zur Prüfung markiert. Geplant sind interne Live-Wertung, vorläufige Veröffentlichung und endgültige Freigabe.
- Die Anmeldung im Portal ist die Grundlage für Startlisten und Auswertung. Die offizielle BM-Meldung läuft durch den Landesschießwart im Klub-Programm, dessen Importformat noch unbekannt ist.

## Umsetzungsstand

1. **Kalender:** Jeder Termin hat eigene Konfiguration, PDF-Ausschreibung, Meldungen, Freigabe und Ergebnisse. Beim Kopieren kann derselbe Meisterschaftsverbund gewählt werden. Dann ist eine Disziplin über alle Tage nur einmal pro Person buchbar. Die Datenbank prüft auch gleichzeitige Termine und gemeinsam genutzte Waffen. Meldeschluss und Vereinsprüffrist wirken bis einschließlich Tagesende in Europe/Berlin; die beiden Abgabefristen sind organisatorische Angaben. Im Kalender lassen sich Termine archivieren.
2. **Meldung:** Eigene Meldungen können bis zur Freigabe innerhalb der Frist zurückgezogen werden. Die Vereinsrolle kann stellvertretend melden; der Landesschießwart kann nach dem Meldeschluss bis zur Prüfgrenze nachmelden und Starts derselben Disziplin verschieben. Übergabezeit für geteilte Waffen und Sperrzeiten einzelner Bahnen oder ganzer Bereiche sind konfigurierbar.
3. **Klassen:** Je Klasse lassen sich Startgeld, Einzel- und Teamlimit setzen. Die BM-Tabelle vom Januar 2026 kann für LG, LP, KK, EM, SP-KK, SP-GK, LG-A und KK-A bei übereinstimmenden Klassenbezeichnungen übernommen werden. Nicht eindeutig zuordenbare Klassen manuell prüfen. „Nur mit Nachweis“ schließt eine Klasse von der automatischen Zuweisung aus. Im Wettkampfbüro können begründete Einzelzulassungen und Ergebnisse hinterlegt oder endgültige Ergebnisse einer früheren Meisterschaft übernommen werden.
4. **Mannschaften:** Vorschläge für Dreiergruppen gleicher Kameradschaft, Disziplin und Klasse. Gemischte Teams über „Gemischt“ mit derselben Nummer zuordnen (Schüler I bzw. II, Jungschützen, Junioren, Senioren II; bei KK keine automatische Mischung von Jungschützen oder Junioren). Die Mehrheit bestimmt die Mannschaftsklasse. Bei Teamlimit und ausgewählter Vorqualifikation muss dieselbe Dreiergruppe ein endgültiges gemeinsames Ergebnis nachweisen. Ohne Quelle zählt die Summe manueller Nachweise. Einzelgrenzen gelten weiterhin separat. Sonderfälle siehe Phase 4.
5. **Dokumente:** PDFs für einzelne und gesammelte Startkarten, persönliche Musterrechnungen, Vereinsübersichten, Vollstorno und Urkunden. Offene Posten und Zahlungen pro Mitglied oder Verein. Kein direkter Klub-Import.
6. **Ergebnisse:** Anwesenheit, Kontrolle, Scheibennummern, Fünfer- oder Zehnerblöcke, Nichtantritt, interne und vorläufige Wertung, Korrektur und endgültige Tagesfreigabe. Mitglieder sehen veröffentlichte Daten nach Anmeldung. Bei Gleichstand werden die Serien rückwärts bzw. die kleinere Mannschaftsspanne verglichen. Weitere Kriterien wie Einzelschüsse oder Teiler bleiben der Prüfung vorbehalten. „Meisterschaft zusammenfassen“ wertet Mannschaften über alle sichtbaren Tage aus. Die Urkundenausgabe bleibt tagesbezogen.
7. **Betrieb:** Siehe [Betriebsdokumentation](BETRIEB.md) für getrennten Mailzugang, Kontoverwaltung, Protokoll und SQLite-Sicherung.

Offen sind die verbindliche Stammdatenquelle, die Abnahme der Regeln und Gebühren, das Klub-Format sowie die interne Git-Zieladresse. Für Freie Pistole bleibt die widersprüchliche Altersgruppe 15–17 bis zur Klärung ohne automatische Zuordnung (§§ 6 und 7.8). Bei Ordonnanz sind die Altersbereiche der Sportordnung hinterlegt; die dazu gedruckten Geburtsjahrgänge in § 6 der BM-Ausschreibung stimmen nicht durchgehend mit diesen Altersbereichen überein.
