# Vom Wettkampfportal zum eigenständigen Wettkampfsystem

Fortsetzung von `Plan.txt`, Phasen 1–10. Planungsgrundlage: Portalstand `d46f7a5`, [Regelabgleich 2026](REGELABGLEICH-2026.md) und [bisherige Funktionen](PROJEKT.md). Die Saison 2026 dient als Prüffall. Die folgenden Aufgaben sind Abnahmepunkte, auch wenn einzelne Funktionen schon existieren.

## 1. Ziel und Betriebsarten

Ein Mitglied wird einmal erfasst. Aus derselben Anmeldung entstehen Standplan, Mannschaft, Startkarte, Abrechnung, Ergebnis, Urkunde, Archiv und gegebenenfalls der Nachweis für die nächste Meisterschaft. Der Schütze entscheidet für jede nächste Stufe erneut über seine Teilnahme. Vereine müssen keine parallele Meldeliste führen.

Der Portalbetrieb umfasst Landes- und Bundesmeisterschaften. Vereins- und Kreisverbände sind für Mitgliedschaften, Zuständigkeiten und externe Nachweise hinterlegt. Vereins- und Kreismeisterschaften werden nicht als eigene Wettkämpfe im Portal organisiert.

| Betriebsart je Meisterschaft | Verantwortlich für den offiziellen Abschluss | Was funktionieren muss |
|---|---|---|
| Eigenständig | Zuständige Wettkampfleitung im Portal | Vom Anlegen bis zur nächsten Saison ohne installiertes Klub, ohne Excel und ohne Herstellergerät. Auch Papierauswertung genügt. |
| Mit Klub-Pflicht | Zuständige Stelle gemäß Ausschreibung, bei der BM über den Landesschießwart (LSW) und die Bundesstellen | Portal organisiert den Ablauf. Vorgeschriebene Meldungen, Startkarten und Ergebnisverarbeitung erfolgen über Klub. Rückmeldungen werden den vorhandenen Starts zugeordnet. |

Die Ausschreibung bestimmt, welche Betriebsart zulässig ist. Der Veranstalter legt vor der ersten Meldung fest, welches System für Startnummer, Startkarte, Rechnung und endgültiges Ergebnis maßgeblich ist. Eine lokale Freigabe ersetzt keine offizielle Bundesfreigabe. Die eigenständige Nutzung muss auch dann möglich sein, wenn keine Klub-Schnittstelle zur Verfügung steht und der Veranstalter sie nicht benötigt.

**Bedienziel:** Peter erkennt auf der Startseite seine nächste Aufgabe, erledigt sie ohne Schulung und sieht danach eine eindeutige Bestätigung. Jede Rolle sieht zuerst offene Aufgaben, Fristen und Rückfragen. Fachliche Sonderfälle erscheinen erst bei Bedarf.

## 2. Wer macht was?

| Rolle | Aufgabe und Übergabe |
|---|---|
| Mitglied | Eigene Daten prüfen, Disziplinen und Termin wählen, Mannschaftswunsch, gemeinsame Waffe und Königsschießen angeben, abschicken. Später Karte, Zahlung, Ergebnis und nächste Startberechtigung sehen. |
| Vereinsschießwart | Stellvertretend melden, Nachweise prüfen, Rückfragen stellen, Mannschaften bilden, Vereinsmeldung bestätigen und Startpläne verteilen. |
| Kreisschießwart | Bei Bedarf Zugehörigkeiten, Kreismannschaften und externe Vorwettkampf-Nachweise für die Landesmeisterschaft bestätigen. |
| Landes- bzw. Bundeswettkampfleitung | Ausschreiben, Ausnahmen entscheiden, Starts einteilen, freigeben, offizielle Übergaben und Abschluss verantworten. Bei der BM bleiben die Zuständigkeiten der Bundesstellen maßgeblich. |
| Geschäftsstelle und Kasse | Meldestand abgleichen, abrechnen, Zahlungen und Erstattungen bearbeiten; keine Änderung sportlicher Ergebnisse. |
| Waffenkontrolle und Standaufsicht | Vor Ort prüfen, Karte kennzeichnen, Scheiben ausgeben, zurücknehmen und mit der Karte übergeben. Papier genügt. |
| Auswertung und Büro | Scheiben auswerten, Ergebnisse übertragen oder Gerätewerte prüfen, Unklarheiten zurückgeben. |
| Schiedsgericht und Ergebnisprüfung | Proteste entscheiden, Gleichstände und Korrekturen dokumentieren. Betroffene entscheiden nicht über den eigenen Fall. |
| Verwaltung | Benutzer, Zuständigkeiten, Stammdaten, Betrieb, Sicherung und Wiederherstellung. |

