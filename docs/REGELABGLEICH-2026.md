# Wettkampfablauf und Regelabgleich 2026 – Westfalen-Lippe

Fachlicher Soll-Ist-Abgleich zum Portalstand `d46f7a5`, keine vollständige Abnahme. LM = Landesmeisterschaft, BM = Bundesmeisterschaft, LSW = Landesschießwart. Die Angaben gelten für die genannten Ausschreibungen, nicht pauschal für spätere Jahre.

## Vom ersten Eintrag bis zum Abschluss

| Schritt und Verantwortung | Soll und Stand im Portal |
|---|---|
| 1. LSW richtet die Meisterschaft ein | Tage, Orte, Stände, Gebühren, Klassen, Programme und Fristen sind konfigurierbar. Vor Öffnung je Veranstaltung gegen die Ausschreibung prüfen. Beispiel LM 2026: Gütersloh Meldeschluss 17.05., Siegen 31.05. |
| 2. Mitglied oder Verein meldet | Mitgliedsnummer, Name, Jahrgang, Kameradschaft, Disziplin, Klasse, Tag und Start werden aus Mitgliederdaten und Auswahl zusammengeführt. Teilnahmeberechtigung auch ohne Ringlimit prüfen. Königsschießen als eigener Wunsch fehlt. |
| 3. Verein prüft | Mannschaften kennzeichnen, gemeinsame Waffen und Startfolge prüfen. Vor Abgabe zusätzlich Landes- und Kreisverband, Rückkontakt für Startpläne (Name, Handy, E-Mail), Anschlag und Waffenanzahl je Disziplin abgleichen. Eine Kennung für eine geteilte Waffe ist keine vollständige Bestandszahl. Keine erneute Teilnehmererfassung. |
| 4. LSW prüft und meldet | Vereinsbestätigung, Terminverschiebung und Planfreigabe vorhanden. Offizielle BM-Meldung nur durch LSW über Klub an Datenverarbeitung und Kämmerer, BSW in Kopie. Kreisverbandsmannschaften kennzeichnen. Einzelstartkarten laut BM aus Klub; Portal-QR-Karte nicht als genehmigten Ersatz voraussetzen. Startpläne an Vereinsschießwarte. |
| 5. Kontrolle vor Ort | 30 Minuten vor Start, blaues Schießbuch, ggf. Nachweise, Einverständnis bzw. Anwesenheit Sorgeberechtigter und erforderliche Jugendaufsicht prüfen. LM: Aufkleber auf der Waffe erforderlich. Zusätzlich örtlicher Stempel auf der Startkarte. Im Portal bisher allgemeine Kontrollbestätigung. |
| 6. Standaufsicht | Freigabe und Stempel prüfen, bei LM auch Aufkleber. Scheibennummern auf Karte eintragen, Scheiben ausgeben, wieder einsammeln und zusammen mit Karte zur Auswertung geben. Papierablauf ohne PC möglich. Ersatz vor dem ersten Schuss der Mannschaft melden; bei Papierablauf muss der tatsächliche Zeitpunkt vor Ort bestätigt werden. |
| 7. Auswertung und Büro | Papier: Serien und Summe handschriftlich auf Karte, Büro scannt Startnummer, vergleicht und erfasst. Alternativ Geräteergebnis zuordnen. Rückfragen vor Freigabe klären. Vorläufige Live-Anzeige ist keine offizielle Bundesveröffentlichung. |
| 8. LSW und Sportausschuss | BM: Karten nach Disziplin sortieren und umgehend weiterleiten. Scheiben bzw. Ausdrucke für 198–200, 298–300 und EM 598–600 Ringe mitsenden; weitere auf Anforderung. Aufbewahrung bis drei Wochen nach Veröffentlichung der ersten Ergebnisliste. Versand- und Aufbewahrungsliste fehlt. |
| 9. Abschluss | BM: zwei Wochen für Korrekturen ab offizieller vorläufiger Veröffentlichung. Protest separat behandeln (30 €). Nach endgültiger KB-Veröffentlichung keine Änderungen. Lokale Wiedereröffnung und offizielle Endgültigkeit sind noch zu trennen. |

