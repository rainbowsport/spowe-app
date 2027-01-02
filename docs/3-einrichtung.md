# 3 Einrichtung

Alle Einstellungen im Detail. Die Reihenfolge steht in der [Start-Checkliste](2-start-checkliste.md).
Test- und Live-Projekt werden gleich eingerichtet; Unterschiede sind jeweils vermerkt.

Grundsatz: **Passwörter und Keys nie in Chats, Mails, Tickets oder ins Repo**, nur in den Passwortmanager und als
Secret in Supabase, Cloudflare oder GitHub.

## 3.1 GitHub

1. github.com → *Your organizations → New organization* → Free, Name z. B. `rainbowsport-zuerich`.
   Eine zweite Person aus dem OK als **Owner** einladen.
2. Privates, leeres Repo `spowe-app` anlegen (ohne README).
3. Code hochladen (im entpackten Ordner `spowe2027`):

   ```bash
   git remote add origin https://github.com/rainbowsport-zuerich/spowe-app.git
   git push -u origin main
   ```

4. *Settings → Rules → Rulesets → New branch ruleset* für `main`: «Require a pull request before merging»,
   «Require status checks to pass» mit den Checks `frontend`, `datenbank`, `functions`.
5. *Settings → Code security*: Dependabot alerts und Dependabot security updates einschalten.
6. *Settings → Environments*: `test` und `live` anlegen. Bei `live`: **Required reviewers** (die GitHub-Konten der
   Personen, die Live freigeben dürfen).
7. Claude-GitHub-App für die Organisation installieren und nur für `spowe-app` freigeben
   (wird beim ersten Mal im Chat angeboten). Claude arbeitet dann nur über Pull Requests.

### Secrets und Variablen pro GitHub-Umgebung

| Name | Art | Wert |
| --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | Secret | Supabase → *Account → Access Tokens* (ein Token «GitHub Actions» reicht für beide) |
| `SUPABASE_DB_PASSWORD` | Secret | Datenbank-Passwort des jeweiligen Projekts |
| `SUPABASE_PROJECT_REF` | Variable | Kennung aus der Projekt-URL `https://<ref>.supabase.co` |
| `VITE_SUPABASE_URL` | Variable | `https://<ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | Variable | Supabase → *Project Settings → API → anon public* (öffentlich, darum Variable) |
| `CLOUDFLARE_API_TOKEN` | Secret | siehe 3.6 |
| `CLOUDFLARE_ACCOUNT_ID` | Variable | Cloudflare → rechte Spalte «Account ID» |

Zusätzlich auf Repo-Ebene (*Settings → Secrets and variables → Actions → Variables*): **`AUSROLLEN_AKTIV` = `true`**,
sobald Supabase und Cloudflare für Test eingerichtet sind. Vorher überspringt GitHub das Ausrollen und die Vorschauen,
statt jedes Mal mit Fehler abzubrechen.

## 3.2 Supabase

### Projekt

1. supabase.com → Organisation «Rainbow Sport Zürich» → *New project*: `spowe-test` bzw. `spowe-live`,
   Region **Central EU (Frankfurt)**, starkes Datenbank-Passwort (in den Passwortmanager).
2. Live: Plan **Pro** von ca. Juni bis Oktober (keine Pause bei Inaktivität, tägliche Backups).
3. Datenbank und Edge Functions kommen über GitHub Actions (*Actions → Ausrollen*), nicht von Hand.
   Die nötigen Erweiterungen (pg_cron, pg_net, pg_trgm, unaccent, btree_gist) legen die Migrationen selbst an.

### Vault (einmal pro Projekt, SQL-Editor)

Damit die zeitgesteuerten Aufrufe (Eventfrog-Sync alle 15 Min., Mail- und SMS-Versand jede Minute,
Foto-Löschung täglich) laufen:

```sql
select vault.create_secret('https://<ref>.supabase.co', 'projekt_url');
select vault.create_secret('<SYNC_SECRET>', 'sync_secret');   -- derselbe Wert wie das Secret SYNC_SECRET unten
```

Kontrolle: `select jobname, schedule, active from cron.job order by 1;` zeigt unter anderem `eventfrog-sync`,
`mail-versand`, `sms-versand`, `social-aufraeumen`.

### Secrets der Edge Functions

Im Dashboard unter *Edge Functions → Secrets* oder mit der CLI (`supabase secrets set NAME=wert --project-ref <ref>`):

| Secret | Wert | Abschnitt |
| --- | --- | --- |
| `SYNC_SECRET` | langer Zufallswert, z. B. `openssl rand -hex 32` | – |
| `APP_URL` | Test: `https://test.spowe-app.pages.dev`, Live: `https://spowe.rainbowsport.ch` | – |
| `EVENTFROG_API_KEY`, `EVENTFROG_EVENT_ID` | | 3.3 |
| `M365_TENANT_ID`, `M365_CLIENT_ID`, `M365_CLIENT_SECRET`, `MAIL_ABSENDER` | | 3.4 |
| `SEND_EMAIL_HOOK_SECRET` | | unten |
| `ECALL_BENUTZER`, `ECALL_PASSWORT`, `ECALL_ABSENDER` | | 3.5 |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` und `SUPABASE_SERVICE_ROLE_KEY` setzt Supabase selbst.

### Login (Authentication)

- *Sign In / Providers → Email*: **Allow new users to sign up** aus (Logins entstehen nur durch Willkommens-Mail und
  Talent-Einladung), **Email OTP Expiration** `86400` (24 Stunden, wie in den Mails angekündigt).
- *URL Configuration*: **Site URL** = `APP_URL` des Projekts. **Redirect URLs**:
  - Test: `https://*.spowe-app.pages.dev/**` und `http://localhost:5173/**`
  - Live: `https://spowe.rainbowsport.ch/**`
