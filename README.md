# SPOWE 2027 – Event-App

Supabase (PostgreSQL, Auth, Edge Functions) als Backend für Check-in, Zimmer, Sportbuchung,
Crew und Talents. Datenmodell: siehe Claude-Docs-Dokument «SPOWE 2027 – Datenmodell Event-App».

- **Repo, Ausrollen, Netlify einrichten:** [`docs/REPO-EINRICHTEN.md`](docs/REPO-EINRICHTEN.md)
- **Betrieb und Störungen:** [`docs/BETRIEB.md`](docs/BETRIEB.md)
- **Regeln für Änderungen (auch für Claude):** [`CLAUDE.md`](CLAUDE.md)

## Inhalt

| Pfad | Zweck |
| --- | --- |
| `supabase/migrations/20261208120000_initial_schema.sql` | Schema, Geschäftslogik, Rechte (RLS), Startdaten |
| `supabase/migrations/20261208210000_eventfrog_sync.sql` | Konfiguration des Eventfrog-Syncs (Formularfragen, Interessen-Optionen) |
| `supabase/functions/eventfrog-sync/index.ts` | Edge Function: Tickets aus Eventfrog holen und zuordnen |
| `supabase/functions/eventfrog-sync/normalize.ts` | Umwandlung einer Eventfrog-Transaktion in das Ticket-JSON |
| `supabase/migrations/20261208260000_frontend.sql` | FAQ, Kontakte (OK, Awareness, Notfall), Texte; Funktionen für die App; Schutz der Ticketdaten |
| `supabase/functions/talent-einladen/index.ts` | Talent aus der App einladen (Person + Rolle + Einladungsmail) |
| `supabase/migrations/20261209100000_loeschfristen.sql` | Gesundheitsdaten 14 Tage nach dem Weekend löschen, Sync danach stoppen |
| `supabase/config.toml` | Supabase CLI (lokal und CI), Einstellungen der Edge Functions |
| `app/` | Frontend: Web-App (PWA) für Teilnehmende, Talents, Crew und OK |
| `.github/workflows/` | «Prüfen» bei jedem Pull Request, «Ausrollen» auf Test und (nach Freigabe) Live |
| `netlify.toml` | Build und Weiterleitungen fürs Frontend auf Netlify |

## Einrichten

1. Supabase-Projekt in der Region **EU (Frankfurt)** anlegen, Konto auf den Verein.
2. Im Dashboard unter *Database → Extensions* `pg_cron`, `pg_net`, `pg_trgm` und `unaccent` aktivieren.
3. Supabase CLI installieren, dann im Projektordner:

   ```bash
   supabase login
   supabase link --project-ref <projekt-ref>
   supabase db push
   ```

4. **Neuen** Eventfrog-Key erstellen (Typ «Organizer API: Read», Ablaufdatum nach dem Event).
   Den Key nie in Chats, Mails oder Code ablegen, nur als Secret:

   ```bash
   supabase secrets set EVENTFROG_API_KEY=<key>
   supabase secrets set SYNC_SECRET=$(openssl rand -hex 32)
   supabase functions deploy eventfrog-sync --no-verify-jwt
   ```

   (`--no-verify-jwt`, weil die Function stattdessen den Header `x-sync-secret` prüft.)

## Erste Einrichtung des Syncs (einmalig, in dieser Reihenfolge)

Aufruf jeweils mit dem Secret im Header:

```bash
F=https://<projekt-ref>.supabase.co/functions/v1/eventfrog-sync
S=<SYNC_SECRET>
```

1. **Event-ID finden**
   `curl -H "x-sync-secret: $S" "$F?modus=events"`
   → ID von SPOWE 2027 notieren und setzen: `supabase secrets set EVENTFROG_EVENT_ID=<id>`
   (zum Testen zuerst die ID des Events 2026 verwenden)

