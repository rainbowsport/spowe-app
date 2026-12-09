# Repo und Ausrollen einrichten (einmalig)

Reihenfolge: GitHub → Supabase Test → Cloudflare → Durchlauf mit Test-Event → Supabase Live.
Alle Konten auf eine Vereinsadresse (z. B. sportweekend@rainbowsport.ch), mindestens zwei Admins pro Dienst.

## 1. GitHub

1. Organisation anlegen: github.com → *Your organizations* → *New organization* → Free, Name z. B. `rainbowsport-zuerich`.
   Zweite Person aus dem OK als Owner einladen.
2. Privates Repo `spowe-app` anlegen (leer, ohne README).
3. Inhalt hochladen. Im entpackten Ordner:

   ```bash
   git remote add origin https://github.com/rainbowsport-zuerich/spowe-app.git
   git push -u origin main
   ```

4. *Settings → Branches → Add branch ruleset* für `main`: Pull Request verlangen, Status-Checks «Prüfen» müssen grün sein.
5. *Settings → Code security*: Dependabot alerts und security updates einschalten.
6. Damit Claude Änderungen als Pull Request einreichen kann: die Claude-GitHub-App für die Organisation installieren
   und nur für `spowe-app` freigeben (Claude fragt beim ersten Mal danach).

## 2. Supabase (zuerst Test, später Live)

1. supabase.com → Organisation «Rainbow Sport Zürich» → *New project* `spowe-test`, Region **Central EU (Frankfurt)**.
   Das Datenbank-Passwort sicher im Passwortmanager ablegen.
2. *Account → Access Tokens* → Token «GitHub Actions» erstellen.
3. In GitHub: *Settings → Environments* → `test` anlegen:
   - Secrets: `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`
   - Variable: `SUPABASE_PROJECT_REF` (steht in der Projekt-URL)
4. Erst wenn auch Cloudflare (Abschnitt 3) eingerichtet ist: *Actions → Ausrollen → Run workflow*. Danach sind Datenbank, Edge Functions und Frontend im Test.
   Den Job «live» beim ersten Mal ablehnen (Environment `live` existiert erst später).
5. Restliche Einstellungen und Secrets (Eventfrog, Microsoft 365, eCall, Cron) gemäss `README.md`.
6. Für Live dasselbe mit Projekt `spowe-live`, Environment `live` mit **Required reviewers** (z. B. Matthias + 1 OK-Person).
   Live-Projekt während der Saison (ca. Juni–Oktober) im **Pro-Plan**: keine Stilllegung, tägliche Backups.

## 3. Cloudflare Pages (Frontend)

Das Frontend läuft als statische Seite auf Cloudflare Pages (Gratisplan reicht). Das DNS von rainbowsport.ch bleibt beim
bisherigen Anbieter; es braucht nur einen CNAME-Eintrag. Ausgerollt wird nur über GitHub Actions.

1. Cloudflare-Konto auf die Vereinsadresse, zweite Person als Super Administrator einladen.
2. *Workers & Pages → Create → Pages → Direct Upload*, Projektname **`spowe-app`**, Produktionszweig `main`.
   Beim Anlegen eine beliebige Datei hochladen (wird beim ersten Ausrollen ersetzt).
3. *My Profile → API Tokens → Create Token → Custom token*: Berechtigung *Account → Cloudflare Pages → Edit*, nur dieses Konto.
4. In beiden GitHub-Umgebungen (`test`, `live`):
   - Secret `CLOUDFLARE_API_TOKEN`
   - Variablen `CLOUDFLARE_ACCOUNT_ID` (Cloudflare → *Account ID*),
     `VITE_SUPABASE_URL` und `VITE_SUPABASE_ANON_KEY` des jeweiligen Supabase-Projekts
5. **Domain, in dieser Reihenfolge:**
   1. Pages-Projekt → *Custom domains → Set up a custom domain* → `spowe.rainbowsport.ch`.
   2. Erst danach beim DNS-Anbieter (Netzone) einen Eintrag anlegen: **CNAME `spowe` → `spowe-app.pages.dev`**.
      Umgekehrt (CNAME zuerst) zeigt Cloudflare den Fehler 522.
   3. Cloudflare prüft den Eintrag und stellt das HTTPS-Zertifikat aus (meist innert Minuten, selten bis 24 Stunden).