- *Hooks → Send Email Hook*: Typ HTTPS, URL `https://<ref>.supabase.co/functions/v1/auth-mail-hook`,
  «Generate secret» → als Secret `SEND_EMAIL_HOOK_SECRET` setzen (Wert beginnt mit `v1,whsec_`).
  Damit kommen auch Login-Links über Microsoft 365 und im SPOWE-Layout, samt Code für die installierte App.
  Ohne Hook (nur zum Testen) verschickt Supabase die eigene Vorlage. Dann unter *Emails* die Vorlagen
  «Magic Link» und «Invite user» anpassen: Link `{{ .SiteURL }}/anmelden?token_hash={{ .TokenHash }}&type=magiclink`
  (bei «Invite user» `type=invite`) und den Code `{{ .Token }}`.

### Erste OK-Person

Die erste Person mit OK-Rolle braucht einmal SQL (die Person muss als Ticketkäuferin existieren oder wird so angelegt):

```sql
insert into person (vorname, nachname, email) values ('Vorname', 'Nachname', 'sportweekend@rainbowsport.ch')
on conflict do nothing;
insert into rolle_zuordnung (person_id, rolle)
select id, 'ok' from person where lower(email) = 'sportweekend@rainbowsport.ch';
```

Weil die App keine Konten selbst anlegt (Registrierung aus), braucht die erste Person zusätzlich ein Login-Konto:
Supabase → *Authentication → Users → Add user → Send invitation* mit derselben Adresse. Das Konto wird automatisch
mit der Person verknüpft (Trigger `verknuepfe_login`). Danach auf der Login-Seite den Link anfordern.
Ohne Microsoft-365-Hook verschickt Supabase die Mail mit dem eigenen Mailversand, der nur an Mitglieder des
Supabase-Teams zustellt. Alle weiteren Rollen vergibt das OK in der App unter **OK → Rollen**.

## 3.3 Eventfrog

1. Eventfrog → Veranstalter-Konto → *API-Keys*: neuen Key **«Organizer API: Read»**, Ablaufdatum nach dem Event.
   Für Test und Live je einen eigenen Key.
2. Secrets setzen: `EVENTFROG_API_KEY`. Die Event-ID folgt in Schritt 4.
3. Zum Ausprobieren im Terminal:

   ```bash
   F=https://<ref>.supabase.co/functions/v1/eventfrog-sync
   S=<SYNC_SECRET>
   ```

4. Einrichten in dieser Reihenfolge:

   | Schritt | Aufruf | Danach |
   | --- | --- | --- |
   | Event finden | `curl -H "x-sync-secret: $S" "$F?modus=events"` | `EVENTFROG_EVENT_ID` setzen |
   | Event-Stammdaten | `curl -H "x-sync-secret: $S" "$F?modus=event"` | Titel, Beginn, Ende, Ort prüfen (nicht gespeichert). Der Sync übernimmt sie danach selbst; dann unter **OK → Einstellungen → App** «Nächte und Mahlzeiten anlegen» |
   | Kategorien | `curl -H "x-sync-secret: $S" "$F?modus=kategorien"` | IDs unter **OK → Einstellungen → Ticketkategorien** eintragen; unbekannte Kategorien landen sonst in den Klärungen |
   | Struktur (ohne Personendaten) | `curl -H "x-sync-secret: $S" "$F?modus=struktur"` | Ausgabe an Claude: Feldnamen in `normalize.ts` exakt setzen, Inhalt des QR-Codes klären |
   | Probe (maskiert, ohne Speichern) | `curl -H "x-sync-secret: $S" "$F?modus=probe"` | Kategorie, Ernährung, Zimmerwunsch, Interessen prüfen |
   | Sync | `curl -X POST -H "x-sync-secret: $S" "$F"` | läuft danach alle 15 Min. von selbst (Vault, 3.2) |

