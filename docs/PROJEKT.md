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
- Mitglieder wählen Disziplin, Startzeit und Mannschaftswunsch. Eingereichte Meldungen reservieren Plätze vorläufig; Vereinsbestätigung macht sie verbindlich. Offene Reservierungen laufen spätestens zum Ende der Vereinsprüffrist ab.
- Der Vereinsschießwart prüft Meldungen und bildet Mannschaften. Der Landesschießwart gibt den Gesamtstartplan frei. Dann stehen Startkarten bereit und die persönliche PDF-Rechnung wird je Mitglied erzeugt. Eine reine Zeitverschiebung ändert den Rechnungsbetrag nicht.
- Startkarten enthalten Name, Kameradschaft, Start- und Kontrollzeit, Disziplin, Stand und ein Freifeld für Scheibennummern. Einzel- und Sammeldruck sind vorgesehen.
- Die persönliche Rechnung wird per Überweisung bezahlt, Zahlungseingänge werden zunächst manuell abgeglichen. Die lokale Rechnung ist getrennt von der offiziellen Bundesrechnung an den Landesschießwart.
- Admins erfassen die Ergebnisse je Start. Einzel- und Mannschaftswertungen entstehen nach Disziplin und Wertungsklasse. Ungeklärte Gleichstände werden zur Prüfung markiert. Geplant sind interne Live-Wertung, vorläufige Veröffentlichung und endgültige Freigabe.
- Gütersloh: Der lokale Excel-Meldebogen wird aus den geprüften Meldungen erstellt. Die offizielle BM-Meldung läuft durch den Landesschießwart im Klub-Programm, dessen Importformat noch unbekannt ist.

## Ausbaureihenfolge

1. **Startstand:** React und Docker, klickbarer Ablauf vom Meldeentwurf bis zur Startplanfreigabe, druckbare Demo-Startkarten und Abrechnungsvorschau.
2. **Gemeinsame Daten:** API, Datenbank und echte Rollen. Wettkämpfe konfigurieren; Reservierungen samt Fristen und Kapazitätsprüfung auf dem Server durchsetzen.
3. **Druck und Übergabe:** Persönliche Rechnung automatisch erzeugen, Einzel- und Sammeldruck fertigstellen, Excel-Ausgabe an der Gütersloher Vorlage prüfen und die Übergabe an das Klub-Programm fachlich klären.
4. **Auswertung:** Ergebnisse erfassen, Ranglisten und Mannschaftswertungen berechnen sowie Prüfung und Veröffentlichung umsetzen.

Vor dem Einsatz mit Echtdaten sind die Stammdatenquelle, die Qualifikationsprüfung und die Sichtbarkeit der Live-Rangliste zu klären. Der Zugang per Mitgliedsnummer und Geburtsdatum ist gewünscht; ein zusätzlicher Einmalcode ist zur Abstimmung vorgesehen. Die widersprüchliche Altersuntergrenze der Freien Pistole Klasse I in der BM-Ausschreibung 2026 bleibt bis zur fachlichen Klärung von der automatischen Zulassungsprüfung ausgenommen.
