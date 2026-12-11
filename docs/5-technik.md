# 5 Technik

Für alle, die an der App weiterarbeiten. Die verbindlichen Regeln stehen in [`CLAUDE.md`](../CLAUDE.md).

## 5.1 Architektur

| Schicht | Technik | Ort |
| --- | --- | --- |
| Frontend | React 18, TypeScript, Vite, React Router; PWA (Manifest, Service Worker); Schriften lokal (Inter, Space Grotesk) | `app/` |
| Hosting Frontend | Cloudflare Pages, Direct Upload aus GitHub Actions | Projekt `spowe-app` |
| Datenbank | PostgreSQL 15 (Supabase), Row Level Security, Logik als SQL-Funktionen | `supabase/migrations/` |
| Login | Supabase Auth, Mail-Link (OTP), Send Email Hook | `supabase/functions/auth-mail-hook` |
| Hintergrund | Edge Functions (Deno), pg_cron, pg_net | `supabase/functions/` |
| Dateien | Supabase Storage, privater Bucket `social-fotos` | |
| Code und Ausrollen | GitHub, Actions, Dependabot | `.github/` |

Grundsatz: **Die Datenbank ist die Wahrheit.** Rechte und Regeln stehen in SQL (Policies, Funktionen, Trigger).
Das Frontend ist dünn und vertraut nichts, was die Datenbank nicht selbst prüft.

## 5.2 Datenmodell

Die wichtigsten Tabellen, gruppiert. Alle Zeiten sind `timestamptz`.

| Bereich | Tabellen |
| --- | --- |
| Personen und Rollen | `person`, `rolle_zuordnung` (Rolle, optional Bereich), `verein`, `sportart` |
| Tickets | `ticket` (Eventfrog-Ticketnummer, Status, Formular als JSON), `ticket_kategorie_def` (Art teilnahme/zusatz, Rolle, Zimmerkategorie, Gültigkeit, Wirkung von Zusatztickets), `ticket_kategorie_nacht`, `ticket_kategorie_mahlzeit`, `aufenthalt_abweichung`, `nacht` |
| Profil | `profil_logistik` (Anreise, Pre-Check-in), `profil_sensibel` (Ernährung, Allergien, Unterstützung), `einwilligung` (Verlauf, letzte zählt), `interesse_sportgruppe`, `interesse_eventfrog` |
| Zimmer | `zimmer_kategorie`, `zimmer`, `zimmer_wunsch`, `zimmer_wunsch_match`, `zimmer_belegung` (pro Nacht), `zimmer_schluessel` |
| Programm | `ressource`, `ressource_oeffnung`, `angebot`, `termin` (Exclusion Constraint gegen Raumkonflikte), `termin_talent`, `talent_profil`, `talent_verfuegbarkeit`, `material`, `termin_material` |
| Buchen | `buchungsphase`, `buchung` (Status gebucht, warteliste, angeboten, verfallen, storniert, anwesend, no_show), `interesse` |
| Check-in | `checkin`, `checkin_item`, `checkin_item_ausgabe` |
| Crew | `crew_bereitschaft`, `schicht`, `schicht_einteilung`, `credit_regel`, `credit_buchung` |
| Verpflegung | `mahlzeit`, `mahlzeit_option`, `mahlzeit_wahl` |
| Kommunikation | `mail_ausgang`, `sms_ausgang`, `ankuendigung`, `info_faq`, `info_kontakt`, `info_text`, `gruppenlink` |
| Social | `social_profil`, `social_frage`, `social_antwort`, `social_winken`, `social_meldung`, `social_foto_loeschen` |
| Eventfrog | `sync_lauf`, `sync_klaerung`, `eventfrog_feld_mapping`, `eventfrog_interesse_option` |
| Sonstiges | `app_einstellung`, `audit_log`, `feedback`, `buddy_paar`, `passport_*`, `fundsache` |

Wichtige Sichten: `person_nacht` (wer schläft wann), `fast_lane_bereit`, `termin_belegung` und `schicht_belegung`
(nur Zahlen, ohne Namen), `termin_leitung` (Talent-Namen für das Programm), `konflikt`, `kuechenexport`,
`einwilligung_aktuell`.

### Migrationen

| Datei | Inhalt |
| --- | --- |
| `20261208120000_initial_schema.sql` | Schema, Logik (Buchen, Warteliste, Check-in, Credits, Ticket-Zuordnung, Zimmerwünsche), Rechte, Startdaten |
| `20261208210000_eventfrog_sync.sql` | Erkennung der Formularfragen, Interessen-Optionen |
| `20261208220000_mail.sql` | Mail-Warteschlange, Auslöser, Erinnerungen, Einstellungen |
| `20261208230000_sms.sql` | SMS-Warteschlange, Auslöser, Rundmeldung, Zeitfenster |
| `20261208240000_kalender.sql` | Kalender-Token und Einträge fürs iCal-Abo |
| `20261208250000_social.sql` | «Wer ist dabei», Winken, Meldungen, Foto-Bucket, WhatsApp-Links |
| `20261208260000_frontend.sql` | FAQ, Kontakte, Texte; Funktionen für die App; Schutz der Ticketdaten |
| `20261209100000_loeschfristen.sql` | Gesundheitsdaten 14 Tage nach dem Weekend löschen |
| `20261209160000_cron_edge_functions.sql` | Zeitgesteuerte Aufrufe der Edge Functions über Vault |

