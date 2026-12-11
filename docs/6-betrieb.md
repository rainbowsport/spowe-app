# 6 Betrieb

Erste Anlaufstelle bei Problemen ist **OK → Übersicht**: letzter Sync, Mails und SMS mit Fehler, Klärungen.
Technische Details: Supabase → *Edge Functions → (Function) → Logs*, und `select * from cron.job_run_details order by start_time desc limit 50;`.

## Jahresablauf

| Wann | Was | Wer |
| --- | --- | --- |
| Januar–März | Ticketkategorien und Formular in Eventfrog; Kategorien in der App eintragen; Talents einladen | OK, Programme |
| ab Ticketverkauf | `willkommen_aktiv` einschalten; Klärungen wöchentlich anschauen | OK, Hospitality |
| Frühling | Angebote der Talents prüfen, Räume und Öffnungszeiten, Stundenplan; Dependabot-Updates mergen | Programme |
| Juni | Supabase Live auf **Pro**; Buchungsphasen festlegen; Programm veröffentlichen | OK, Programme |
| Juli–August | Buchung freigeben; Schichten anlegen; FAQ, Kontakte, Awareness-Team aktualisieren | Programme, Captains, OK |
| 2–3 Wochen vorher | Pre-Check-in-Frist; Zimmer planen und bestätigen; Microsoft-Secret und Eventfrog-Key noch gültig? | Hospitality, OK |
| 1 Woche vorher | eCall-Guthaben; SMS-Zeitfenster; Testscan am Desk; Badges drucken; Küchenzahlen an die Küche | OK, Hospitality |
| Weekend | Übersicht offen halten; Check-in; Help Desk; SMS nur bei Bedarf | alle |
| danach | Feedback auswerten; Export ablegen; Pro-Plan beenden; Keys sperren | OK |

## Was tun, wenn …

Bei jeder Rückmeldung zuerst die **Version** notieren: Fusszeile unter «Ich» (Login-Seite nur App).
«App a1b2c3d» ist der Commit auf GitHub, «DB 11.12.2026 08:00» die zuletzt eingespielte Migration.
So sieht man auch, ob Test und Live gleich weit sind.

### … neue Tickets nicht in der App erscheinen

- «Letzter Sync» älter als 15 Minuten: `select * from cron.job where jobname = 'eventfrog-sync';` prüfen, Vault-Einträge
  `projekt_url` und `sync_secret` vorhanden und `SYNC_SECRET` gleich? Logs von `eventfrog-sync` ansehen.
- Fehler 401: Eventfrog-Key abgelaufen → neuen Key «Organizer API: Read», Secret `EVENTFROG_API_KEY` ersetzen.
- Ticket da, Person fehlt: **OK → Klärungen**.
- Neue Kategorie in Eventfrog: unter **OK → Einstellungen → Ticketkategorien** mit Eventfrog-ID ergänzen.

### … jemand keinen Login-Link bekommt

- Spam-Ordner; Adresse genau die vom Ticketkauf? Hat jemand anderes das Ticket gekauft, die Person in Eventfrog
  als Ticketinhaber:in umschreiben lassen.
- Registrierung ist absichtlich aus: Login nur mit Ticket oder Talent-Einladung.
- Mails mit Fehler in der Übersicht: Logs von `mail-versand` und `auth-mail-hook`. Häufigster Grund: Client-Secret
  in Entra abgelaufen → neues Secret, `M365_CLIENT_SECRET` ersetzen. Mails mit Fehler werden danach nicht automatisch
  neu versucht; bei Bedarf `update mail_ausgang set status = 'wartend', versuche = 0, naechster_versuch = now() where status = 'fehler';`.

### … keine SMS rausgehen

- Ausserhalb des Zeitfensters gehen nur Notfälle (`sms_aktiv`, `sms_fenster_von`, `sms_fenster_bis`).
- `InsufficientPoints`: eCall-Guthaben aufladen, wartende SMS gehen danach automatisch.
- `AdrCountryNotWhitelisted`: Land im eCall-Portal freigeben.
- Person hat SMS ausgeschaltet oder keine Handynummer: in der Übersicht nicht als Fehler, einfach nicht verschickt.

### … der Check-in-Scanner nicht scannt

- Kamera braucht HTTPS und die Erlaubnis im Browser (Einstellungen → Safari/Chrome → Kamera).
- Notlösung: Ticketnummer eintippen oder «Name suchen».
- QR der App geht, Eventfrog-QR nicht: `ticketAusScan` anpassen lassen (Pull Request).
- Kein Internet am Desk: Am Vorabend die Badge-Liste drucken, von Hand abhaken, später nachtragen.

### … ein Profil bei «Wer ist dabei» Probleme macht

**OK → Meldungen**: ausblenden, bei Belästigung das Awareness-Team einbeziehen.

### … die App gar nicht lädt

- Cloudflare-Status und *Workers & Pages → spowe-app → Deployments*: letzte Version fehlerhaft → «Rollback».
- Supabase-Projekt pausiert (Gratisplan nach einer Woche ohne Nutzung): im Dashboard «Restore». Deshalb Live im Pro-Plan.

## Nach dem Weekend

- **OK → Feedback** auswerten.
- Automatisch: Gesundheitsdaten nach 14 Tagen gelöscht (dabei stoppt auch der Eventfrog-Sync),
  Social-Profile nach 30 Tagen (ausser «behalten»).
- Datenbank-Export ablegen (Supabase → *Database → Backups* oder `supabase db dump`), dann Live zurück in den Gratisplan.
- Eventfrog-Key und eCall-API-Benutzer des Jahres sperren; Microsoft-Secret nur verlängern, wenn es nächstes Jahr weitergeht.

## Jahreswechsel

Vor dem nächsten SPOWE (in einem Pull Request, mit Claude):

1. Neues Eventfrog-Event verbinden (`EVENTFROG_EVENT_ID`). Titel, Beginn, Ende und Ort übernimmt der Sync selbst;
   daraus richten sich Texte, Mails, Kalender, Programmtage, Öffnungszeiten und Talent-Schnellwahl.
2. **OK → Einstellungen → App → Nächte und Mahlzeiten anlegen**; Nächte und Mahlzeiten des Vorjahres löschen.
   Ticketkategorien des Jahres in der App erfassen.
3. Personendaten des Vorjahres löschen oder anonymisieren; behalten: Räume, Zimmer, Sportarten, FAQ, Texte, Fragen,
   Social-Profile mit «behalten».
4. Bei Bedarf neuen Eventfrog-Key setzen; `willkommen_aktiv` erst nach dem Test einschalten.