2. **Ticketkategorien zuordnen**
   `curl -H "x-sync-secret: $S" "$F?modus=kategorien"`
   → jede ID in `ticket_kategorie_def.eventfrog_kategorie_id` eintragen (Standard, Comfort, Hotel, Einzel,
   Talent, Zusatz BLS-AED-Kurs …). Unbekannte Kategorien landen sonst in der Klärungsliste.

3. **Struktur prüfen (ohne Personendaten)**
   `curl -H "x-sync-secret: $S" "$F?modus=struktur"`
   → zeigt den Aufbau einer Transaktion nur mit Datentypen und die gefundenen Fragetexte.
   Ausgabe an Claude geben, damit die Feldnamen in `normalize.ts` exakt gesetzt werden.
   Wichtig zu prüfen: Welches Feld steht im QR-Code des Tickets (für den Check-in-Scan)?

4. **Probelauf ohne Speichern**
   `curl -H "x-sync-secret: $S" "$F?modus=probe"`
   → drei Tickets normalisiert, Namen und E-Mail maskiert. Stimmen Kategorie, Ernährung,
   Zimmerwunsch und Interessen?

5. **Sync**
   `curl -X POST -H "x-sync-secret: $S" "$F"`

## Automatisch alle 15 Minuten

SQL-Editor im Supabase-Dashboard (Secret zuerst im Vault ablegen):

```sql
select vault.create_secret('<SYNC_SECRET>', 'sync_secret');

select cron.schedule('eventfrog-sync', '*/15 * * * *', $$
  select net.http_post(
    url     := 'https://<projekt-ref>.supabase.co/functions/v1/eventfrog-sync',
    headers := jsonb_build_object(
                 'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sync_secret'),
                 'Content-Type', 'application/json'),
    body    := '{}'::jsonb)
$$);
```

Ergebnisse stehen in `sync_lauf`, offene Fälle in `sync_klaerung`.

## Mailversand über Microsoft 365

Alle Mails (Willkommen, Erinnerung Pre-Check-in, Buchung offen, Platz frei, Login-Links, Talent-Einladung)
gehen über Microsoft Graph aus einer freigegebenen Mailbox des Vereins. Gesendete Mails stehen in deren
«Gesendete Elemente», Antworten landen in der Mailbox.

| Teil | Zweck |
| --- | --- |
| `supabase/migrations/20261208220000_mail.sql` | Warteschlange `mail_ausgang`, Einstellungen, Auslöser, Planung per Cron |
| `supabase/functions/mail-versand` | versendet jede Minute bis zu 20 Mails, mit Wiederholung bei Fehlern |
| `supabase/functions/auth-mail-hook` | Send Email Hook: Login-Links und Einladungen sofort über Graph |
| `supabase/functions/_shared/mail-vorlagen.ts` | Vorlagen DE/EN (Antworten gehen an sportweekend@rainbowsport.ch) |

### 1. Microsoft 365 (Global Admin)

1. Freigegebene Mailbox anlegen, z. B. `sportweekend@rainbowsport.ch` (keine Lizenz nötig).
2. Entra ID → App-Registrierungen → Neu: «SPOWE App Mailversand».
   **Keine** Graph-Berechtigung `Mail.Send` in Entra hinzufügen oder zustimmen: Die Berechtigung kommt allein über
   RBAC for Applications (Schritt 3) und gilt so nur für die eine Mailbox. Eine Entra-Zustimmung würde zusätzlich
   alle Mailboxen freigeben. Zertifikate & Geheimnisse → Clientgeheimnis, Ablaufdatum im Kalender notieren.