**Nie eine bestehende Migration ändern**, immer eine neue anhängen (Live hat echte Daten).

### Wichtige Funktionen (RPC)

| Funktion | Zweck |
| --- | --- |
| `mein_status()` | alles für die Startseite in einem Aufruf (ohne Zimmer) |
| `buche_termin`, `storniere_buchung`, `nehme_platz_an` | Buchen mit Sperre (`FOR UPDATE`), Warteliste, Nachrücken |
| `angebote_verfallen`, `naechste_anbieten` | abgelaufene Angebote weiterreichen (Cron jede Minute) |
| `setze_anwesenheit` | Anwesenheit durch Talent |
| `ordne_ticket_zu` | Herzstück des Syncs: Ticket → Person, Rolle, Zusatzwirkung, Klärung |
| `lade_talent_ein` | Talent anlegen und Rolle setzen |
| `checkin_scan`, `checkin_bestaetigen`, `desk_suche` | Check-in-Desk |
| `buche_schicht`, `loese_credit_ein`, `credit_saldo_von` | Crew und Bar |
| `schlage_zimmer_matches_vor`, `zimmer_planung` | Zimmerwünsche und Planung |
| `ok_uebersicht`, `konflikte`, `kuechen_zahlen`, `etiketten` | OK-Bereich |
| `klaerung_zuordnen`, `person_anlegen` | Klärungen lösen |
| `rundmeldung_vorschau`, `sende_rundmeldung` | SMS-Rundmeldung |
| `winke`, `winken_zuruecknehmen`, `meine_winker`, `melde_profil` | Social |
| `mein_kalender_token`, `erneuere_kalender_token`, `kalender_eintraege` | Kalender-Abo |

## 5.3 Rechte

- RLS ist auf **allen** Tabellen eingeschaltet. Jede Person sieht ihre eigenen Daten; Teamrollen sehen, was sie für
  ihre Aufgabe brauchen (z. B. Hospitality `profil_sensibel`, Programme alle Angebote).
- Hilfsfunktionen: `current_person_id()`, `hat_rolle(rolle[])`, `hat_rolle_bereich(rolle, bereich)`.
- Schreibende Logik läuft in Funktionen mit `security definer` und festem `search_path`. Standardmässig ist für
  `public`, `anon` und `authenticated` jede Funktion gesperrt (`revoke execute`), freigegeben wird gezielt.
- **Zimmer für Gäste:** Es gibt keine Policy, über die Gäste ihr Zimmer lesen. Nur Hospitality und `checkin_scan` sehen es.
- **Ticketdaten:** Trigger `person_schutz` verhindert, dass jemand Name, E-Mail oder Rabattcode der eigenen Person ändert.
- **Social:** Profile anderer nur, wenn sichtbar, nicht ausgeblendet und mit gültigem Ticket, und nur für Betrachtende mit Ticket.
  Aus- und Einblenden nur durch das OK (Trigger `social_schutz_ausblenden`).

## 5.4 Edge Functions

| Function | Aufruf | Prüfung | Aufgabe |
| --- | --- | --- | --- |
| `eventfrog-sync` | Cron alle 15 Min., von Hand mit `?modus=` | Header `x-sync-secret` | Tickets holen und zuordnen; Modi `events`, `kategorien`, `struktur`, `probe`, Sync |
| `mail-versand` | Cron jede Minute | `x-sync-secret` | bis 20 Mails aus `mail_ausgang` über Microsoft Graph, mit Login-Link |
| `sms-versand` | Cron jede Minute | `x-sync-secret` | SMS aus `sms_ausgang` über eCall, Notfälle zuerst |
| `auth-mail-hook` | Supabase Auth | Signatur (standardwebhooks) | Login- und Einladungsmails im SPOWE-Layout über Graph |
| `kalender` | Kalender-Apps | persönlicher Token `?t=` | iCal-Feed (RFC 5545) |
| `talent-einladen` | App (OK → Talents) | Login, Rolle in der Datenbank | Talent anlegen und Einladung auslösen |
| `social-aufraeumen` | Cron täglich | `x-sync-secret` | vorgemerkte Fotos aus dem Storage löschen |

Gemeinsamer Code in `supabase/functions/_shared/`: `graph.ts` (Token, Versand), `mail-vorlagen.ts` (DE/EN),
`sms.ts` (Vorlagen nur mit GSM-7-Zeichen, Nummern), `ical.ts`. Wer welche Prüfung hat, steht in `supabase/config.toml`.

Zeitgesteuerte Jobs (pg_cron, Zeiten in UTC):

