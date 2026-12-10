# SPOWE Event-App – Hinweise für Claude

Event-App für das SPOWE (Sportweekend) von Rainbow Sport Zürich, Sportzentrum Kerenzerberg, Filzbach.
Etwa 220 Personen: Gäste, Talents (leiten Lektionen), Crew, Captains, OK.
Ansprechperson und Freigabe: Matthias (OK). Live unter https://spowe.rainbowsport.ch.

## Aufbau

- `supabase/migrations/` – PostgreSQL-Schema, Geschäftslogik als SQL-Funktionen, Rechte über RLS.
  Die Datenbank ist die Wahrheit: Rechte und Regeln gehören in SQL, nicht ins Frontend.
- `supabase/functions/` – Edge Functions (Deno): Eventfrog-Sync, Mailversand (Microsoft 365 Graph),
  SMS (eCall), Kalender-Feed (iCal), Auth-Mail-Hook, Talent-Einladung, Aufräumen Social.
- `app/` – Frontend: React + Vite + TypeScript, statische PWA, spricht direkt mit Supabase.
  `app/src/pages/` Teilnehmende, `talent/`, `crew/`, `ok/` (Team-Bereiche, lazy geladen).
- `docs/` – Dokumentation: Überblick, Start-Checkliste, Einrichtung, Funktionen, Technik, Betrieb, Datenschutz.
  Bei jeder Änderung an Verhalten oder Einrichtung die betroffene Doku im selben Pull Request nachführen.
- Hosting Frontend: Cloudflare Pages (Projekt `spowe-app`, Direct Upload), ausgerollt nur über GitHub Actions.
  DNS von rainbowsport.ch liegt bei Netzone (CNAME `spowe` → `spowe-app.pages.dev`), nicht bei Cloudflare.
  Test und Vorschauen (`*.spowe-app.pages.dev`) sind per Cloudflare Access nur für sportweekend@ und info@rainbowsport.ch offen.

## Feste Regeln (vom OK so entschieden)

- **Eventfrog bleibt führend** für Tickets, Zahlung, Storno, Übertragung. Die App liest nur (Organizer API).
- **Zimmer nie den Gästen zeigen**: keine Policy, kein Feld, keine Mail mit der Zimmernummer. Gäste erfahren es beim Check-in.
  Nur Hospitality und der Check-in-Desk (über `checkin_scan`) sehen Zimmer.
- **Tagestickets** bekommen kein Bett; Belegung immer pro Nacht.
- **Talents** zahlen nur die Mahlzeiten (eigene Ticketkategorie); sie loggen sich vor dem Ticketkauf ein und erfassen Angebote selbst.
- **«Wer ist dabei»**: nur, wer es selbst einschaltet (`sichtbar` Standard false), nur für Personen mit Ticket sichtbar.
  Kein Beziehungsstatus. Nie Ticketdaten oder die SMS-Nummer im Profil zeigen.
- **SMS**: Einwilligung steht in den AGB (Opt-out, kein Opt-in). Nur im Zeitfenster am Weekend, ausser Notfall (nur OK).
  Texte nur mit GSM-7-Zeichen (keine « » – … oder Emojis), sonst 70 statt 160 Zeichen pro SMS.
- **Pronomen statt Anrede**; Namensschild = Anzeigename + Pronomen.
- **Gesundheitsdaten** (Allergien, Unterstützungsbedarf) nur für Hospitality; nach dem Weekend löschen.
- **WhatsApp-Gruppen** bleiben ausserhalb der App; die App zeigt nur Einladungslinks je Rolle.
- Name, E-Mail und Rabattcode kommen aus dem Ticket und sind für die Person selbst gesperrt (Trigger `person_schutz`).

## Arbeitsweise

- Sprache in UI, Kommentaren und Commits: **Deutsch, Schweizer Schreibweise** (ss statt ß, «» als Anführungszeichen).
  Texte für Teilnehmende immer auf Deutsch und Englisch: im Frontend `t("Deutsch", "English")`.
- **Nie eine bestehende Migration ändern.** Änderungen immer als neue Datei
  `supabase/migrations/<YYYYMMDDHHMMSS>_<thema>.sql`. Bestehende Daten beachten (Live hat echte Daten).
- Neue Tabellen: RLS einschalten, Policies schreiben, Funktionen `security definer` mit `set search_path`,
  `revoke execute … from public, anon` und gezielt `grant` an `authenticated`.
- Zeiten immer `timestamptz`; Anzeige in `Europe/Zurich` (Helfer in `app/src/lib/format.ts`).
- Vor dem Pull Request: `cd app && npm run build` muss fehlerfrei laufen.
- Änderungen als Pull Request auf einem eigenen Branch, nie direkt auf `main`.
  Merge auf `main` rollt Datenbank, Functions und Frontend auf Test aus; Live erst nach Freigabe im Tab «Actions».
- Keine Secrets ins Repo. Keys liegen in Supabase (`supabase secrets`) und in den GitHub Environments.

## Bekannte offene Punkte

- Vor dem Livegang: Sicherheitsprüfung gemäss Issue #15 (Rechte pro Rolle, Edge Functions, Advisor, Konten).

- Eventfrog-Feldnamen der Formularfragen sind heuristisch (`supabase/functions/eventfrog-sync/normalize.ts`,
  Tabelle `eventfrog_feld_mapping`). Mit `?modus=struktur` gegen das echte Event prüfen.
- Inhalt des Eventfrog-QR-Codes unbekannt: `ticketAusScan` in `app/src/components/QrScanner.tsx`.
- Fest auf 2027 programmiert (vor 2028 in Einstellungen verschieben): `TAGE` in `app/src/pages/ok/Planung.tsx`,
  `STANDARD_OEFFNUNG` in `app/src/pages/ok/planer.ts`, `VORLAGEN` in `app/src/pages/talent/TalentPortal.tsx`,
  Seeds für Nächte und Mahlzeiten in der ersten Migration.