5. Formularfragen in Eventfrog: Die App erkennt sie am Fragetext (Tabelle `eventfrog_feld_mapping`, z. B. «ins Zimmer»,
   «Verpflegung», «Unverträglichkeiten», «Pronomen», «Namensschild»). Wird ein Fragetext geändert, auch dort anpassen.
6. Persönliche Rabattcodes für Talents: In Eventfrog anlegen und beim Einladen in der App mitgeben. So wird das
   Talent-Ticket sicher der richtigen Person zugeordnet, auch mit anderer E-Mail.

Während Tests mit echten Tickets: `willkommen_aktiv` auf `false` (**OK → Einstellungen → App**), sonst bekommen
echte Ticketkäufer Mails aus dem Test.

## 3.4 Microsoft 365 (Mailversand)

Alle Mails gehen über Microsoft Graph aus der freigegebenen Mailbox **sportweekend@rainbowsport.ch**.
Gesendete Mails stehen in deren «Gesendete Elemente», Antworten landen dort im Posteingang.

1. Freigegebene Mailbox `sportweekend@rainbowsport.ch` (keine Lizenz nötig). Plus-Adressen
   (`sportweekend+gast1@…`) prüfen: Testmail muss ankommen. Sonst im Exchange Admin Center einschalten.
2. Entra ID → *App-Registrierungen → Neue Registrierung* «SPOWE App Mailversand» (eine pro Umgebung oder eine für beide).
   **Keine** Graph-Berechtigung `Mail.Send` hinzufügen oder zustimmen: Das würde alle Mailboxen freigeben.
   *Zertifikate & Geheimnisse → Neuer geheimer Clientschlüssel*; Ablaufdatum im OK-Kalender eintragen.
3. Berechtigung auf genau diese Mailbox beschränken (Exchange Online PowerShell, Global oder Exchange Admin):

   ```powershell
   Connect-ExchangeOnline
   # AppId = Anwendungs-ID; ObjectId = Objekt-ID unter «Unternehmensanwendungen» (nicht App-Registrierungen!)
   New-ServicePrincipal -AppId <AppId> -ObjectId <ObjectId> -DisplayName "SPOWE App Mailversand"
   New-ManagementScope -Name "SPOWE Absender" -RecipientRestrictionFilter "PrimarySmtpAddress -eq 'sportweekend@rainbowsport.ch'"
   New-ManagementRoleAssignment -App <ObjectId> -Role "Application Mail.Send" -CustomResourceScope "SPOWE Absender"
   Test-ServicePrincipalAuthorization -Identity <ObjectId> -Resource sportweekend@rainbowsport.ch   # InScope = True
   Test-ServicePrincipalAuthorization -Identity <ObjectId> -Resource info@rainbowsport.ch          # InScope = False
   ```

4. SPF, **DKIM** und DMARC für rainbowsport.ch prüfen (sonst landen Mails im Spam).
5. Secrets in Supabase: `M365_TENANT_ID`, `M365_CLIENT_ID`, `M365_CLIENT_SECRET`, `MAIL_ABSENDER=sportweekend@rainbowsport.ch`.

Microsoft begrenzt den Versand (rund 30 Mails pro Minute, 10 000 Empfänger pro Tag). Die App verschickt höchstens
20 pro Minute und wiederholt Fehler nach 2, 6, 18 und 54 Minuten.

## 3.5 eCall (SMS)

1. eCall-Konto (Business) auf den Verein. Im Portal unter *Schnittstellen* die REST-Schnittstelle aktivieren und
   einen eigenen **API-Unterbenutzer** anlegen.
2. **Absender** `SPOWE` (alphanumerisch, höchstens 11 Zeichen) freischalten lassen.
3. **Länder freigeben**: neben CH die Nachbarländer und weitere Herkunftsländer (DE, AT, FR, IT, LI, NL, GB …),
   sonst lehnt eCall mit `AdrCountryNotWhitelisted` ab.
