# Betrieb – was tun, wenn …

Erste Anlaufstelle ist immer **OK → Übersicht** in der App: letzter Sync, Mails/SMS mit Fehler, Klärungen.
Logs der Edge Functions: Supabase → *Edge Functions → <Function> → Logs*.

## … neue Tickets nicht in der App erscheinen

- Übersicht zeigt «letzter Eventfrog-Sync» älter als 15 Minuten → Supabase → *Integrations → Cron* prüfen, ob `eventfrog-sync` läuft.
- Sync mit Fehler «401»: Eventfrog-Key abgelaufen → neuen Key «Organizer API: Read» erstellen, `supabase secrets set EVENTFROG_API_KEY=…`.
- Ticket da, aber keine Person: **OK → Klärungen** (gleiche E-Mail mehrfach, Zusatzticket ohne Namen, gleicher Name mit anderer E-Mail).
- Neue Ticketkategorie in Eventfrog: **OK → Einstellungen → Ticketkategorien** mit Eventfrog-ID ergänzen, sonst landet sie in den Klärungen.

## … jemand keinen Login-Link bekommt

- Spam-Ordner, und ob die Adresse genau die vom Ticketkauf ist.
- Login gibt es nur für Personen mit Ticket oder Talent-Einladung (Registrierung ist absichtlich ausgeschaltet).
- Übersicht → «Mails mit Fehler» > 0: Supabase Logs von `mail-versand` und `auth-mail-hook` ansehen.
  Häufig: Secret des Microsoft-365-Zugangs abgelaufen (in Entra ID neues Secret, `supabase secrets set M365_CLIENT_SECRET=…`).

## … keine SMS rausgehen

- Ausserhalb des Zeitfensters gehen nur Notfälle raus (Einstellungen `sms_fenster_von`/`_bis`, Schalter `sms_aktiv`).
- eCall-Guthaben leer (Fehler «InsufficientPoints»): bei eCall nachladen, danach laufen wartende SMS automatisch weiter.
- Ausländische Nummer: Land im eCall-Konto freischalten.

## … der Check-in-Scanner nicht scannt

- Kamera braucht HTTPS und die Erlaubnis im Browser. Notlösung: Ticketnummer von Hand eintippen oder **Name suchen**.
- Eventfrog-QR wird nicht erkannt, der QR-Code aus der App aber schon: `ticketAusScan` anpassen (siehe `CLAUDE.md`).
- Kein Internet am Desk: vorher eine Liste exportieren (Badges-Seite drucken) und Personen von Hand abhaken, später nachtragen.

## … ein Profil bei «Wer ist dabei» Probleme macht

**OK → Meldungen**: ausblenden (die Person sieht es nicht mehr öffentlich), bei Bedarf Awareness-Team einbeziehen.
Drei Meldungen von verschiedenen Personen blenden automatisch aus.

## Nach dem Weekend

- Feedback auswerten (**OK → Feedback**).
- Gesundheitsdaten und Social-Profile werden automatisch gelöscht (Social nach 30 Tagen, ausser «behalten»).
- Live-Projekt ab November wieder in den Gratisplan; vorher einen Datenbank-Export ablegen (Supabase → *Database → Backups* oder `supabase db dump`).
- Eventfrog-Key und eCall-Zugang des Jahres sperren.
