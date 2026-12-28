# Projekt: Kyffhäuser Wettkampfportal

Weiterentwicklung: [Plan für den vollständigen Wettkampfbetrieb – Phasen 11–22](PLAN-VOLLBETRIEB.md) · [Regelabgleich 2026](REGELABGLEICH-2026.md)

## Aktueller technischer Stand

- **Mitgliedskonten und Mail:** Aktivierung per E-Mail-Code, bei abweichender oder fehlender Stammadresse mit Vereinsfreigabe. Danach Anmeldung per E-Mail und Passwort, Wiederherstellung per Code und Zusatzcode für Organisationsrollen. Wettkampfbenachrichtigungen liegen bis zum Versand in der Datenbank. Einzelheiten und Bedienpfade stehen unter [HTTPS-Server und Sicherungen](BETRIEB.md#konten-und-mail).
- **Hilfe und Fehlermeldungen:** Das [bebilderte Handbuch](../public/hilfe/index.html) wird unter `/hilfe/` ausgeliefert. Im angemeldeten Portal erfasst **Hilfe → Fehler melden** Betreff, Beschreibung, Seite und ausgewählten Wettkampftag. Nur die Verwaltung kann Meldungen einsehen und als erledigt markieren.
- **Technische Abnahme dieses Stands:** je 55 API-Tests mit SQLite und PostgreSQL 17, Produktionsbuild, Browserprobe für Registrierung und Wiederzugang, isoliertes HTTPS-/SMTPS-Profil mit Testpostfach, Rücksicherung und Lastprobe. Der lokale Demodatenstand blieb bei der Aktualisierung erhalten.
- **Ausstehende Abnahmen:** offizielles Klub-Verfahren, echte Drucker/Scanner und Geräteexporte, Bedienprobe mit Peter und Vereinsvertretung sowie die fachlichen und organisatorischen Freigaben. Der [Vollbetriebsplan](PLAN-VOLLBETRIEB.md) führt die offenen Aufgaben.

## Phase 13 – Disziplinbeschreibungen und Zeitplanung

Vor der Wahl einer Disziplin öffnet „Waffe, Scheibe und Ablauf“ die Kurzfassung. Unter „Originaltext und Fundstelle lesen“ steht ein wörtlicher Auszug aus der KB-Schießsportordnung (28.02.2023). Bei Sonderübungen ergänzt die jeweilige Ausschreibung die Grundregel. Nach der Terminwahl wird die Beschreibung des gewählten Tages angezeigt. Die BM-Qualifikation wird unabhängig davon geprüft.

**Beispiel GK-L2:** Die Sportordnung nennt grundsätzlich 100 oder 300 m. LM Westfalen-Lippe 2026 § 8.2.1 und BM 2026 § 8.2.3 nennen für ihre Termine ausdrücklich 100 m auf Scheibe 54a/1, zwei Wertungsscheiben plus Probescheibe und 35 Minuten. Die BM nennt ausdrücklich die Repetierbüchse. Diese Angaben stehen separat zum Sportordnungstext. Unter „Wettkampf einrichten → Disziplinen → Beschreibung für Teilnehmende“ lassen sich Kurzfassung, Fundstelle und Originalauszug je Tag ergänzen. Für spätere Jahre werden die Texte für 2026 nicht automatisch als gültig übernommen.

**Zeitplanung:** Unter **Wettkampf einrichten → Startzeiten → Wegezeiten für einzelne Verbindungen** lassen sich Verbindungen zwischen zwei Bereichen am selben oder an unterschiedlichen Orten erfassen. Sie gelten in beide Richtungen. Bei unterschiedlichen Angaben für dieselbe Verbindung gilt die längere Zeit. Für Verbindungen ohne Eintrag gilt die pauschale Wegezeit. Unter **Disziplinen → Klassen** kann jede Klasse eine eigene Durchgangsdauer bekommen. Buchungen verwenden die Dauer der gewählten Klasse; der Abstand zwischen geplanten Durchgängen derselben Disziplin deckt die längste Dauer ab. Die Prüfung berücksichtigt auch Kontrollvorlauf und Übergabepuffer.

**Stand- und Tagesausfall:** Unter **Wettkampfbüro → Stand- oder Tagesausfall** zeigt das Portal die betroffenen Starts vor dem Speichern. Bis zur Klärung sind betroffene Karten gesperrt. **Freie Ersatzplätze suchen** zeigt passende Plätze auch an anderen veröffentlichten Tagen derselben Meisterschaft. Stand, Zeiten, Klasse, Programm, Qualifikation und Meldestatus werden bei der Übernahme erneut geprüft. Die Startnummer bleibt erhalten, die Karte erhält eine neue Version und ausgestellte Rechnungen bleiben am ursprünglichen Termin.

**Warteliste:** Ist kein passender Platz frei, können Mitglieder eine Vormerkung in der Anmeldung abgeben. Unter **Wettkampfbüro → Warteliste** prüft und vergibt die Leitung den ersten Platz je Disziplin, solange die Vereinsprüfung offen ist. Die Zuteilung geht in die Vereinsprüfung. Vor der Planfreigabe sind übrige Vormerkungen mit Begründung zu schließen.

**Endgültige Tagesabsage:** Nach einer Tagessperrung und der möglichen Ersatzplanung zeigt **Endgültige Absage vorbereiten** die noch betroffenen Starts. Diese entfallen. Die betreffenden Startgelder werden per PDF-Gutschrift von der ursprünglichen Rechnung abgezogen. Nur eine Überzahlung wird als Rückzahlungsbetrag angezeigt. In **Kasse → Rechnungen** wird eine tatsächlich ausgeführte Rückzahlung verbucht. Hat eine betroffene Mannschaft verbleibende Mitglieder, die nur als Mannschaft qualifiziert sind, muss die Leitung vor der Absage deren Startberechtigung klären. Der Ablauf ist für noch nicht begonnene Starts vorgesehen.

**Technische Probe:** Im Browser bei 390 und 1280 Pixel Breite wurden Betroffenenliste, Sperrung, Ersatzplatz und aktualisierte Startkarte geprüft. Gedruckte Karten und der Ablauf vor Ort stehen noch zur Abnahme aus.

## Phase 14 – Meldedaten und Qualifikation

Im **Wettkampfbüro → Qualifikation** wird für eine LM die Nachweispflicht mit Fundstelle je Meisterschaft eingestellt, bevor Meldungen vorliegen. Ein bestätigter Vorwettkampf wird mit Disziplin, Datum, Beleg und bestätigender Stelle erfasst. Die Verbandsstruktur zum Datum unterscheidet reguläre Kreis- und kreisfreie Vereinsmeisterschaften. Bei einem genehmigten verkürzten Weg wird zusätzlich der Beschluss im Feld der bestätigenden Stelle hinterlegt. Ringwert und Limit-Ausnahme bleiben getrennt von der Teilnahme.

Für eine BM kann die Verwaltung einen veröffentlichten vorläufigen **LM-Einzelwert** mit Beschluss und Fundstelle für diese BM freigeben. Die Freigabe gilt für den konkreten Ergebnis- und Veröffentlichungsstand, nicht für einen später korrigierten Wert. Fehlt nach einer Korrektur oder Rücknahme ein gültiger Nachweis, behalten betroffene Starts ihre Zuordnung; bis zur Klärung wird die Planfreigabe bzw. bei bereits begonnenen Wettkämpfen der endgültige Ergebnisabschluss blockiert. Im Portal sehen Mitglied, Verein und Wettkampfbüro den Prüfbedarf. Bei konfiguriertem Mailbetrieb werden Mitglied und zuständiger Vereinszugang zusätzlich benachrichtigt. Für Mannschaften bleibt der endgültige gemeinsame Nachweis erforderlich.

In der **Vereinsprüfung** werden Rückkontakt und tatsächliche Stückzahl je Disziplin und Tag aus der laufenden Meldung heraus erfasst. Ändert sich die zugehörige Startliste, muss die Zahl erneut bestätigt werden. Das Wettkampfbüro sieht sowohl Starts als auch bestätigte Stückzahl. Ein freigeschaltetes **Königsschießen** sammelt einen Teilnahmewunsch pro Person für die ganze Meisterschaft.

## Phase 12 – Verbandsstruktur und BM-Qualifikation

**Mitglieder:** Unter „Mitglieder“ zuerst Landesverbände, bei Bedarf Kreise, dann Kameradschaften hinterlegen. Kreisfreie Kameradschaften hängen direkt am Landesverband. Bestehende Kameradschaften mit ihrem bisherigen Namen zuordnen. In der CSV-Vorschau werden doppelte Nummern und widersprüchliche Zuordnungen abgewiesen. `Aktion=Aktualisieren` ändert Stammdaten bei identischer Mitgliedsnummer, identischem Geburtsdatum und gleicher Kameradschaft. Wechsel und Austritt erfasst die Verwaltung mit Wirksamkeitsdatum und Begründung separat. Laufende Meldungen müssen vorher zurückgenommen oder freigegeben werden. Die Zuständigkeit als Vereinsschießwart wird beim Wechsel nicht auf den neuen Verein übertragen; die Verwaltung kann sie gezielt neu vergeben. Freigegebene Starts, Urkunden und Rechnungen behalten ihre damaligen Personen- und Vereinsdaten. Die Bestandsdaten enthalten keine erfundenen Eintrittsdaten.

**Termine und Rückfragen:** Im Kalender können Landes- und Bundesmeisterschaften angelegt werden. Eine neue Saison übernimmt keine Meldungen, Rechnungen, Regelentscheidungen oder LM-Quellen. Verwaltung und Landesschießwart können je Tag einen Kontakt für den persönlichen Startplan hinterlegen. Vereinsvertretungen erhalten ein eigenes Konto mit der Aufgabe „Vereinsschießwart“ in derselben Kameradschaft.

**Bundesmeisterschaft:** „Wettkampfbüro → Qualifikation“ zeigt die LM-Quelle. Ist genau eine veröffentlichte LM-Serie derselben Saison vor der BM vorhanden, wird sie automatisch zugeordnet. Bei mehreren Serien wählt die Verwaltung die passende Quelle. Alle gewerteten LM-Tage der Serie zählen erst nach endgültiger Freigabe. Die Startberechtigung setzt ein gültiges Ergebnis derselben Disziplin und einen passenden Einzel- oder Mannschaftsnachweis voraus. Auch ohne Mindestlimit ist ein gültiger Leistungsnachweis erforderlich. Altbestand und abweichende Wertungsprogramme werden nicht automatisch umgerechnet. Genehmigte Sonderzulassungen betreffen das Limit; sie ersetzen den LM-Start nicht. Bei einer Mannschaftsqualifikation bleibt die nachgewiesene Dreierbesetzung Pflicht. Die Anmeldung und die stellvertretende Meldung zeigen passende Disziplinen; der Server prüft auch direkte Anfragen und die Planfreigabe. Bestehende Demo-Termine können durch Wahl der LM-Quelle auf diese Prüfung umgestellt werden.

**Technische Probe:** Je 37 Tests unter SQLite und PostgreSQL einschließlich Vereinswechsel, historischer Urkunden, kreisfreier Zuordnung und BM-Anmeldung. Im Browser wurden die Verbandsanlage, die CSV-Vorschau ohne Schreibvorgang, der bestätigte Import und die BM-Auswahl bei 390 Pixel Breite geprüft. Compose-Wiederherstellung und Serverprofil liefen erfolgreich. Die lokale Vorschau nutzt die LM 2026 für die BM 2026. Die LM-Ergebnisse bleiben vorläufig; bestehende Starts und Rechnungen sind erhalten.

## Phase 11 – Regelprüfung

Unter **Verwaltung** öffnet **Wettkampf bearbeiten** die geführte Einrichtung des ausgewählten Tages. Weitere Einstellungen liegen in vier aufklappbaren Bereichen: **Termin und Standplanung**, **Disziplinen und Regeln**, **Unterlagen und Abrechnung** und **Mitglieder und Organisation**. Einzelne Änderungen gehen über **Zur Prüfung und Freigabe** in dieselbe vollständige Prüfung wie im Assistenten. Dort erscheinen Stand, Startzeiten, Startgeld und Regelentscheidung einmal je Disziplin. Ein fehlender Beschluss wird beim Freigeben direkt geöffnet.

Für eine Preisänderung **Disziplinen und Regeln → Disziplinen und Klassen** öffnen und z. B. nach „Ordonnanz“ suchen. In derselben Ansicht lassen sich bei der einzelnen Disziplin **Wertungsklassen aus der Sportordnung auswählen**. Die Auswahl gilt für den gewählten Tag; die passende Klasse wird bei der Meldung nach den freigegebenen Regeln zugeordnet. Die Freigabe zeigt geänderte Startgelder mit altem und neuem Betrag. Die Zwischenspeicherung gilt für den geöffneten Tab; erst die bestätigte Freigabe macht die Änderungen für Teilnehmende sichtbar.

Unter **Archiv** stehen Tage mit endgültigen Ergebnissen, endgültig abgesagte und bereits archivierte Tage nach Meisterschaft. Sie erscheinen nicht mehr in der laufenden Tagesauswahl. Die Verwaltung kann mit **Ganze Meisterschaft archivieren** alle Tage gemeinsam archivieren, sobald keine offenen Termine, Meldungen oder Vormerkungen mehr vorhanden sind. Ergebnisse, Urkunden und Rechnungen bleiben abrufbar.

Unter **Verwaltung → Termin und Standplanung → Melde- und Prüffristen** lassen sich **Anmeldebeginn** und **Meldeschluss** je Wettkampftag einstellen. Nach der Freigabe ist der Termin bereits sichtbar; reguläre Meldungen und neue Wartelisteneinträge sind erst ab dem Beginn und bis einschließlich Meldeschluss möglich (deutsche Zeit). Bestehende Termine ohne Beginn öffnen wie bisher mit der Freigabe. Die gesonderte Nachmeldung durch den Landesschießwart bleibt nach dem Meldeschluss bis zur Vereinsprüffrist möglich, solange der Startplan noch nicht freigegeben ist.

Über **Verwaltung → Wettkampf anlegen** lässt sich auch bei ausgewähltem Entwurf eine neue LM oder BM mit ihrem ersten Tag anlegen. Unter **Gehört zu** kann stattdessen eine bestehende Meisterschaft für einen weiteren Tag ausgewählt werden. **Als Entwurf anlegen und weiter** öffnet die geführte Einrichtung; sichtbar für Teilnehmende wird der Tag erst mit der Veröffentlichung.

**Einrichtung:** Im Kalender die Meisterschaft, Art und Saison des neuen Termins festlegen. Die Kopie liefert Zeiten und Standbereiche. In Schritt 2 von „Wettkampf einrichten“ je Disziplin die passende Vorlage übernehmen oder eigene Werte eingeben. Die Übernahme ersetzt Klassen, Programm, bekannte Preise und bekannte Dauer. Startzeiten anschließend prüfen. Das PDF wird im Kalender unter „Ausschreibung und Archiv“ hinterlegt; Regeln werden nicht aus dem PDF ausgelesen.

**Referenz:** `src/rulebook.js` ergänzt die Klassendaten und BM-Limits um 22 LM- und 26 BM-Vorlagen für Westfalen-Lippe 2026. Andere Jahre erhalten keine automatische Jahresfreigabe. Alter im Wettkampfjahr, Wertungsgruppe, Nachweisklassen, Mindestalter am Tag, Schussprogramm, Gebühren und Ringlimits werden mit der Vorlage verglichen. Anschlag, Schießzeit und Scheibenzahl sind Referenzangaben, keine automatische Standkontrolle. Die Dauer des Durchgangs orientiert sich an der längsten Klasse. Beispiel GK-L3 SÜ: LM § 8.2.4 mit 20 Minuten und zwei Scheiben, BM § 8.2.5 mit 35 Minuten und vier Scheiben.

**Schritt 7:** Die Übersicht zeigt Abweichungen und Fristen. Bei neuen LM- und BM-Terminen verlangt auch der Server eine Prüfung. Die Verwaltung erfasst die zuständige Stelle samt Beschluss; dies ersetzt keine Verbandsentscheidung. Entscheidung und Fundstelle je Abweichung eintragen oder die Disziplin zurückstellen. Mindestens eine muss geöffnet bleiben. Über Schritt 1 kann eine unveränderte Disziplin vor Startplanfreigabe begründet freigeschaltet werden. Mitglied und Vereinsvertretung können eine Sperre nicht umgehen. In der persönlichen Anmeldung erläutert „Warum starte ich in dieser Klasse?“ die Zuordnung für geprüfte Termine.

**Änderungen:** Vor den ersten Starts ist eine erneute Prüfung mit Begründung möglich. Frühere Regelstände stehen in Schritt 2. Bei vorhandenen Starts bleiben Klassen, Gebühren und Programme gesperrt. Ergänzende öffentliche Hinweise in Schritt 1 zeigen die betroffenen Startnummern. Vor Ablauf der Vereinsprüffrist und vor Planfreigabe gehen betroffene eingereichte Meldungen wieder zur Einzelprüfung an den Verein. Bestehende Reservierungen bleiben bis zur regulären Frist erhalten. Das Portal zeigt den Nachtrag an und versucht im Mailbetrieb, betroffene Mitglieder zu benachrichtigen. Entwürfe bleiben Entwürfe. Keine personenbezogenen Angaben in öffentliche Hinweise schreiben. Bereits gesperrte Mannschaften werden geschützt. Alte Termine erhalten rückwirkend keine Freigabevermerke.

**Fachliche Abnahme offen:** Altersgrenzen Freie Pistole, LM-Lichtpunkt, BM-Ordonnanzjahrgänge, Sonderübungen, nicht eindeutige Preise und BM-Abgabefrist mit dem LSW entscheiden. Die Teilnahme am Vorwettkampf ist gesondert zu prüfen (Phase 14). Für die LM bleibt bei LG, LG-A und KK-A die Sonderentscheidung bei 298–300 Ringen manuell zu prüfen (Phase 19). Vorlagen sind keine bescheinigte Regelkonformität.

**Je Ausschreibung einstellbar:** Unter **Wettkampf einrichten → Disziplinen** zeigt die Liste je Disziplin Klassenanzahl, Standard-Startgeld und Stand der Regelprüfung. Im aufgeklappten Eintrag stehen auch die Durchgangsdauer, Klassen mit Altersgrenzen oder festen Geburtsjahrgängen, besondere Programme und Preise sowie die Fundstelle und Regelentscheidung. Das zusätzliche Mindestalter am Starttag gilt für beide Arten von Altersregeln. Unter **Startzeiten** ist die Dauer zur Kontrolle sichtbar; Rechnungsdaten stehen unter **Abrechnung**.

**Technische Probe 20.12.2026:** 35 Tests je SQLite und PostgreSQL einschließlich Sperre, Wiederfreigabe, Nachtrag, veralteter Bestätigung und Reservierungserhalt. Browserprobe mit Test-LM, Vorlagenübernahme, Preisen, Zeiten, Veröffentlichung bei 390 Pixel Breite und erneuter Freigabe. Altbestand nach Docker-Aktualisierung: neun Starts, drei Rechnungen, 8350 Zehntel.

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
- **Papierablauf:** Die Waffenkontrolle stempelt die Startkarte. Nach der Einteilung prüft die Standaufsicht den Stempel, trägt die Scheibennummern ein, gibt die Scheiben aus und behält die Karte. Nach dem Schießen kommen Scheiben und Karte zusammen zur Auswertung. Die Auswerter tragen Serien, Gesamt und Prüfvermerk von Hand auf der Karte ein. Anschließend erfasst das Büro die Serien im Portal und vergleicht die berechnete Summe mit „Gesamt“ auf der Karte. Die Ergebnislisten entstehen automatisch. Am Stand ist kein PC erforderlich.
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

## Phase 7 – Live-Ergebnisse und Ranglisten

**Anzeige:** Unter „Ergebnisse“ sind veröffentlichte Wertungen für alle angemeldeten Konten sichtbar. Die Seite fragt alle drei Sekunden den aktuellen Stand ab. Die Uhrzeit bezeichnet den letzten erfolgreichen Abruf. Bei mehreren veröffentlichten Tagen öffnet sich die Gesamtwertung; die Tagesansicht zeigt die Platzierung innerhalb dieses Tages. Unveröffentlichte Tage gehen nur bei Verwaltung und Landesschießwart in die interne Vorschau ein.

- „Meine Ergebnisse“ verwendet die Zuordnung zum angemeldeten Konto und zeigt auch die eigene Mannschaft. „Meine Kameradschaft“ berücksichtigt bei KV-Mannschaften die beteiligten Vereine. Die Filter für Disziplin, Klasse, Verein, Name und Wertungsart lassen die ursprünglichen Plätze bestehen. Antippen öffnet die Serien bzw. die Besetzung mit Datum und Einzelringen.
- Die Gruppierung berücksichtigt Disziplin, Klasse, Programmversion, Serienlänge, Serienzahl und Ringwertung. Dreiermannschaften werden aus den freigegebenen Aufstellungen gebildet. Bei fehlenden Ergebnissen erscheint der Zwischenstand ohne Rang. Nichtantritt, Abbruch und Disqualifikation ergeben keine Nullwertung. Zurückgestellte Ergebnisse bleiben bis zur Klärung außerhalb der Rangliste. Interne Notizen, Mitgliedsnummern und Einzelschusslisten werden nicht über die Rangliste weitergegeben.
- **Gleichstände:** Sportordnung vom 28.02.2023, Ziff. 10 b/d: ganze Zehnerblöcke rückwärts, danach Fünferblöcke, soweit vorhanden. Liegen für die ganze gleichauf liegende Gruppe Einzelschüsse vor, folgen die Häufigkeiten der Ringstufen ab 10 und anschließend die Schüsse vom letzten zum ersten. Bei Mannschaften gewinnt bei gleicher Summe die kleinste Differenz zwischen bestem und schwächstem Einzelergebnis. Verbleibende Gleichstände teilen zunächst den Platz, der nächste Rang wird übersprungen. Scheiben- und Teilerprüfung erfolgen fachlich außerhalb des Portals. Das Portal kann einen verbleibenden geteilten Platz mit Begründung bestätigen; es ermittelt keine Teiler aus Scheiben.

**Freigabe durch den Landesschießwart:**

1. Je Tag die Live-Ergebnisse öffnen oder ausblenden. Während der vorläufigen Veröffentlichung können Ergebnisse weiterhin eingegeben und korrigiert werden. Bei einer Rückfrage entfällt die bisherige Platzierung bis zur Klärung.
2. Unter „Korrektur- und Einspruchsfristen“ die Vorgaben der Meisterschaft eintragen. Das BM-Datum bezeichnet die offizielle vorläufige Veröffentlichung durch Sportausschuss/Datenverarbeitung, nicht die lokale Live-Schaltung. Nach der BM-Ausschreibung 2026 berechnet das Portal daraus 14 Kalendertage. Ohne offizielles Datum ist kein BM-Abschluss möglich. Für andere Meisterschaften ist das Ende der Korrekturfrist frei wählbar. Einsprüche haben eine gesonderte optionale Frist. Die Fristen gelten einschließlich des angegebenen Tages in Deutschland. Änderungen erfordern eine Begründung. Die Behandlung formeller Proteste und die offizielle KB-Veröffentlichung bleiben beim Verband.
3. „Abschlussprüfung der Meisterschaft“ umfasst alle Tage mit Starts. Offene Meldungen, nicht veröffentlichte Starttage, fehlende Ergebnisse, Rückfragen, aktive Reservierungen, fehlerhafte Mannschaften, laufende Fristen und archivierte Starttage blockieren den Abschluss. Verbleibende Gleichstände prüfen und die Entscheidung dokumentieren. Eine zwischenzeitliche Änderung macht eine alte Abschlussbestätigung ungültig.
4. Die endgültige Freigabe sperrt alle beteiligten Tage gemeinsam. Auf leeren Tagen derselben Meisterschaft sind dann ebenfalls keine neuen Meldungen mehr möglich. Nur der Landesschießwart kann die lokale Wertung mit Begründung wieder öffnen. Die Meisterschaft wird dadurch wieder vorläufig. Freigabestufen, Fristen und Begründungen stehen im Änderungsprotokoll der Verwaltung.

## Phase 8 – Dokumente, Qualifikation und Finanzen

**Dokumente und Archiv:** Unter **Verwaltung → Unterlagen und Abrechnung → Urkunden gestalten** bearbeitet die Verwaltung die Vorlage für die gesamte Meisterschaft. Sechs Designs und ein eigener PNG-/JPG-Hintergrund stehen zur Wahl. Texte und Bilder für Logos, Stempel und Unterschriften lassen sich verschieben und skalieren. Einzel- und Mannschaftsmuster sind als Live-Vorschau und A4-PDF vor dem Speichern verfügbar. Die letzte ausgezeichnete Platznummer ist einstellbar (Vorgabe 3, 0 deaktiviert die Urkunden). Nach dem Abschluss stehen die fertigen PDFs unter **Ergebnisse** bereit. Die Ergebnisliste übernimmt die Filter der Gesamtwertung und behält die ursprünglichen Plätze. Geteilte Plätze zählen für alle Beteiligten. Mitglieder erhalten ausschließlich die eigenen Urkunden einschließlich der eigenen Mannschaft. Die persönliche Übersicht enthält auch Starts ohne Platzierung. Bei Wiedereröffnung werden endgültige Downloads und Archiveinträge bis zum erneuten Abschluss ausgeblendet.

Die Meldung hält Name und Kameradschaft ab der Startplanfreigabe fest, zusätzlich zur bereits gespeicherten Klasse, Gebühr und Programmversion. Für frühere freigegebene Meldungen werden die beim Einlesen vorhandenen Stammdaten übernommen. Frühere, inzwischen überschriebene Daten lassen sich daraus nicht rekonstruieren.

**LM → BM:** Vor den ersten Meldungen die Grenzen in den Klassen der BM einrichten und im Wettkampfbüro unter „Qualifikation“ pro Zieltag einen früheren LM-Tag auswählen. Das Portal berücksichtigt die gesamte zugehörige endgültige Meisterschaft mit passendem Wertungsprogramm. Ein nicht vergleichbares Programm oder „Altbestand“ zählt nicht. Mitglieder sehen Einzelnachweis, Sonderzulassung oder fehlenden Nachweis und bei Teamlimit die nachgewiesenen Mannschaftsringe. Die Teilnahme muss aktiv angemeldet werden. Eine reine Mannschaftsqualifikation erfordert die nachgewiesene Dreiergruppe in der gewerteten Klasse; die Freigabe prüft die Besetzung erneut. Für besondere Klassenwechsel und Ausnahmen ist die fachliche Prüfung erforderlich.

**Kasse:** Die Freigabe vergibt die persönliche Rechnungsnummer `DEMO-Jahr-Nummer` auch als Verwendungszweck. Die Nummer läuft über alle Termine fort. Unter „Rechnungen“ kann die Verwaltung die nächste Nummer mit Begründung erhöhen. Die Rechnungen bleiben Muster, bis Rechnungsaussteller, Steuer- und Zahlungsangaben verbindlich abgestimmt sind. Bei gültiger IBAN und offenem Betrag enthalten Browser und PDF einen EPC-Überweisungs-QR-Code für den Restbetrag. Die Demo hat keine Bankverbindung. Für Tests nur Beispieldaten verwenden.

Der Kassenwart sieht die Meisterschaftssummen sowie die Posten des ausgewählten Tages. Der vorgeschlagene Zahlungsbetrag kann für eine Teilzahlung verringert werden. Eine Vereinszahlung gleicht alle verbleibenden Posten dieser Kameradschaft am gewählten Tag aus. Korrekturen buchen den erhaltenen Betrag mit Begründung zurück; anschließend den richtigen Betrag erfassen. Vollstorno erzeugt einen Gegenbeleg. Bereits erhaltenes Geld bleibt als Rückzahlungsbedarf sichtbar, bis die erfolgte Rücküberweisung erfasst ist. PDF-Erinnerungen für einzelne oder alle offenen Posten können ausgedruckt werden. Das Portal führt keine Bankbewegungen aus.

**CSV-Kontoauszug:** UTF-8, maximal 2 MB und 1.000 Buchungen, Trennzeichen Semikolon, Komma oder Tabulator. Beispiel:

```csv
Buchungs-ID;Buchungstag;Verwendungszweck;Betrag;Währung
TX123;01.07.2026;Startgeld DEMO-2026-0001;4,00;EUR
```

Erforderlich sind eine eindeutige, über Exporte hinweg stabile Buchungs-ID (auch Umsatz-ID oder Transaktions-ID), Datum (TT.MM.JJJJ oder JJJJ-MM-TT), Verwendungszweck mit genau einer Rechnungsnummer und positiver Betrag in Euro. Ohne Währungsspalte wird EUR vorausgesetzt. Nur Auszüge mit vorzeichenbehafteten Beträgen für Eingänge und Ausgänge verwenden. Die Vorschau läuft im Browser. Nur ausgewählte Zeilen werden übertragen. Bei geänderten Restbeträgen, Doppelimport oder Überzahlung wird die Auswahl vollständig zurückgewiesen. Die Rechnung speichert Buchungsdatum, Betrag, Bearbeiter und einen Prüfwert der Buchungs-ID. Sammelüberweisungen über „Vereinsweise abrechnen“ zuordnen. Das konkrete Exportformat der Bank ist noch abzugleichen.

## Phase 9 – Geräte und Ergebnisdateien

**Einrichtung:** Die Verwaltung erfasst im Wettkampfbüro unter „Kontrolle & Ringe“ die Geräte für alle Termine. Pro Gerät eine eindeutige Bezeichnung mit Ort, Geräteart, Hersteller und Modell, Software mit Version und Schnittstelle bzw. Exportformat eintragen. Das ist eine Bestandsliste. Unterstützt wird derzeit das unten beschriebene Portalformat. Die Auswahl eines Geräts aktiviert keine direkte Verbindung zur Anlage.

**Ablauf für die Auswertung:**

1. Wettkampftag und Gerät auswählen. „Vorlage für offene Starts herunterladen“ enthält die freigegebenen, noch unbearbeiteten Starts ohne Namen. Nur benötigte Zeilen beibehalten.
2. Ergebnisdatei auswählen. Die Vorschau läuft lokal. Erst beim Bestätigen wird das ausgewählte Ergebnis an den Server geschickt.
3. Startnummer, Person, Disziplin, Stand, Serien und Summe mit der Startkarte vergleichen. Bei leerer Startnummer die Nummer von der Karte eintragen. Eine unbekannte Nummer, ein abweichender Stand oder eine falsche Disziplin müssen an der Quelle geklärt werden. Es gibt keine Namenssuche zur automatischen Zuordnung.
4. „Start … übernehmen“ drücken und Anwesenheit sowie Kontrollstempel bestätigen. Jede Zeile wird einzeln gespeichert. Bereits übernommene Ergebnisse bleiben beim Abbruch erhalten. Nach Verbindungsproblemen die Vorschau mit dem aktuellen Stand vergleichen.
5. Bei Rückfragen, Scheibendubletten oder Korrekturen die Karte im normalen Erfassungsbereich öffnen. Der Import überschreibt keine bearbeiteten Starts. Manuelle Korrekturen erfordern bei abgeschlossenen Ergebnissen eine Begründung.

**Portalformat:** UTF-8, maximal 2 MB und 1.000 Ergebniszeilen. Semikolon, Tabulator oder Komma als Trennzeichen. Bei Komma als Trennzeichen Dezimalwerte mit Komma in Anführungszeichen setzen. Beispiel mit fiktiven Startnummern:

```csv
Ergebnis-ID;Datum;Startnummer;Disziplin;Stand;Wertung;Art;Werte;Gesamt
GT-A-001;2026-09-05;000123;lg;1;Ganz;Serien;91 94 93;278
GT-B-002;2026-09-05;000124;lga;2;Zehntel;Serien;99,8 97,1 101,2;298,1
```

- Ergebnis-ID: stabile, am Wettkampftag auch über mehrere Geräte eindeutige Kennung aus 1–80 Zeichen (A–Z, a–z, 0–9, Punkt, Unterstrich, Doppelpunkt, Bindestrich). Bei lokalen Zählern ein festes Gerätepräfix verwenden. Bei erneutem Export dieselbe Kennung liefern.
- Datum `JJJJ-MM-TT`, Disziplinkennung und Wertung `Ganz` oder `Zehntel` wie in der Vorlage. Startnummer darf führende Nullen verlieren. Stand kann leer bleiben.
- Art `Serien` oder `Schüsse`. Nur vollständige Wertung ohne Probeschüsse, in Schussreihenfolge, Werte mit Leerzeichen getrennt, 0 für Fehlschüsse. Gesamt muss exakt stimmen. Bei Einzelschüssen berechnet das Portal die Serien gemäß gespeichertem Wertungsprogramm.
- Doppelte IDs und Startnummern sperren alle betroffenen Zeilen in der Vorschau. Die Speicherung prüft Programm, Zuordnung, Ergebnis-ID, Revision und Arbeitsplatzreservierung erneut. Das Änderungsprotokoll hält Gerät, ID und Art der Zuordnung fest. Bei manueller Korrektur bleibt die ID gesperrt.

**Offen für Gütersloh und Siegen:** Gerätedaten und anonymisierte Originalexporte mit unveränderten Spalten, Dezimalformaten und konsistent ersetzten Kennungen beschaffen. Pro Modell prüfen, ob die Startnummer übertragen werden kann, wie Probeschüsse markiert sind und ob Ergebnis-IDs bei erneutem Export stabil bleiben. Dann den jeweiligen Import anpassen und vor Ort mit einem bekannten Ergebnis, erneutem Export, falscher Zuordnung und Vergleich mit der Papierkarte testen.

## Phase 10 – Serverbetrieb und Generalprobe

Das [Serverprofil](BETRIEB.md) ergänzt Caddy, verschlüsselte Mailanmeldung und eine geprüfte Zweitkopie. Gleichzeitige Abrufe teilen sich eine laufende Datenbankabfrage und die Berechnung der Standbelegung. Berechtigungen, persönliche Ranglisten und Antworten werden je Sitzung gebildet. Die Oberfläche wartet den aktuellen Abruf ab, bevor sie die nächste Aktualisierung plant.

[Kurzanleitung](ANLEITUNG.md) · [Testumfang, Messwerte und Vor-Ort-Protokoll](GENERALPROBE.md) · [Aufbewahrungsentscheidungen](DATENSCHUTZ.md)

Offen sind der Zielserver mit Domain, reales Postfach, externer Speicher, verbindliche Datenschutz- und Rechnungsangaben sowie die Abnahme mit Helfern und den Geräten beider Standorte. Die lokale Vorschau nutzt weiter die getrennte Demodatenbank.

## Ziel und Vorbilder

Die App bündelt Ausschreibung, Mitgliedermeldung, Mannschaften, Startplan, Startgeld und Auswertung für Wettkämpfe an unterschiedlichen Orten.

| Vorbild | Was ins Projekt einfließt |
|---|---|
| [BDS Meisterschaft](https://bdsmeisterschaft.de/) | Disziplin wählen und anschließend eine freie Startzeit auswählen. |
| [BDMP / EasyScore](https://www.bdmp.de/sport/auswertungsprogramm) | Wettkampf und Auswertung im Browser verwalten; Ergebnisse exportierbar halten. |
| [DSB-Ergebnisportal](https://www.dsb.de/schiesssport/top-events/deutsche-meisterschaft/ergebnisportal) | Laufende Auswertung und freigegebene Platzierungen als unterschiedliche Ansichten behandeln. |
| [Ponka](https://ponka.de/so-funktionierts) | Freie Plätze direkt anzeigen, Standplanung und Startkarten aus denselben Meldedaten ableiten. |
| [WM-Shot Online](https://wm-shot-online.de/) | Startgebühren und Überweisung bei der Anmeldung berücksichtigen; Ergebnisse mobil zugänglich machen. |

Die Gestaltung orientiert sich an Schriftzug und Wappen des [Kyffhäuserbundes](https://www.kyffhaeuserbund.de/): Anthrazit, Rot und Gold mit eigenem Turmsymbol. Beim ersten Aufruf gilt die Geräteeinstellung. Die Auswahl auf der Anmeldeseite oder in der Kopfzeile wird im Browser gespeichert. Für Ausdrucke gilt die helle Darstellung.

## Fachlicher Ablauf

- Veranstalter konfigurieren Ort, Stände, parallele Kapazität, Disziplinen, Gebühren und Startdauer pro Wettkampf. Mitgliedermeldeschluss, Vereinsprüffrist, offizielle Abgabe und Ergebnisabgabe bleiben getrennt.
- Mitglieder wählen Disziplin, Startzeit und die konkrete Standnummer über Kacheln für freie und belegte Stände. Bei Luftgewehr um 09:00 Uhr können beispielsweise die Stände 1 bis 10 angezeigt werden. Eingereichte Meldungen reservieren die gewählten Stände vorläufig; Vereinsbestätigung macht sie verbindlich. Offene Reservierungen laufen spätestens zum Ende der Vereinsprüffrist ab.
- Jede Disziplin definiert ihre eigenen Wertungsklassen. Ein Mitglied sieht bei der Meldung nur seine zugeordnete Klasse. Die Vorlagen beruhen auf der KB-Schießsportordnung vom 28.02.2023, Kapitel IX, S. 42a/42b, und der BM-Ausschreibung vom 01.04.2026, §§ 6–9. Die Zuordnung prüft disziplinspezifisch Altersbereich, Wertungsgruppe und gegebenenfalls ein vollendetes Mindestalter am Wettkampftag. Klassen teilen sich die Belegung desselben Durchgangs.
- Mehrere Disziplinen können gleichzeitig denselben Standbereich nutzen. Belegt ist die Kombination aus Bereich und Nummer vom Start bis unmittelbar vor Ende. Das gilt auch bei versetzten Zeiten und unterschiedlichen Laufzeiten. Beispiel Siegen laut Meldebogen 12.09.2026: GK-L2 und GK-L3 über 100 m, GK-L4 über 50 m. Ob die 100-m-Disziplinen dieselben Bahnen nutzen, legt der Veranstalter fest.
- Der Vereinsschießwart prüft Meldungen und bildet Mannschaften. Der Landesschießwart gibt den Gesamtstartplan frei. Dann stehen Startkarten bereit und die persönliche PDF-Rechnung wird je Mitglied erzeugt. Eine reine Zeitverschiebung ändert den Rechnungsbetrag nicht.
- Startkarten enthalten Name, Kameradschaft, Start- und Kontrollzeit, Disziplin, Klasse, Mannschaft, Stand, Kontroll- und Serienfelder sowie Platz für Scheibennummern. Einzel- und Sammeldruck siehe Phase 5.
- Die persönliche Rechnung wird per Überweisung bezahlt, Zahlungseingänge werden manuell oder per CSV abgeglichen. Die lokale Rechnung ist getrennt von der offiziellen Bundesrechnung an den Landesschießwart.
- Die Auswertung erfasst Ergebnisse je Start. Einzel- und Mannschaftswertungen entstehen nach Disziplin und Wertungsklasse. Ungeklärte Gleichstände werden zur Prüfung markiert. Interne Wertung, vorläufige Veröffentlichung und endgültige Freigabe sind getrennte Schritte.
- Die Anmeldung im Portal ist die Grundlage für Startlisten und Auswertung. Die offizielle BM-Meldung läuft durch den Landesschießwart im Klub-Programm, dessen Importformat noch unbekannt ist.

## Umsetzungsstand

1. **Kalender:** Jeder Termin hat eigene Konfiguration, PDF-Ausschreibung, Meldungen, Freigabe und Ergebnisse. Beim Kopieren kann derselbe Meisterschaftsverbund gewählt werden. Dann ist eine Disziplin über alle Tage nur einmal pro Person buchbar. Die Datenbank prüft auch gleichzeitige Termine und gemeinsam genutzte Waffen. Meldeschluss und Vereinsprüffrist wirken bis einschließlich Tagesende in Europe/Berlin; die beiden Abgabefristen sind organisatorische Angaben. Im Kalender lassen sich Termine archivieren.
2. **Meldung:** Eigene Meldungen können bis zur Freigabe innerhalb der Frist zurückgezogen werden. Die Vereinsrolle kann stellvertretend melden; der Landesschießwart kann nach dem Meldeschluss bis zur Prüfgrenze nachmelden und Starts derselben Disziplin verschieben. Übergabezeit für geteilte Waffen und Sperrzeiten einzelner Bahnen oder ganzer Bereiche sind konfigurierbar.
3. **Klassen:** Je Klasse lassen sich Startgeld, Einzel- und Teamlimit setzen. Die BM-Tabelle vom Januar 2026 kann für LG, LP, KK, EM, SP-KK, SP-GK, LG-A und KK-A bei übereinstimmenden Klassenbezeichnungen übernommen werden. Nicht eindeutig zuordenbare Klassen manuell prüfen. „Nur mit Nachweis“ schließt eine Klasse von der automatischen Zuweisung aus. Im Wettkampfbüro können begründete Einzelzulassungen und Ergebnisse hinterlegt oder endgültige Ergebnisse einer früheren Meisterschaft übernommen werden.
4. **Mannschaften:** Vorschläge für Dreiergruppen gleicher Kameradschaft, Disziplin und Klasse. Gemischte Teams über „Gemischt“ mit derselben Nummer zuordnen (Schüler I bzw. II, Jungschützen, Junioren, Senioren II; bei KK keine automatische Mischung von Jungschützen oder Junioren). Die Mehrheit bestimmt die Mannschaftsklasse. Bei Teamlimit muss dieselbe Dreiergruppe ein endgültiges gemeinsames Ergebnis nachweisen. Einzelne Nachweise werden nicht addiert. Sonderfälle siehe Phase 4.
5. **Dokumente:** PDFs für einzelne und gesammelte Startkarten, persönliche Musterrechnungen, Vereinsübersichten, Vollstorno und Urkunden. Offene Posten und Zahlungen pro Mitglied oder Verein. Kein direkter Klub-Import.
6. **Ergebnisse:** Erfassung und Rückfragen siehe Phase 6. Live-Anzeige, Einzel- und Mannschaftsranglisten, Gleichstandsprüfung, Fristen und meisterschaftsweiter Abschluss siehe Phase 7. Meisterschaftsweite Urkunden und PDF-Listen siehe Phase 8.
7. **Betrieb:** Siehe [Betriebsdokumentation](BETRIEB.md) für getrennten Mailzugang, Kontoverwaltung, Protokoll und SQLite-Sicherung.

Offen sind die verbindliche Stammdatenquelle, die Abnahme der Regeln und Gebühren, das Klub-Format sowie die interne Git-Zieladresse. Für Freie Pistole bleibt die widersprüchliche Altersgruppe 15–17 bis zur Klärung ohne automatische Zuordnung (§§ 6 und 7.8). Bei Ordonnanz sind die Altersbereiche der Sportordnung hinterlegt; die dazu gedruckten Geburtsjahrgänge in § 6 der BM-Ausschreibung stimmen nicht durchgehend mit diesen Altersbereichen überein.