Ein Mensch kann mehrere Aufgaben haben. Berechtigungen gelten jeweils für die zugewiesene Organisation, Meisterschaft und Tätigkeit. Neue Zuständigkeiten zuerst fachlich festlegen, dann im Portal zuweisen.

## 3. Ablauf im Portal

1. **Vorbereiten:** Saison → Verbandsebene → Meisterschaft → Tage, Orte und Standbereiche → Ausschreibung und Regeln prüfen → zur Anmeldung öffnen.
2. **Anmelden:** Mitglied oder Verein → Entwurf → Berechtigung und Zeiten prüfen → absenden → Vereinsprüfung → bei Bedarf Rückfrage und erneute Abgabe.
3. **Planen:** Mannschaften und Nachweise prüfen → Meldung übernehmen → Standplan festlegen → gegebenenfalls Klub-Abgleich → gültige Karten, Pläne und Abrechnung bereitstellen.
4. **Durchführen:** Ankunft → Kontrolle → Stand → Rückgabe → Auswertung → Erfassung → vorläufiges Ergebnis. Nichtantritt, Abbruch, Disqualifikation und Rückfrage sind eigene Fälle.
5. **Abschließen:** Offene Starts klären → Gleichstände und Proteste bearbeiten → Nachweise versenden → Korrekturzeitraum beachten → verbindlich abschließen → Urkunden, Archiv und Qualifikation bereitstellen.

Meldestatus, sportliche Wertung, Zahlung und offizielle Übermittlung werden getrennt geführt. Ein offener privater Rechnungsbetrag macht einen Start nicht automatisch ungültig. Eine Rückfrage zeigt immer, wer sie bearbeiten muss und welcher Schritt bis dahin gesperrt ist.

## 4. Umsetzung und Abnahme

### Phase 11 – Ausschreibungen und verbindliche Regeln

