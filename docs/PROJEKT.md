# Projekt: Kyffhäuser Wettkampfportal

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
- Startkarten enthalten Name, Kameradschaft, Start- und Kontrollzeit, Disziplin, Stand und ein Freifeld für Scheibennummern. Einzel- und Sammeldruck sind vorgesehen.
- Die persönliche Rechnung wird per Überweisung bezahlt, Zahlungseingänge werden zunächst manuell abgeglichen. Die lokale Rechnung ist getrennt von der offiziellen Bundesrechnung an den Landesschießwart.
- Admins erfassen die Ergebnisse je Start. Einzel- und Mannschaftswertungen entstehen nach Disziplin und Wertungsklasse. Ungeklärte Gleichstände werden zur Prüfung markiert. Geplant sind interne Live-Wertung, vorläufige Veröffentlichung und endgültige Freigabe.
- Gütersloh: Der lokale Excel-Meldebogen wird aus den geprüften Meldungen erstellt. Die offizielle BM-Meldung läuft durch den Landesschießwart im Klub-Programm, dessen Importformat noch unbekannt ist.

## Ausbaureihenfolge

1. **Startstand:** React und Docker, Standkacheln, Testlogin mit CSV-Mitgliederimport, Konfiguration von Wettkampf und Rechnungsdaten, Freigabe und druckbare Musterrechnung. Die Vorschau unterstützt einen konfigurierbaren Wettkampftag.
2. **Gemeinsame Daten:** SQLite, serverseitige Testanmeldung und getrennte Rollen, gemeinsame Belegung und atomare Reservierung beim Einreichen sind vorhanden. Als Nächstes folgen sicherer Zugang für Echtdaten, Reservierungsfristen und mehrere Wettkampftage.
3. **Druck und Übergabe:** Verbindlichen Rechnungsnummernkreis, steuerliche Behandlung und Versand mit dem Aussteller klären. Persönliche Rechnung serverseitig erzeugen, Einzel- und Sammeldruck fertigstellen, Excel-Ausgabe an der Gütersloher Vorlage prüfen und die Übergabe an das Klub-Programm fachlich klären.
4. **Auswertung:** Ergebnisse erfassen, Ranglisten und Mannschaftswertungen berechnen sowie Prüfung und Veröffentlichung umsetzen.

Vor dem Einsatz mit Echtdaten sind die Stammdatenquelle, die Qualifikationsprüfung und die Sichtbarkeit der Live-Rangliste zu klären. Der Zugang per Mitgliedsnummer und Geburtsdatum ist gewünscht; ein zusätzlicher Einmalcode ist zur Abstimmung vorgesehen. Sonderwertungen mit erforderlichem Nachweis (z. B. Beh I/II), abweichende Mannschaftsklassen und Ausnahmezulassungen werden noch nicht automatisch zugeteilt. Für Freie Pistole bleibt die widersprüchliche Altersgruppe 15–17 bis zur Klärung ohne automatische Zuordnung (§§ 6 und 7.8). Bei Ordonnanz sind die Altersbereiche der Sportordnung hinterlegt; die dazu gedruckten Geburtsjahrgänge in § 6 der BM-Ausschreibung stimmen nicht durchgehend mit diesen Altersbereichen überein.