3. Berechtigung auf die eine Mailbox beschränken (RBAC for Applications, Exchange Online PowerShell):

   ```powershell
   Connect-ExchangeOnline
   # AppId = Anwendungs-ID, ObjectId = Objekt-ID unter «Unternehmensanwendungen» (nicht App-Registrierungen!)
   New-ServicePrincipal -AppId <AppId> -ObjectId <ObjectId> -DisplayName "SPOWE App Mailversand"
   New-ManagementScope -Name "SPOWE Absender" -RecipientRestrictionFilter "PrimarySmtpAddress -eq 'sportweekend@rainbowsport.ch'"
   New-ManagementRoleAssignment -App <ObjectId> -Role "Application Mail.Send" -CustomResourceScope "SPOWE Absender"
   Test-ServicePrincipalAuthorization -Identity <ObjectId> -Resource sportweekend@rainbowsport.ch   # InScope = True
   Test-ServicePrincipalAuthorization -Identity <ObjectId> -Resource <andere Mailbox>        # InScope = False
   ```

4. Für die Domain prüfen: SPF, **DKIM aktiv**, DMARC gesetzt.

### 2. Supabase

```bash
supabase secrets set M365_TENANT_ID=<tenant-id> M365_CLIENT_ID=<app-id> M365_CLIENT_SECRET=<geheimnis> \
                     MAIL_ABSENDER=sportweekend@rainbowsport.ch APP_URL=https://spowe.rainbowsport.ch
supabase functions deploy mail-versand --no-verify-jwt
supabase functions deploy auth-mail-hook --no-verify-jwt
```

- Authentication → Hooks → **Send Email** → HTTPS → URL der Function `auth-mail-hook` → Secret erzeugen und setzen:
  `supabase secrets set SEND_EMAIL_HOOK_SECRET="v1,whsec_…"`
- Authentication → Providers → Email → **Email OTP Expiration** auf `86400` (24 Stunden, wie in den Mails angekündigt).
- Authentication → URL Configuration → **Site URL** `https://spowe.rainbowsport.ch`, **Redirect URLs** `https://spowe.rainbowsport.ch/**` (für Tests zusätzlich `http://localhost:5173/**`).
- Authentication → Providers → Email → **Allow new users to sign up** ausschalten: Logins entstehen nur durch Willkommens-Mail und Talent-Einladung.
- In der App Login-Links nur für bekannte Personen anfordern: `signInWithOtp({ email, options: { shouldCreateUser: false } })`.

Versand jede Minute (SQL-Editor, Secret aus dem Vault wie beim Eventfrog-Sync):

```sql
select cron.schedule('mail-versand', '* * * * *', $$
  select net.http_post(
    url     := 'https://<projekt-ref>.supabase.co/functions/v1/mail-versand',
    headers := jsonb_build_object(
                 'x-sync-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'sync_secret'),
                 'Content-Type', 'application/json'),
    body    := '{}'::jsonb)
$$);
```

### Steuerung im Betrieb

- `app_einstellung`: `precheckin_frist`, `erinnerung_tage_vorher` (z. B. `14,3`),
  `willkommen_aktiv` (`false` während Tests mit echten Tickets, sonst bekommen 2026er Gäste Mails).
- Willkommens-Mails entstehen automatisch, sobald der Eventfrog-Sync eine Person mit gültigem Teilnahmeticket anlegt;
  «Platz frei», sobald jemand von der Warteliste nachrückt; «Buchung offen», sobald eine Buchungsphase beginnt.
- Jede Mail nur einmal (Spalte `dedup`). Fehler: 5 Versuche (nach 2, 6, 18, 54 Min.), danach Status `fehler`.
- Kontrolle: `select status, count(*) from mail_ausgang group by 1;`

## SMS über eCall

Nur für dringende Meldungen am Weekend; alles andere geht per Mail. Eine SMS geht an alle mit Handynummer
(Grundlage: AGB/Datenschutzerklärung), ausser wer in der App «keine SMS» gewählt hat (Eintrag in `einwilligung`,
Art `sms`, `erteilt = false`), und nur im Zeitfenster `sms_fenster_von` bis `sms_fenster_bis` – ausser
Notfallmeldungen des OK.