4. Guthaben vor dem Weekend aufladen. Faustregel: 220 Personen × 3 SMS ≈ 700 SMS-Teile.
5. Secrets in Supabase: `ECALL_BENUTZER`, `ECALL_PASSWORT`, `ECALL_ABSENDER=SPOWE`.
6. **OK → Einstellungen → App**: `sms_aktiv=true`, `sms_fenster_von` und `sms_fenster_bis` (z. B. Freitag 12:00 bis
   Sonntag 20:00, Format `2027-09-24 12:00+02`). Ausserhalb gehen nur Notfälle raus.

## 3.6 Cloudflare Pages

Die Web-App läuft als statische Seite auf Cloudflare Pages (Gratisplan). Das DNS bleibt bei Netzone.

1. Cloudflare-Konto auf die Vereinsadresse; eine zweite Person als *Super Administrator* einladen.
2. *Workers & Pages → Create → Pages → Direct Upload*: Projektname **`spowe-app`**, Produktionszweig `main`.
   Beim Anlegen irgendeine Datei hochladen; sie wird beim ersten Ausrollen ersetzt.
3. *My Profile → API Tokens → Create Token → Custom token*: Berechtigung **Account → Cloudflare Pages → Edit**,
   nur dieses Konto. Als `CLOUDFLARE_API_TOKEN` in beide GitHub-Umgebungen.
4. **Eigene Domain (Live), in dieser Reihenfolge:**
   1. Pages-Projekt → *Custom domains → Set up a custom domain* → `spowe.rainbowsport.ch`.
   2. Erst danach bei **Netzone**: **CNAME `spowe` → `spowe-app.pages.dev`**. Umgekehrt gibt es den Fehler 522.
   3. Cloudflare prüft und stellt das Zertifikat aus (meist Minuten, selten bis 24 Stunden).

| Adresse | Was |
| --- | --- |
| `https://spowe.rainbowsport.ch` | Live |
| `https://spowe-app.pages.dev` | Live (zweite Adresse, bewusst offen, siehe 3.7) |
| `https://test.spowe-app.pages.dev` | Test |
| `https://pr-<nummer>.spowe-app.pages.dev` | Vorschau eines Pull Requests |

## 3.7 Cloudflare Access (Testumgebung)

Test und Vorschauen sind nur für **sportweekend@rainbowsport.ch** und **info@rainbowsport.ch** offen.
`dev.spowe.rainbowsport.ch` geht dafür nicht: Access setzt voraus, dass die Domain in Cloudflare verwaltet wird.

1. Cloudflare → *Zero Trust* → Team-Namen wählen (z. B. `rainbowsport`), Plan **Free**.
2. *Settings → Authentication → Login methods*: **One-time PIN** (Code per Mail).
3. Access-Anwendung «SPOWE Test und Vorschauen» (selbst gehostet) für `*.spowe-app.pages.dev`, nur Login per Einmal-Code
   (eingerichtet am 9.12.2026; alternativ *Workers & Pages → spowe-app → Settings → Enable access policy*).
4. *Zero Trust → Access → Applications* → diese Anwendung bearbeiten:
   - **Nicht** `spowe-app.pages.dev` aufnehmen: Laut Cloudflare würde das Login dann auch vor der eigenen Domain
     `spowe.rainbowsport.ch` erscheinen und dort nicht funktionieren. Die Produktionsadresse auf pages.dev zeigt ohnehin Live.
   - Policy: Action **Allow**, Include → **Emails**: `sportweekend@rainbowsport.ch`, `info@rainbowsport.ch`. Sonst nichts.
   - Session Duration 24 Stunden.
5. Prüfen: Test im privaten Browserfenster fragt nach der Mailadresse, `spowe.rainbowsport.ch` nicht.

Für Logins in der Test-App selbst Plus-Adressen verwenden (`sportweekend+gast1@…`, `+talent@`, `+crew@`).

## 3.8 Lokal entwickeln (optional)

```bash
cd app
cp .env.example .env        # VITE_SUPABASE_URL und VITE_SUPABASE_ANON_KEY des Test-Projekts
npm install
npm run dev                 # http://localhost:5173
npm run vorschau            # wie auf Cloudflare (wrangler pages dev)
```

Datenbank lokal (Docker nötig): `supabase start`, dann `supabase db reset` spielt alle Migrationen ein.