6. In Supabase *Authentication → URL Configuration → Redirect URLs* ergänzen:
   - Test-Projekt: `https://*.spowe-app.pages.dev/**`
   - Live-Projekt: `https://spowe.rainbowsport.ch/**`

Adressen: Live `https://spowe.rainbowsport.ch` (auch `spowe-app.pages.dev`), Test `https://test.spowe-app.pages.dev`,
Vorschau pro Pull Request `https://pr-<nummer>.spowe-app.pages.dev`.

## 4. Testumgebung schützen (Cloudflare Access)

Test- und Vorschau-Adressen (`test.spowe-app.pages.dev`, `pr-<nummer>.spowe-app.pages.dev`) sind nur für
**sportweekend@rainbowsport.ch** und **info@rainbowsport.ch** zugänglich. Live (`spowe.rainbowsport.ch`) bleibt offen.

Eine eigene Adresse wie `dev.spowe.rainbowsport.ch` lässt sich mit Access nicht schützen, solange das DNS bei Netzone liegt
(Access verlangt, dass die Domain in Cloudflare verwaltet wird). Deshalb bleibt die Testumgebung auf `*.spowe-app.pages.dev`.

1. Cloudflare → *Zero Trust* → Team-Namen wählen (z. B. `rainbowsport`), Plan **Free** (bis 50 Personen, keine Kosten).
2. *Settings → Authentication → Login methods*: **One-time PIN** aktivieren. Der Code kommt per Mail an die Adresse.
3. *Workers & Pages → spowe-app → Settings → General → Access policy → Enable access policy*.
   Damit legt Cloudflare eine Access-Anwendung für alle Vorschau-Adressen `*.spowe-app.pages.dev` an.
4. *Zero Trust → Access → Applications* → die neue Anwendung bearbeiten:
   - Zusätzlich den Hostnamen `spowe-app.pages.dev` aufnehmen (Live soll nur über `spowe.rainbowsport.ch` laufen).
   - Policy ersetzen: Action **Allow**, Include → **Emails**: `sportweekend@rainbowsport.ch`, `info@rainbowsport.ch`.
     Sonst keine Regel (insbesondere nicht «Everyone» oder eine ganze Domain).
   - Session Duration: 24 Stunden.
5. Prüfen: `https://test.spowe-app.pages.dev` in einem privaten Browserfenster öffnen → Cloudflare fragt nach der Mailadresse.
   `https://spowe.rainbowsport.ch` öffnet ohne Abfrage.

Im **Test-Projekt von Supabase**: `supabase secrets set APP_URL=https://test.spowe-app.pages.dev`, damit Login-Links in
Test-Mails auf die Testumgebung zeigen und nicht auf Live.

**Mehrere Testpersonen:** Für Logins in der App selbst Plus-Adressen verwenden, z. B. `sportweekend+gast1@rainbowsport.ch`,
`sportweekend+talent@rainbowsport.ch`. Microsoft 365 stellt sie ins gleiche Postfach. Die Cloudflare-Abfrage davor läuft
immer mit einer der beiden freigegebenen Adressen.

## Ablauf einer Änderung

1. Branch + Pull Request (von Hand, durch Claude oder Dependabot).
2. GitHub prüft automatisch (Frontend-Build, Migrationen auf leerer DB, Edge Functions) und lädt eine Vorschau
   `https://pr-<nummer>.spowe-app.pages.dev` hoch; der Link steht im Pull Request. Sie nutzt die Test-Datenbank,
   aber ohne die neuen Migrationen des Pull Requests (die kommen erst beim Merge auf Test).
3. Merge auf `main` → Datenbank, Edge Functions und Frontend gehen auf **Test** (`https://test.spowe-app.pages.dev`).
4. Im Test kurz prüfen, dann im Tab *Actions* den Job **live** freigeben: zuerst die Datenbank, dann das Frontend.

Rückgängig machen: Frontend in Cloudflare unter *Workers & Pages → spowe-app → Deployments* bei der vorherigen Version «Rollback» wählen.
Datenbank: neue Migration, die die Änderung zurücknimmt (Pull Request).