| Teil | Zweck |
| --- | --- |
| `supabase/migrations/20261208230000_sms.sql` | Warteschlange `sms_ausgang`, Auslöser, Rundmeldung, Cron |
| `supabase/functions/sms-versand` | versendet jede Minute über eCall REST v2, Notfälle zuerst |
| `supabase/functions/_shared/sms.ts` | Vorlagen DE/EN (je eine SMS), Nummern-Normalisierung |

**Automatische SMS**

| Anlass | Empfänger |
| --- | --- |
| Platz frei (Warteliste) | die nachrückende Person; abgebrochen, wenn die Frist vor dem Versand abläuft |
| Termin verschoben oder in einen anderen Raum verlegt | alle Gebuchten |
| Termin abgesagt | alle Gebuchten, mit Link auf freie Alternativen |
| Crew-Schicht beginnt in 10–20 Min. | die eingeteilte Person |

**Rundmeldung** (OK, Programme, Captains; Notfall nur OK): erst `rundmeldung_vorschau(text, zielgruppe, ziel)`
zeigt Personen, davon mit SMS, Teile und Kosten (gerechnet mit ca. CHF 0.10 pro Teil), dann
`sende_rundmeldung(text, zielgruppe, ziel, notfall)`. Zielgruppen: `alle`, `termin` (Termin-ID),
`crew` (Aufgabe, z. B. `bar`, heutige Schichten). Höchstens 459 Zeichen; jede Rundmeldung steht im `audit_log`.

**Einrichten**

1. eCall-Konto (Business), im Portal unter *Schnittstellen → Übersicht* die REST-Schnittstelle aktivieren
   und einen eigenen API-Unterbenutzer anlegen.
2. Absender: alphanumerisch (z. B. `SPOWE`) im Portal freischalten lassen, sonst eine eigene Nummer.
3. **Länder freigeben**: internationale Gäste (DE, AT, FR, IT, NL, UK …) in der Länder-Whitelist erlauben,
   sonst lehnt eCall mit `AdrCountryNotWhitelisted` ab.
4. Guthaben vor dem Weekend prüfen; bei `InsufficientPoints` hält der Versand an und versucht es nach 1, 2, 4 Min. erneut.
5. Secrets und Deploy:

   ```bash
   supabase secrets set ECALL_BENUTZER=<api-user> ECALL_PASSWORT=<passwort> ECALL_ABSENDER=SPOWE
   supabase functions deploy sms-versand --no-verify-jwt
   ```

6. Cron jede Minute wie bei `mail-versand`, URL `…/functions/v1/sms-versand`.
7. `sms_fenster_von` / `sms_fenster_bis` in `app_einstellung` setzen; zum Testen vorübergehend auf jetzt.

**Nummern**: Gespeichert wird, was die Person eingibt; beim Versand wird daraus `00<Land><Nummer>`
(`079 …` → `004179…`, `+49 …` → `0049…`). Eine ausländische Nummer ohne Ländervorwahl wird als Schweizer
Nummer gelesen – das Eingabefeld im Pre-Check-in braucht deshalb eine Länderauswahl.

## Persönliches Kalender-Abo

Jede Person hat einen geheimen Kalender-Link. Abonniert zeigt er: den Weekend-Rahmen gemäss Ticket,
gebuchte Lektionen (abgesagte als «ABGESAGT»), Crew-Schichten und – für Talents – die eigenen Lektionen
inklusive Aufbauzeit und Anzahl Angemeldeter. Zimmer und Namen anderer Personen sind nie enthalten.

| Teil | Zweck |
| --- | --- |
| `supabase/migrations/20261208240000_kalender.sql` | `person.kalender_token`, `kalender_eintraege()`, Link erneuern |
| `supabase/functions/kalender` | liefert `text/calendar` für `?t=<token>` |
| `supabase/functions/_shared/ical.ts` | iCalendar nach RFC 5545, Erinnerung 15 Min. vorher |

```bash
supabase functions deploy kalender --no-verify-jwt
```

Links für die App (Profil → «Kalender abonnieren»; Token über `rpc('mein_kalender_token')`):