## Entscheidungen vor der Freigabe

| Thema | Befund und erforderlicher Prüffall |
|---|---|
| Fristen | LV nennt 23.08.2026 für beide BM-Orte. Vier Wochen vor 05.09. bzw. 12.09. wären 08.08. bzw. 15.08. Die Vereinsfrist liegt damit nach der Bundesfrist. Abweichung vom LSW bestätigen lassen und Fristen getrennt anzeigen. |
| Qualifikation | LM Ziff. 1 und 5 nennen Vorwettkämpfe und Qualifikation. `server/api.js` (`qualification`) lässt ohne Einzellimit den Einzelstart auch ohne Teilnahmebeleg zu. Teilnahme, Ringlimit und Sonderzulassung getrennt prüfen. LV II/2026 S. 2 nennt vorläufige LM-Ergebnisse; `qualificationDays` akzeptiert nur endgültige. Freigegebene vorläufige Einzelwerte und noch veränderliche Mannschaften getrennt behandeln. |
| Mannschaften | LM Ziff. 5: zulässige KK-Zweitstarts und Dreistellungskampf prüfen, regulären Doppelstart weiterhin ablehnen. Sportordnung S. 11 a nennt zusätzlich KK-Kreisverbandsmannschaften Jungschützen Mädchen; Geltung für jeweilige Ausschreibung klären. Weitere Auffüllungen, Kreiszugehörigkeit und Anschlagsnachweise prüfen. |
| Wertung | LM Ziff. 3: bei Ringgleichheit mit 298, 299 oder 300 in LG, LG-A und KK-A nur die letzten zehn Schüsse in Zehnteln vergleichen. Test: zweimal 299, unterschiedliche letzte Zehntelserien, beide Gesamtergebnisse bleiben 299. Der Modus für das ganze Programm bildet das nicht ab. BM-Regel für Auflage separat anwenden. Keine erfundene Umrechnung für die BM-Qualifikation. |
| Königsschießen | Einmal je Person über alle Tage und Starts, auch bei ausschließlicher Pistolenmeldung. LM: Jugend, Damen, Herren nach Teiler. BM: kostenfreie Mitmeldung, Startnummer und Landesverband, Weitergabe zur zentralen Auswertung. |
| Abrechnung | LV-Ausschreibungen sehen Abbuchung bei der Kameradschaft vor. Persönliche Rechnung im Portal ist ein abweichender lokaler Ablauf. Zahlungspflichtigen vor Freigabe festlegen. Offizielle Bundesrechnung und deren Zahlungsstatus gesondert prüfen; keine automatische Disqualifikation aufgrund einer offenen persönlichen Rechnung. |
| Offizielle Verarbeitung | LM Ziff. 3 nennt Klub 6.0; BM Ziff. 12 das aktuelle Klub-Programm. Übergabe, Rückzuordnung der offiziellen Startnummern und genehmigte Verwendung der Portalunterlagen klären. |

Weitere offene Klassenfragen: Freie Pistole 15–17 Jahre, Ordonnanz-Jahrgänge und Sonderübungen siehe [Projektdokumentation](PROJEKT.md).

## Unterlagen

- KB-Schießsportordnung vom 28.02.2023, insbesondere Mannschaften und Ersatz, Ergebnisgleichheit und Proteste.
- Ausschreibung LM Westfalen-Lippe 2026, Ziff. 1–7 und 10–12.
- Sportschießen Aktuell II/2026 Westfalen-Lippe, S. 2–3; Meldebögen BM Gütersloh und Siegen 2026. Der Siegener Bogen trägt im Blatt abweichend die Überschrift „Landesmeisterschaft“.
- Ausschreibung BM 2026, insbesondere S. 2 und Ziff. 12–12.2 sowie Königsschießen.