| Job | Wann | Was |
| --- | --- | --- |
| `eventfrog-sync`, `mail-versand`, `sms-versand`, `social-aufraeumen` | 15 Min., 1 Min., 1 Min., täglich | Edge Function über `rufe_edge_function()` (braucht Vault) |
| `angebote-verfallen` | jede Minute | Wartelisten-Angebote |
| `mail-erinnerungen`, `mail-buchung-offen`, `mail-entsperren` | täglich, stündlich, 10 Min. | Mails planen, hängende freigeben |
| `sms-schicht-erinnerung`, `sms-aufraeumen` | 5 Min., 1 Min. | Schicht-SMS, veraltete SMS abbrechen |
| `social-loeschen`, `gesundheit-loeschen` | täglich | Löschfristen |

## 5.5 Frontend

```
app/src/
  App.tsx            Routen, Tab-Leiste, Zugriff nach Rolle (Team-Bereiche lazy geladen)
  lib/               supabase.ts (Client, rpc, Fehlertexte), session.tsx (Login, mein_status, Sprache t("de","en"), hat(rolle)),
                     format.ts (Zeiten in Europe/Zurich, Telefonnummern), labels.ts (Bezeichnungen DE/EN)
  components/        ui.tsx (Bausteine), Crud.tsx (Pflegelisten), QrCode.tsx, QrScanner.tsx (jsQR, auch iPhone)
  pages/             Teilnehmende: Login, Home, Onboarding, PreCheckin, Programm, MeineBuchungen, Leute, SocialProfil, Infos, Ich, Feedback
  pages/talent/      TalentPortal, AngebotEditor, MeinEinsatz
  pages/crew/        Crew, CheckinDesk, Bar
  pages/ok/          OkBereich (Navigation) und alle OK-Seiten; planer.ts = automatischer Stundenplan
```

- Login: `signInWithOtp` mit `shouldCreateUser: false`; Tokens kommen im `#hash` zurück (`flowType: implicit`), weil
  Links auch serverseitig erzeugt werden (Willkommens-Mail).
- Texte immer zweisprachig: `t("Deutsch", "English")`.
- `ticketAusScan()` in `QrScanner.tsx` liest die Ticketnummer aus einem gescannten Code; anpassen, sobald das Format
  der Eventfrog-QR-Codes bekannt ist.

## 5.6 Änderungen und Ausrollen

```mermaid
flowchart LR
  PR[Pull Request] --> P{Prüfen}
  P -->|Frontend baut<br/>Migrationen laufen<br/>Functions typkorrekt| V[Vorschau<br/>pr-N.spowe-app.pages.dev]
  P --> M[Merge auf main]
  M --> T[Test<br/>DB, Functions, Frontend]
  T --> F{Freigabe<br/>in Actions}
  F --> L[Live<br/>zuerst DB, dann Frontend]
```

1. Branch und Pull Request (von Hand, durch Claude oder Dependabot). Vorlage mit Checkliste füllt sich selbst.
2. **Prüfen** (`.github/workflows/pruefen.yml`): Frontend-Build; alle Migrationen auf einer leeren Supabase-Datenbank
   (`supabase db start`, `db reset`); `deno check` der Edge Functions; Vorschau auf Cloudflare mit Link im Pull Request.
3. Merge auf `main` → **Ausrollen** (`.github/workflows/ausrollen.yml`) auf Test: `supabase db push --remote --yes`,
   `supabase functions deploy`, Frontend auf `test.spowe-app.pages.dev`.
4. Freigabe im Tab *Actions* → Live, Datenbank zuerst, dann Frontend.
5. **Zurück:** Frontend in Cloudflare unter *Deployments* per «Rollback». Datenbank nur vorwärts: neue Migration.

Dependabot schlägt monatlich gebündelte Updates vor (npm im Frontend, GitHub Actions).

## 5.7 Bekannte offene Punkte

- Feldnamen der Eventfrog-Formularfragen sind heuristisch (`eventfrog-sync/normalize.ts`); mit `?modus=struktur` gegen
  das echte Event festlegen.
- Inhalt der Eventfrog-QR-Codes unbekannt (`ticketAusScan`).
- Feldnamen der Event-Stammdaten (Beginn, Ende, Ort) sind ebenfalls heuristisch (`eventfrog-sync/event.ts`);
  mit `?modus=event` prüfen.

### Event-Stammdaten

Titel, Beginn, Ende und Ort liegen in `app_einstellung` (`event_…`). Der Sync übernimmt sie aus Eventfrog
(`event_stammdaten_setzen`, nur wenn `event_aus_eventfrog = ja`); die App liest sie über `event_daten()` (auch ohne Login),
Edge Functions über `_shared/event.ts`. Eventfrog wird dafür nie live abgefragt. Daraus abgeleitet: Programmtage im Planer,
Standard-Öffnungszeiten, Talent-Schnellwahl, Texte in App, Mails und Kalender. `event_tage_anlegen()` (OK) legt fehlende
Nächte und Mahlzeiten an.
