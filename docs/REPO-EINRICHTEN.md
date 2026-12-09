# Repo und Ausrollen einrichten (einmalig)

Reihenfolge: GitHub → Supabase Test → Netlify → Durchlauf mit Test-Event → Supabase Live.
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
4. *Actions → Ausrollen → Run workflow*. Danach sind Datenbank und Edge Functions im Testprojekt.
   Den Job «live» beim ersten Mal ablehnen (Environment `live` existiert erst später).
5. Restliche Einstellungen und Secrets (Eventfrog, Microsoft 365, eCall, Cron) gemäss `README.md`.
6. Für Live dasselbe mit Projekt `spowe-live`, Environment `live` mit **Required reviewers** (z. B. Matthias + 1 OK-Person).
   Live-Projekt während der Saison (ca. Juni–Oktober) im **Pro-Plan**: keine Stilllegung, tägliche Backups.

## 3. Netlify

1. app.netlify.com → *Add new site → Import from Git* → GitHub → `spowe-app`. Die Einstellungen kommen aus `netlify.toml`.
2. *Site configuration → Environment variables* (je Deploy-Kontext):
   - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`
   - Production → Live-Projekt, Deploy Previews und Branch deploys → Test-Projekt
3. *Domain management → Add domain* `spowe.rainbowsport.ch`. Beim DNS von rainbowsport.ch: CNAME `spowe` → `<site>.netlify.app`.
   HTTPS stellt Netlify automatisch aus.

## Ablauf einer Änderung

1. Branch + Pull Request (von Hand, durch Claude oder Dependabot).
2. GitHub prüft automatisch (Frontend-Build, Migrationen auf leerer DB, Edge Functions), Netlify erstellt eine Vorschau.
3. Merge auf `main` → Frontend geht live, Datenbank/Functions werden auf **Test** ausgerollt.
4. Im Test kurz prüfen, dann im Tab *Actions* den Job **live** freigeben.

Achtung: Das Frontend geht beim Merge sofort live, die Datenbank erst nach Freigabe. Braucht eine Änderung neue
Datenbankfelder, zuerst die Migration allein mergen und auf Live freigeben, dann das Frontend.