- iPhone / Mac: `webcal://<projekt-ref>.supabase.co/functions/v1/kalender?t=<token>`
- Google Kalender: `https://calendar.google.com/calendar/r?cid=` + der webcal-Link, URL-kodiert
- Outlook: «Kalender hinzufügen → Aus dem Internet abonnieren» mit dem `https://`-Link

«Link neu erzeugen» (`rpc('erneuere_kalender_token')`) macht einen weitergegebenen Link ungültig.

Aktualisierung: Die Datei bittet um stündliches Neuladen; wie oft ein Kalender tatsächlich nachlädt,
bestimmt die Kalender-App (Google teils nur alle paar Stunden). Kurzfristige Änderungen am Weekend
kommen deshalb zusätzlich per SMS.

## «Wer ist dabei» (Social) und WhatsApp-Gruppenlinks

Freiwillige Profile zum Kennenlernen. **Standardmässig unsichtbar**: Wer das Profil nicht selbst einschaltet,
erscheint nirgends. Sichtbar nur für eingeloggte Personen mit gültigem Teilnahmeticket, nie öffentlich.

| Teil | Zweck |
| --- | --- |
| `supabase/migrations/20261208250000_social.sql` | Profile, Fragen, Winken, Meldungen, Foto-Bucket, Gruppenlinks, Löschung |
| `supabase/functions/social-aufraeumen` | löscht vorgemerkte Fotos (täglich per Cron, wie `mail-versand`) |

- **Profil** (`social_profil`): eigene Felder, alle freiwillig – Spitzname, Pronomen, Foto, Verein/Ort, Sportarten,
  «zum ersten Mal dabei», Sprachen, Instagram, Telegram, WhatsApp, Kurztext. Nichts kommt automatisch aus den
  Personendaten; die SMS-Nummer bleibt immer verborgen.
- **Fragen** (`social_frage`, vom OK pflegbar): acht vorbereitete witzige Fragen, pro Person höchstens drei Antworten.
- **Winken** (`winke(person_id)`): nur wer selbst sichtbar ist, und nur an sichtbare Profile; zweimal zählt einmal;
  höchstens 30 pro Tag. `meine_winker()` zeigt, wer gewunken hat.
- **Melden** (`melde_profil(person_id, grund)`): Meldungen von drei verschiedenen Personen blenden ein Profil
  sofort aus; nur das OK kann es wieder einblenden (`social_meldung`, `social_profil.ausgeblendet`).
- **Fotos**: privater Bucket `social-fotos`, Ordner = eigene `person_id`, max. 5 MB, JPEG/PNG/WebP.
  **Das Frontend muss Bilder vor dem Hochladen neu kodieren** (Canvas → JPEG), damit EXIF-/GPS-Daten entfernt sind.
- **Löschung**: 30 Tage nach dem Weekend werden Profile, Antworten, Winken und Fotos gelöscht,
  ausser die Person hat «Profil behalten» gewählt.
- **WhatsApp-Gruppen** (`gruppenlink`): das OK trägt die Einladungslinks mit den berechtigten Rollen ein;
  jede Person sieht in der App nur die Links ihrer Rollen (Teilnehmende / Crew / OK).

```bash
supabase functions deploy social-aufraeumen --no-verify-jwt
```

## Frontend (app/)

Web-App für alle: Teilnehmende, Talents, Crew und OK in einer App. Was jemand sieht, hängt an den Rollen.
React + Vite, eine statische Seite ohne eigenen Server; alle Daten und Rechte liegen in Supabase (RLS).
Installierbar auf dem Handy («Zum Home-Bildschirm»), Schriften lokal eingebunden (keine Google-Fonts-Abfragen).

