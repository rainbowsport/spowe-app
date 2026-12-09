# 7 Datenschutz

Übersicht für OK und Vorstand, als Grundlage für die Datenschutzerklärung auf rainbowsport.ch (Schweizer DSG,
für Gäste aus der EU zusätzlich DSGVO). Keine Rechtsberatung; die Formulierung der Erklärung und der AGB
sollte jemand mit Fachkenntnis prüfen.

## Grundsätze der App

- **Nur was es braucht:** Daten kommen aus dem Eventfrog-Ticket oder werden freiwillig in der App ergänzt.
- **Rollen statt Vollzugriff:** Jede Person sieht nur, was sie für ihre Aufgabe braucht; technisch durchgesetzt in der
  Datenbank (Row Level Security), nicht nur in der Oberfläche.
- **Freiwilligkeit:** «Wer ist dabei» ist standardmässig aus; Pronomen, Foto, Social-Kontakte, Crew-Mithilfe sind freiwillig.
- **Löschfristen** sind automatisiert.
- **Speicherort:** Datenbank, Login und Fotos in der EU (Supabase, Frankfurt).

## Welche Daten, wer sieht sie, wie lange

| Daten | Herkunft | Sichtbar für | Löschung |
| --- | --- | --- | --- |
| Name, E-Mail, Ticket, Kategorie | Eventfrog | die Person; OK, Hospitality; Name auch Talents (eigene Lektionen), Captains (eigene Schichten), Check-in-Desk | Jahreswechsel (siehe 6 Betrieb) |
| Anzeigename, Pronomen | App | alle Teamrollen, auf dem Badge | Jahreswechsel |
| Handynummer | App (Pre-Check-in) | niemand in der App; nur für den SMS-Versand | Jahreswechsel |
| Anreise, Ankunft, Abreise | App | Hospitality, OK | Jahreswechsel |
| **Ernährung, Allergien, Unterstützungsbedarf** (Gesundheitsdaten) | Eventfrog-Formular, App | nur Hospitality (und als Liste die Küche) | **14 Tage nach dem Weekend**, inkl. Änderungsprotokoll |
| Einwilligungen (Fotos, Dankesmail, Probetraining, SMS) | App | OK | als Nachweis bis zum Jahreswechsel |
| Zimmerwunsch, Zimmer | Eventfrog, Hospitality | Hospitality, Check-in-Desk; **nicht** die Gäste selbst | Jahreswechsel |
| Buchungen, Anwesenheit | App | die Person; Talent der Lektion (Anzeigename, Pronomen); Programme | Jahreswechsel |
| Crew-Schichten, Credits | App | die Person; Captain; Bar (nur Guthaben) | Jahreswechsel |
| «Wer ist dabei»-Profil, Foto, Winken | App, freiwillig | nur eingeloggte Personen mit Ticket, nur wenn eingeschaltet | **30 Tage nach dem Weekend**, ausser «behalten» |
| Meldungen zu Profilen | App | OK | 30 Tage nach dem Weekend (erledigte) |
| Feedback | App, auf Wunsch anonym | OK, Programme | Jahreswechsel |
| Versandprotokoll Mail/SMS | System | OK (technisch) | Jahreswechsel |
| Login (E-Mail, Zeitpunkte) | Supabase Auth | niemand in der App | mit der Person |

Der Kalender-Link enthält nur Termine der Person, nie Zimmer oder Namen anderer, und lässt sich in der App erneuern.

## Auftragsbearbeiter und Dienste

| Dienst | Zweck | Daten | Ort |
| --- | --- | --- | --- |
| Eventfrog (Schweiz) | Tickets, Zahlung | Ticketdaten, Formular | gemäss Eventfrog |
| Supabase | Datenbank, Login, Funktionen, Fotos | alle App-Daten | EU (Frankfurt); Anbieter mit Sitz in den USA |
| Cloudflare | Auslieferung der Web-App, Zugangsschutz Test | technische Zugriffsdaten (IP, Zeit); keine App-Daten | weltweit |
| Microsoft 365 | Versand der Mails | Name, E-Mail, Mailinhalt | gemäss Tenant von Rainbow Sport Zürich |
| eCall (Schweiz) | Versand der SMS | Handynummer, SMS-Text | Schweiz |
| GitHub | Quellcode | **keine** Personendaten | USA |

Mit Supabase und Cloudflare gibt es Standard-Auftragsverarbeitungsverträge (DPA) im Konto; im Dashboard annehmen und ablegen.

## Was in Datenschutzerklärung und AGB gehört

- Zweck der App und die Liste der Daten oben (zusammengefasst).
- Gesundheitsdaten: nur für Verpflegung und Unterstützung, nur Hospitality und Küche, Löschung 14 Tage nach dem Weekend.
- **SMS:** Mit der Teilnahme willigt man ein, am Weekend dringende SMS zu erhalten (Platz frei, Absage, Schicht,
  Notfall). In der App jederzeit abschaltbar, ausser Notfallmeldungen. Vorschlag für die AGB:

  > «Für dringende Mitteilungen während des Sportweekends (z. B. frei gewordene Plätze, Programmänderungen,
  > Notfälle) kann Rainbow Sport Zürich die im Pre-Check-in angegebene Handynummer per SMS kontaktieren. Der Empfang
  > lässt sich in der App ausschalten; Notfallmeldungen sind davon ausgenommen.»

- Fotos: Einwilligung im Pre-Check-in, jederzeit änderbar.
- «Wer ist dabei»: freiwillig, nur für Teilnehmende sichtbar, Löschung nach 30 Tagen.
- Auftragsbearbeiter (Tabelle oben) und Speicherort EU.
- Auskunft und Löschung auf Anfrage an sportweekend@rainbowsport.ch.

## Bei Anfragen

- **Auskunft:** In Supabase per SQL alle Zeilen zur `person_id` exportieren (Claude kann dafür eine Abfrage schreiben).
- **Löschung vor dem Weekend:** Ticket in Eventfrog stornieren; danach die Person in Supabase löschen
  (`delete from person where id = …`). Die meisten abhängigen Daten werden mitgelöscht. Hat die Person Credits oder ist sie
  als bearbeitende Person eingetragen (z. B. hat sie als Captain Einsätze bestätigt), verweigert die Datenbank das
  Löschen; dann Claude um ein passendes Löschskript bitten.
- **Vorfall** (z. B. Key geleakt): Key sofort sperren und ersetzen, Logs sichern, Vorstand informieren; bei Risiko für
  Betroffene Meldung an den EDÖB prüfen.
