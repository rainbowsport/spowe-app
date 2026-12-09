# SPOWE Event-App

Event-App für das SPOWE (Sportweekend) von Rainbow Sport Zürich im Sportzentrum Kerenzerberg, Filzbach.
Tickets kommen aus Eventfrog; die App übernimmt Onboarding, Pre-Check-in, Programm und Buchungen, Zimmer,
Check-in, Crew, Kommunikation per Mail und SMS sowie «Wer ist dabei».

- **Live:** https://spowe.rainbowsport.ch
- **Test:** https://test.spowe-app.pages.dev (nur sportweekend@ und info@rainbowsport.ch)
- **Kontakt:** sportweekend@rainbowsport.ch

## Dokumentation

Alles Weitere steht in [`docs/`](docs/README.md):

1. [Überblick](docs/1-ueberblick.md)
2. [Start-Checkliste](docs/2-start-checkliste.md) – hier beginnen, wenn die App neu aufgesetzt wird
3. [Einrichtung](docs/3-einrichtung.md)
4. [Funktionen](docs/4-funktionen.md)
5. [Technik](docs/5-technik.md)
6. [Betrieb](docs/6-betrieb.md)
7. [Datenschutz](docs/7-datenschutz.md)
8. [Handout für Vorstand und OK](docs/8-handout-vorstand.md)

Regeln für Änderungen: [`CLAUDE.md`](CLAUDE.md).

## Ordner

| Pfad | Inhalt |
| --- | --- |
| `app/` | Frontend (React, Vite, PWA) |
| `supabase/migrations/` | Datenbank: Schema, Logik, Rechte, Startdaten |
| `supabase/functions/` | Edge Functions: Eventfrog, Mail, SMS, Kalender, Login-Mails, Talent-Einladung |
| `.github/` | Prüfen, Vorschau, Ausrollen, Dependabot |
| `docs/` | Dokumentation |