| Bereich | Wer | Inhalt |
| --- | --- | --- |
| Start | alle | QR-Code fürs Check-in, Bereit-machen-Liste, frei gewordene Plätze, Neuigkeiten, nächste Lektionen |
| Programm, Meine Buchungen | alle | Buchen, Warteliste, Platz annehmen, stornieren |
| Leute | alle mit Ticket | «Wer ist dabei», Winken, eigenes Profil (Fotos ohne Standortdaten) |
| Infos | alle | FAQ, Kontakt, OK, Awareness-Team, Notrufnummern, Verhaltenskodex, Anreise, WhatsApp-Gruppen |
| Ich | alle | Badge-Name und Pronomen, Sprache, SMS an/aus, Kalender-Abo, Feedback |
| Talent | Talents, Programme | Angebote erfassen, Verfügbarkeit, Einsätze bestätigen, Anwesenheit |
| Crew, Check-in, Bar | Crew, Captains, Hospitality | Schichten, Credits, QR-Scanner am Desk, Credits einlösen |
| OK | OK, Hospitality, Programme, Captains | Übersicht, Stundenplan mit automatischem Vorschlag, Talents einladen, Zimmer (mit automatischer Verteilung), Klärungen, Schichten, SMS, Rollen, Infos pflegen, Küche, Badges, Meldungen, Feedback, Einstellungen |

### Lokal starten

```bash
cd app
cp .env.example .env      # Supabase-URL und anon key eintragen
npm install
npm run dev               # http://localhost:5173
```

### Veröffentlichen auf spowe.rainbowsport.ch

```bash
npm run build             # Ergebnis im Ordner app/dist
```

`app/dist` auf einen statischen Hoster laden, z. B. Netlify, Vercel, Cloudflare Pages oder ein Webhosting.
Wichtig: Alle Pfade müssen auf `index.html` zeigen (Single-Page-App), sonst funktionieren Links wie
`/pre-check-in` aus den Mails nicht. Bei Netlify reicht `app/public/_redirects`, bei Apache die beiliegende `.htaccess`.

DNS: beim Hoster `spowe.rainbowsport.ch` als eigene Domain eintragen und bei rainbowsport.ch einen CNAME
`spowe` auf die Adresse des Hosters setzen. HTTPS (Zertifikat) stellt der Hoster aus; ohne HTTPS gibt es keine Kamera für den Scanner.

```bash
supabase secrets set APP_URL=https://spowe.rainbowsport.ch
supabase functions deploy talent-einladen
```

### Rollen fürs Team

Rollen aus dem Ticket setzt der Sync (Gast, Talent, Extended Crew, OK). Zusätzliche Aufgaben vergibt das OK in der App unter
**OK → Rollen**. Die erste Person mit OK-Rolle braucht einmalig SQL:

```sql
insert into rolle_zuordnung (person_id, rolle)
select id, 'ok' from person where lower(email) = 'vorname.name@beispiel.ch';
```

Credits an der Bar einlösen kann, wer Crew oder Captain mit Bereich `bar` ist.

### Vor dem Start erledigen

- Namen, Diensthandy und Erkennungsmerkmal für OK- und Awareness-Kontakte in **OK → Infos & FAQ → Kontakte** erfassen und aktivieren (als Platzhalter angelegt).
- FAQ und Texte (Awareness, Verhaltenskodex, Anreise, Notfall) prüfen; sie sind Vorschläge.
- WhatsApp-Einladungslinks unter **Infos & FAQ → WhatsApp** eintragen.
- Räume und Öffnungszeiten unter **Einstellungen** erfassen, danach Buchungsphasen.
- Ein Testticket in Eventfrog kaufen und am Check-in scannen: zeigt der Eventfrog-QR-Code nur die Ticketnummer, passt alles.
  Sonst die Funktion `ticketAusScan` in `app/src/components/QrScanner.tsx` anpassen. Der QR-Code in der App enthält immer die Ticketnummer.
- Datenschutzerklärung auf rainbowsport.ch ergänzen (App, Eventfrog, Microsoft 365, eCall, Supabase in der EU) und in den AGB die SMS-Klausel.