**Stand 20.12.2026:** [Technische Regelprüfung und Prüffälle](PROJEKT.md#phase-11--regelprüfung). Fachliche Abnahme der Vorlagen durch die Wettkampfleitung steht aus.

- [ ] Sportordnung, aktuelle Ausschreibung und Verbandsentscheidungen je Saison und Ebene hinterlegen. Je Regel Fundstelle, Geltungsbereich, Stand und verantwortliche Freigabe dokumentieren.
- [ ] Für LM und BM 2026 je eine geprüfte Vorlage erstellen. Disziplin, Anschlag, Klasse, Geschlecht, Altersstichtag, Nachweise, Schusszahl, Zeit, Scheiben, Wertung, Gebühren und Qualifikationsweg vergleichen.
- [x] Abweichungen sichtbar machen. Ungeklärte Fälle nur im betroffenen Bereich sperren und mit Begründung zur Entscheidung vorlegen. Keine stillen Annahmen bei widersprüchlichen Jahrgängen oder Fristen.
- [x] Vor Veröffentlichung eine verständliche Übersicht der geltenden Regeln erzeugen. Spätere Änderungen mit betroffenen Starts, Benachrichtigung und erneuter Prüfung dokumentieren. Altbestände erhalten.

**Abnahme:** Die Wettkampfleitung kann für einen konkreten Teilnehmer erklären, warum er starten darf, welches Programm gilt und wo die Regel steht. Eine neue Saison verändert kein Vorjahresergebnis.

### Phase 12 – Verbandsstruktur und Mitglieder

- [x] Kameradschaft → Kreis → Land → Bund einschließlich kreisfreier Vereine, Wechseln und zeitlich gültiger Zugehörigkeiten abbilden.
- [x] CSV-Mitgliederquelle mit Vorschau, Dublettenprüfung und Aktualisierung nach Mitgliedsnummer und Geburtsdatum. Austritte separat erfassen; vorhandene Starts und Ergebnisse bleiben der Mitgliedsnummer zugeordnet.
- [x] Vereinsschießwart und Vertretung als getrennte Konten derselben Kameradschaft berechtigen; Rollenwechsel und Fremdvereinzugriff prüfen. Rückkontakt für den Startplan je Tag mit Name, Telefon und E-Mail pflegen.
- [x] Neue LM-/BM-Saison aus Vorlage anlegen; keine alten Meldungen, Rechnungen oder Regelentscheidungen übernehmen.
- [x] BM-Anmeldung auf Disziplinen beschränken, in denen ein endgültiges, gültiges LM-Ergebnis und ein Qualifikationsnachweis vorliegen. Peter meldet sich selbst an.

**Noch offen:** Verbindliche Mitgliederquelle, Bestätigung der Zuständigkeiten für den Echtbetrieb und ggf. getrennte Berechtigungen für Landes- und Bundeswettkampfleitung. Das Portal prüft Qualifikationen derzeit auf Basis einer zugeordneten LM-Serie je BM. Vorläufige Ergebnisse und der externe Qualifikationsweg zur LM bleiben Teil von Phase 14.

**Abnahme:** Ein Mitglied wechselt den Verein. Alte Urkunden bleiben korrekt, neue Meldungen erreichen den richtigen Verein. Eine kreisfreie Kameradschaft kann ihren zulässigen Qualifikationsweg nutzen.

### Phase 13 – Meisterschaft und Standplanung

- [x] Pro Disziplin eine Kurzfassung zu Sportgerät, Scheibe, Entfernung und Ablauf sowie einen aufklappbaren Originalauszug mit Fundstelle anbieten. Die 22 LM- und 26 BM-Vorlagen von 2026 sind hinterlegt. Eigene oder neuere Wettkämpfe können eigene Texte pflegen.
- [ ] Mehrere Tage und Orte gemeinsam werten. Physische Stände, Entfernungen, Ausstattungen, Sperrzeiten, Pausen, Wechselzeiten und Kapazitäten pflegen.
- [x] Dauer je Disziplin und Klasse, Kontrollzeit sowie Wegezeiten je Verbindung berücksichtigen. Gemeinsame Waffen gegen Start- und Kontrollzeiten prüfen.
- [ ] Meldeschluss, Vereinsprüfung, Weiterleitung und Nachmeldungen trennen. Widersprüchliche Fristen vor Veröffentlichung anzeigen.
- [x] Volle Durchgänge, Warteliste, Verschiebungen, Ausfall eines Standes und endgültige Tagesabsage mit Ersatzvorschlägen, Nachrichten und aktualisierten Unterlagen abwickeln.

**Technischer Zwischenstand:** Das Wettkampfbüro vergibt freie Wartelistenplätze je Tag und Disziplin in der Reihenfolge der Vormerkungen. Bei einem Ausfall werden passende Plätze an veröffentlichten Terminen derselben Meisterschaft vorgeschlagen. Startnummer und ausgestellte Rechnung bleiben erhalten, die neu ausgestellte Karte trägt eine höhere Versionsnummer. Bei einer endgültigen Tagesabsage entfallen die übrigen Starts. Gutschriften werden pro betroffener Originalrechnung ausgestellt; tatsächlich ausgeführte Rückzahlungen werden in der Kasse erfasst. Wegezeiten lassen sich für einzelne Verbindungen und Durchgangsdauern je Klasse festlegen.

**Noch offen:** Gemeinsame Sperrung desselben physischen Standes in mehreren parallel geführten Plänen, Vorgehen für bereits begonnene Starts, Ausstattung je Standbereich und fachliche Abnahme der Fristen. Die tatsächlichen Wegezeiten und der Austausch alter Papierkarten sind vor Ort zu prüfen.

**Abnahme:** Zwei Disziplinen teilen denselben Standbereich. Gleichzeitige Buchungen belegen jede Bahn höchstens einmal. Ein Ausfall zeigt alle Betroffenen; nach Umplanung gibt es keine veraltete gültige Karte.

### Phase 14 – Vollständige digitale Meldung und Qualifikation

- [x] Beide Meldebögen feldweise abgleichen: Verband, Kreis, Kameradschaft, Rückkontakt, Mitgliedsnummer, Name, Jahrgang, Klasse, Disziplin, Anschlag, Tag, Mannschaft und Waffenanzahl je Disziplin. Herkunft und Pflicht in [REGELABGLEICH-2026.md](REGELABGLEICH-2026.md) festhalten.
- [x] Tatsächliche Waffenanzahl von der Zahl der Starts unterscheiden. Gemeinsam genutzte Waffen vereinsbezogen erfassen, ohne unnötige Waffendaten zu verlangen.
- [ ] Vier einfache Schritte: „Was möchtest du schießen?“ → „Wann und wo?“ → „Mannschaft und gemeinsame Waffe“ → „Prüfen und abschicken“. Königsschießen einmal anbieten. Entwurf, Vertretung, Rückfrage und Rücknahme unterstützen.
- [ ] Teilnahme am Vorwettkampf, Einzelgrenze, Mannschaftsgrenze und Sonderzulassung getrennt prüfen. Kein Ringlimit bedeutet nicht automatisch freie Teilnahme.
- [ ] Externe Vorwettkampf-Nachweise für die LM mit erlaubten Abkürzungen abdecken; kreisfreie Kameradschaften berücksichtigen. Vorläufige LM-Einzelwerte nur nach ausdrücklicher Freigabe für die BM verwenden; bei Änderungen abhängige Meldungen erneut prüfen und Betroffene informieren.

**Technischer Stand:** Die LM kann Teilnahmenachweise je Person und Disziplin verpflichtend machen. Reguläre Nachweise unterscheiden Kreis- und kreisfreie Vereinsmeisterschaft. Verkürzte Wege brauchen eine ausdrücklich bestätigte Entscheidung. Die BM akzeptiert ausdrücklich freigegebene vorläufige LM-Einzelwerte in derselben Disziplin und mit passendem Wertungsprogramm. Korrektur oder Rücknahme sperrt die abhängige Freigabe, solange kein gültiger Nachweis vorliegt; der Start bleibt zugeordnet und Betroffene erhalten Portalhinweis und im Mailbetrieb eine Nachricht. Königsschießen kann als einmaliger Wunsch je Meisterschaft aktiviert werden. Rückkontakt und tatsächliche Stückzahl je Disziplin sind tagesbezogen erfassbar.

**Noch offen:** Fachliche Bestätigung der zulässigen verkürzten Wege und Zuständigkeiten; externe LM-Mannschaftsnachweise mit konkreter Besetzung, endgültige Freigabe der Feldpflichten für die offizielle Übergabe sowie die Abnahme mit Peter. Der Teilnahmewunsch für das Königsschießen ist noch keine eigene Standplanung, Ergebnisverarbeitung oder Klub-Übergabe.

**Abnahme:** Für Gütersloh und Siegen lassen sich alle verlangten Angaben aus dem Portal nachvollziehen. Peter meldet sich selbst an, ein Vereinswart meldet ein zweites Mitglied stellvertretend. Die nächste Meisterschaft wird angeboten, aber nicht automatisch gebucht.

### Phase 15 – Mannschaften und Ausnahmen

- [ ] Dreiergruppen über mehrere Tage, gemischte Mannschaften, Mehrheitsklasse, Kreisverbandsmannschaften und zulässige Auffüllungen prüfen.
- [ ] Stammklassenvorrang, Anschlag, Behinderungs- und Jugendklassen sowie KK-Dreistellungskampf und zulässige Zweitstarts nach genehmigter Regel behandeln. Einzel- und Mannschaftswertung getrennt ausweisen.
- [ ] Mannschaftsqualifikation der konkreten Besetzung prüfen. Ersatz mit Begründung und Bestätigung vor dem ersten Schuss der Mannschaft; Papierzeitpunkt berücksichtigen.
- [ ] Pro Mannschaft verständlich anzeigen: „vollständig“, „eine Person fehlt“ oder konkrete Ursache und zulässige Lösung.

**Abnahme:** Zulässiger KK-Zweitstart funktioniert, sonstige Doppelmeldung bleibt gesperrt. Ersatz vor dem ersten Schuss ist nachvollziehbar, danach gesperrt. Keine unvollständige Mannschaft erhält eine Platzierung.

### Phase 16 – Freigabe, Dokumente und Klub-Übergabe

- [ ] **Sofort parallel zu Phase 11 anfragen:** eingesetzte Klub-Version, zugelassene Import- und Exportwege, anonymisierte Muster für Meldung, Mannschaft, Karte und Ergebnis sowie Testzugang und Ansprechpartner.
- [ ] Freigegebenen Meldestand mit Versionsnummer festhalten. Vorschau je Empfänger mit Personen, Starts, Mannschaften, Klassen, Summen, Frist und offenen Fehlern erstellen.
- [ ] Feldzuordnung zwischen Portal und Klub dokumentieren. Portal-Startnummer und offizielle Nummer getrennt speichern. Unklare Zuordnung niemals nur über Namen auflösen.
- [ ] Ausgehende Meldung, Empfang, Ablehnung, Korrekturlieferung und Rückübernahme protokollieren. Wiederholte Übernahme erzeugt weder Doppelstarts noch doppelte Rechnungen.
- [ ] Im eigenständigen Betrieb Karten, Standlisten, Kontrolllisten und Vereinspläne direkt erzeugen. Bei Klub-Pflicht offizielle Karten einbinden und Scannerzuordnung prüfen; Hilfsbelege eindeutig kennzeichnen.
- [ ] Ohne bestätigten Importweg eine vollständige Kontrollübersicht für die zuständige Stelle bereitstellen. Manuellen Aufwand dokumentieren. Einen automatischen Datenaustausch erst nach echtem Rundlauf als fertig kennzeichnen.

**Abnahme:** Dieselbe Meisterschaft läuft einmal ohne Klub und einmal mit Testübergabe. Anzahl, Zuordnung und Werte aller Starts und Mannschaften stimmen nach Rückübernahme überein. Eine geänderte Startnummer und ein abgelehnter Datensatz werden korrekt bearbeitet.

### Phase 17 – Gebühren und Kasse

- [ ] Zahlungspflichtigen je Ausschreibung festlegen: Mitglied oder Kameradschaft. Sammelabrechnung mit Einzelaufstellung, persönliche Kostenübersicht und getrennten Bundesanteil abbilden. Dieselbe Forderung nur einmal erheben.
- [ ] Gebühren je Start, Sonderklasse und kostenfreie Teilnahme prüfen. Rechnungsaussteller, Nummernkreis, Zahlungsweg, Fälligkeit, Steuerangaben und Bankdaten vor Echtbetrieb bestätigen.
- [ ] Überweisung und Kontoauszug abgleichen. Falls Vereinseinzug verlangt wird, Mandate, Einzugsdatei und Rücklastschriften mit der Kasse festlegen und testen.
- [ ] Nichtantritt, begründete Erstattung, Absage, Teilzahlung, Mahnung und Storno mit Belegen durchspielen. Offizielle Zahlungsentscheidung gesondert dokumentieren.

**Abnahme:** Die Summe aller abrechenbaren Starts stimmt mit Forderungen, Zahlungen, Gutschriften und offenen Posten überein. Ein erneuter Bankimport bucht nichts doppelt.

### Phase 18 – Wettkampftag vor Ort

- [ ] Vorab druckbares Tagespaket je Ort: Übersicht, Startkarten, Standlisten, Kontrollhinweise, Scheibenbedarf, Ersatzformulare, Übergabe- und Notfalllisten.
- [ ] Ankunft, fehlende Karte, Nachdruck und Nichtantritt regeln. Waffenkontrolle gemäß Ausschreibung, blaues Schießbuch, erforderliche Jugendnachweise und Aufsicht, Aufkleber und örtlicher Kartenstempel unterscheiden.
- [ ] Standaufsicht prüft Freigabe, trägt Scheibennummern ein, gibt Scheiben aus und nimmt sie mit der Karte zurück. Fehlende, doppelte oder beschädigte Scheiben zur Klärung geben.
- [ ] Auswerter tragen Serien und Summe handschriftlich ein. Büro scannt die Karte, vergleicht Identität und Werte und erfasst. Kontrollstellen brauchen weder Smartphone noch PC.
- [ ] Laufend zeigen: erwartet, nicht angetreten, noch am Stand bzw. Übergabe ausstehend, im Büro, Rückfrage, fertig. Bei reinem Papierbetrieb nur tatsächlich bestätigte Zustände anzeigen.

**Abnahme:** Helfer führen einen kompletten Papierdurchgang einschließlich Nachdruck, fehlendem Stempel, Scheibendublette und Rückfrage mit echten Karten und USB-Scanner durch. Jede Karte ist am Ende zugeordnet.

### Phase 19 – Wertung, Technik und Königsschießen

- [ ] Ganzring-, Zehntel- und kombinierte Wertung je Ausschreibung. LM-Prüffall: LG, LG-A und KK-A bei gleichen 298–300 Ringen anhand der letzten zehn Schüsse in Zehnteln vergleichen, Gesamtringe unverändert lassen. Fehlende Zusatzwerte anfordern.
- [ ] Serien, Einzelschüsse, Positionen, Gleichstände und Mannschaftsdifferenz mit unabhängig berechneten Beispielen prüfen. Keine Teiler oder Zehntel aus Ganzringen erfinden.
- [ ] Papier, Auswertemaschine und elektronische Anlage gemeinsam verarbeiten. Je realem Gerät Modell, Softwareversion, Beispieldatei, Einzelwerte, Zuordnung und Wiederholungsimport testen.
- [ ] Königsschießen einmal pro Person über alle Tage, auch für reine Pistolenteilnehmer. Eigene Scheibennummer und Zuordnung, getrennte LM-Teilerwertung für Jugend, Damen und Herren, BM-Weitergabe mit Startnummer und Landesverband.
- [ ] Kontrollierte Korrektur, Bearbeitungssperre an mehreren PCs, Gerätefehler, unlesbarer QR-Code und manuelle Suche prüfen.

**Abnahme:** Zwei Ergebnisse mit 299 Ringen werden korrekt gereiht. Papier- und Gerätewerte ergeben dieselbe Rangliste. Eine Person mit drei Starts erhält höchstens einen Königsschuss.

### Phase 20 – Ergebnisse, Proteste und Abschluss

- [ ] Persönliche Ergebnisse und vereinsübergreifende Live-Listen mit Filtern, sichtbarem Stand und Kennzeichnung „vorläufig“. Alle Orte und Tage gemeinsam werten.
- [ ] Korrekturanzeige und förmlichen Protest trennen. Eingang, Frist, Zeugen, Gebühr, neutrales Schiedsgericht, Entscheidung, Rückzahlung und gegebenenfalls Berufung dokumentieren.
- [ ] BM-Versandliste: Karten nach Disziplinen, erforderliche Scheiben bzw. Ausdrucke für 198–200, 298–300 und EM 598–600 sowie weitere Anforderungen. Versand, Empfang und Aufbewahrung nachweisen.
- [ ] Fristbeginn an die richtige Veröffentlichung binden: BM-Korrekturen zwei Wochen ab offizieller vorläufiger Veröffentlichung, Scheibenaufbewahrung drei Wochen ab erster Ergebnisliste. Keine Fristauslösung durch lokale Live-Anzeige.
- [ ] Offene Starts, Gleichstände, Proteste und fehlende Rückmeldungen vor Abschluss anzeigen. Lokalen Zwischenabschluss von endgültiger Bundesveröffentlichung trennen. Letztere gegen nachträgliche Änderung sperren.
- [ ] Einzel-, Mannschafts- und Königslisten, Ehrungslisten, Urkunden, Archiv, Qualifikationsnachweise und Versand an die nächste Ebene erzeugen.

**Abnahme:** Ein Protest betrifft die Plätze 1–3. Nach Entscheidung stimmen Ergebnislisten, Urkunden und Qualifikationen überein. Ein unbeteiligter Wettbewerb bleibt nutzbar. Die offizielle Endfassung ist unveränderlich.

### Phase 21 – Betrieb, Ausfall und Jahreswechsel

**Technischer Stand:** Das [Serverprofil](BETRIEB.md) und die Rücksicherung wurden isoliert geprüft. Kontoaktivierung, Vereinsfreigabe, Wiederzugang und der E-Mail-Ausgang für Wettkampfbenachrichtigungen sind umgesetzt. Produktive Stammdaten, Domain, SMTP-Konto und externe Sicherung bleiben einzurichten. Automatische Frist- und Terminerinnerungen sind noch offen.

- [ ] Produktivserver, Domain, HTTPS, E-Mail, sichere Anmeldung, Wiederzugang, Benutzerverwaltung und Verantwortliche einrichten. Demo- und Echtdaten getrennt halten.
- [ ] Veröffentlichung, Widerruf, Zugriffsrechte, Aufbewahrung und Löschung je Datenart abstimmen. Persönliche Unterlagen nur berechtigt anzeigen.
- [ ] Internet an beiden Orten testen. Bei Ausfall Papierbetrieb und kontrollierte Nacherfassung vorsehen. Ist digitaler Weiterbetrieb erforderlich, lokalen Server mit eindeutigem Schreibrecht je Standort, geprüfter Rückübernahme und Konfliktliste einrichten.
- [ ] Externe Sicherung einschließlich Dokumenten auf frischem System wiederherstellen. Wiederanlaufzeit und möglichen Datenverlust messen und mit Veranstalter abstimmen.
- [ ] Bestehende Daten probeweise übernehmen, Summen und Dokumente vergleichen, Rückweg testen. Historische Regelstände und Ergebnisse im Archiv erhalten.

**Abnahme:** Internet fällt während der Auswertung aus. Der Wettkampf läuft nach Notfallanleitung weiter. Nach Rückkehr ist jeder Start genau einmal vorhanden. Ein Jahreswechsel verändert keine alten Karten, Rechnungen oder Platzierungen.

### Phase 22 – Generalprobe und Einführung

**Technischer Stand:** Das [bebilderte Handbuch](../public/hilfe/index.html) ist im Portal erreichbar. Unter **Hilfe → Fehler melden** können Teilnehmende und Helfer Rückmeldungen mit Seiten- und Terminkontext hinterlassen. Die Bedienprobe mit Peter und der Vereinsvertretung sowie die reale Vor-Ort-Abnahme stehen noch aus.

- [ ] **Fachprobe:** Von der Wettkampfleitung unabhängig erstellte Sollwerte für Klassen, Berechtigungen, Gebühren, Platzierungen und Qualifikationen gegen das Portal prüfen.
- [ ] **Bedienprobe:** Peter meldet sich ohne Hilfe an, ändert einen Entwurf, findet Karte und Ergebnis. Ein unerfahrener Helfer übernimmt eine Karte und klärt einen Fehler. Stolperstellen beheben und erneut testen.
- [ ] **Vor-Ort-Probe:** Echte Drucker, A5-Karten, Kontrollstempel, Scanner, Anlagen und Helfer in Gütersloh und Siegen. [Bestehendes Protokoll](GENERALPROBE.md) um die Prüffälle dieses Plans ergänzen.
- [ ] **Lastprobe:** 20 Kameradschaften, 500 Mitglieder, 250 Teilnehmer, 600 Starts, 60 Mannschaften, sechs Tage, fünf Auswertungsplätze und 100 gleichzeitige Ergebnisbetrachter. Buchungs-, Geräte- und Netzausfälle einschließen.
- [ ] **Pilot:** Eine überschaubare Meisterschaft mit eindeutig festgelegtem offiziellem Verfahren durchführen. Ergebnisse, Gebühren und Teilnehmerzahlen unabhängig abgleichen. Abweichungen mit Verantwortlichem und Termin erfassen.
- [ ] **Freigabe je Betriebsart:** Wettkampfleitung, Auswertung, Kasse und Betrieb bestätigen ihren Bereich. Hilfeseiten, einseitige Stationsanleitungen, Kontakte und Rückfallverfahren bereitstellen. Erst dann auf weitere Ebenen ausrollen.

**Abnahme:** Eine vollständige Saison vom ersten Mitglied bis zur Folgemeisterschaft ist nachvollziehbar. Keine ungeklärte Abweichung bei Startberechtigung, Platzierung, Abrechnung oder Datenübernahme. Für jede eingesetzte Betriebsart liegt ein eigenes Prüfprotokoll vor.

## 5. Reihenfolge und offene Entscheidungen

| Zeitpunkt | Entscheidung oder Lieferung | Zuständig |
|---|---|---|
| Sofort | Aktuelle Regelstände, Sonderfälle, vorläufige LM-Nachweise und widersprüchliche BM-Fristen klären | LSW und Sportausschuss |
| Parallel ab Beginn | Klub-Muster und Version, Kontaktdaten der zuständigen Stelle, Genehmigung der Karten und Übergabewege | LSW und Bundes-Datenverarbeitung |
| Vor erster Meldung | Pilotmeisterschaft, Mitgliederdatenquelle, Kostenpflicht und Abrechnungsweg, Veröffentlichung und Rückkontakt festlegen | Veranstalter, Geschäftsstelle, Kasse |
| Vor Planfreigabe | Reale Kontroll- und Wegezeiten bei geteilter Waffe, Vergabe der Scheibennummern, Geräte und Internet prüfen | Leitung und Helfer vor Ort |
| Vor Echtbetrieb | Domain, Mail, Datensicherung, Datenschutz, Verantwortliche, Wiederanlauf und Support verbindlich festlegen | Betreiber und Verband |

**Erstes nutzbares Zwischenziel:** Eine Kameradschaft meldet drei Personen als Mannschaft sowie eine weitere Person einzeln zur LM. Die Meldung umfasst zwei Orte, eine geteilte Waffe und einen fehlenden Nachweis. Nach Klärung entstehen ohne erneute Dateneingabe die vollständige Vereinsmeldung, ein konfliktfreier Plan und die Kostenübersicht. Danach denselben Bestand bis zu Ergebnissen und BM-Anmeldung weiterverwenden.

**Arbeitsregel für jede Phase:** Bestehende Funktionen zuerst gegen die Prüffälle testen, dann Lücken schließen. Zu jeder Abnahme Datum, Programmstand, Regelstand, Prüfer, Soll/Ist und offene Punkte festhalten. „Im Portal umgesetzt“, „mit echten Geräten geprüft“ und „vom Verband freigegeben“ getrennt ausweisen.
