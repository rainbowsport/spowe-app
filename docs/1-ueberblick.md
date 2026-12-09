# 1 Überblick

## Wozu die App

Das SPOWE ist das Sportweekend von Rainbow Sport Zürich im Sportzentrum Kerenzerberg, Filzbach (2027: 24.–26. September,
rund 220 Personen). Tickets, Zahlung und Storno laufen über **Eventfrog**. Alles, was nach dem Ticketkauf kommt,
übernimmt die App:

- **Vor dem Weekend:** Willkommens-Mail mit Login, Namensschild (Name und Pronomen), Pre-Check-in (Anreise, Essen,
  Einwilligungen, Handynummer, Crew-Bereitschaft), Programm ansehen und Lektionen buchen, Warteliste,
  Kalender-Abo, «Wer ist dabei».
- **Für die Talents:** Login schon vor dem Ticketkauf, Angebote und Verfügbarkeit selbst erfassen, Einsätze bestätigen.
- **Für das OK:** Stundenplan mit automatischem Vorschlag, Zimmerplanung mit automatischer Verteilung,
  Klärungsfälle aus Eventfrog, Crew-Schichten, Infos und FAQ pflegen, Küchenzahlen, Namensschilder drucken.
- **Am Weekend:** Check-in mit QR-Scanner und Fast Lane, Anwesenheit in den Lektionen, Nachrücken von der Warteliste
  per SMS, Crew-Credits an der Bar, SMS-Rundmeldungen, Live-Übersicht.
- **Danach:** Feedback, automatische Löschung von Gesundheitsdaten und Social-Profilen.

Bewusst **nicht** in der App: Ticketverkauf und Zahlung (Eventfrog), WhatsApp-Gruppen (die App zeigt nur die
Einladungslinks), und die Zimmerzuteilung für Gäste (sie erfahren ihr Zimmer erst beim Check-in).

## Rollen

Eine Person kann mehrere Rollen haben. Was jemand in der App sieht, hängt nur an den Rollen.

| Rolle | Woher | Kann zusätzlich |
| --- | --- | --- |
| Gast | Ticket aus Eventfrog | – (alle Grundfunktionen) |
| Talent, Professional Talent | Einladung durch Programme, später Talent-Ticket | Angebote erfassen, Verfügbarkeit, Einsätze, Anwesenheit |
| Extended Crew | Ticket «Extended Crew» | Schichten übernehmen |
| Crew | vom OK vergeben, optional mit Bereich (z. B. `bar`, `check_in`) | Schichten, Check-in-Desk, Bar (mit Bereich `bar`) |
| Captain | vom OK vergeben | Schichten planen und Einsätze bestätigen, SMS an die eigene Crew |
| Hospitality | vom OK vergeben | Zimmer, Klärungen, Küche und Allergien, Namensschilder |
| Programme | vom OK vergeben | Stundenplan, Angebote, Talents einladen, Räume, Buchungsphasen |
| Finanzen | vom OK vergeben | Credits einsehen und an der Bar einlösen |
| OK | Ticket «OK» oder vom OK vergeben | alles inklusive Rollen, Infos, Einstellungen, Meldungen, Notfall-SMS |

## Aufbau

```mermaid
flowchart LR
  EF[Eventfrog<br/>Tickets, Zahlung] -- Organizer API, alle 15 Min. --> SB
  subgraph SB[Supabase, EU Frankfurt]
    DB[(PostgreSQL<br/>Daten, Logik, Rechte)]
    FN[Edge Functions]
    AU[Login per Mail-Link]
    ST[Fotos]
  end
  FN -- Microsoft Graph --> M365[Microsoft 365<br/>sportweekend@rainbowsport.ch]
  FN -- REST --> EC[eCall<br/>SMS]
  APP[Web-App<br/>spowe.rainbowsport.ch<br/>Cloudflare Pages] --> SB
  KAL[Kalender-Apps] -- iCal-Abo --> FN
  GH[GitHub<br/>Code, Prüfung, Ausrollen] --> SB
  GH --> APP
```

- **Supabase** ist das Herz: Datenbank mit der ganzen Logik (Buchen, Warteliste, Zuordnung der Tickets),
  den Rechten (jede Abfrage wird gegen die Rolle geprüft), dem Login und den Edge Functions.
- **Die Web-App** ist eine statische Seite ohne eigenen Server. Sie läuft im Browser, lässt sich auf dem Handy
  installieren und spricht direkt mit Supabase.
- **GitHub** hält den Code. Jede Änderung wird automatisch geprüft und erst nach Freigabe live geschaltet.

## Umgebungen

| | Test | Live |
| --- | --- | --- |
| Adresse | `test.spowe-app.pages.dev` | `spowe.rainbowsport.ch` |
| Zugang | nur sportweekend@ und info@rainbowsport.ch (Cloudflare Access) | alle mit Ticket |
| Supabase-Projekt | `spowe-test` (Gratisplan) | `spowe-live` (Pro während der Saison) |
| Eventfrog | Test-Event | SPOWE 2027 |
| Neue Version | automatisch nach jedem Merge | nach Freigabe im Tab «Actions» |

Zusätzlich hat jeder Pull Request eine eigene Vorschau unter `pr-<nummer>.spowe-app.pages.dev` (mit der Test-Datenbank).

## Dienste, Konten und Kosten

Alle Konten laufen auf eine Vereinsadresse (sportweekend@rainbowsport.ch), mit mindestens zwei Personen als Admin.
Zugänge liegen im gemeinsamen Passwortmanager des OK.

| Dienst | Wofür | Kosten (Stand Dezember 2026, ohne Gewähr) |
| --- | --- | --- |
| Supabase | Datenbank, Login, Edge Functions, Fotos | Test gratis; Live im Pro-Plan ab 25 USD pro Monat, nur ca. Juni–Oktober (Gratisprojekte werden nach einer Woche ohne Nutzung pausiert) |
| Cloudflare Pages + Access | Web-App, Schutz der Testumgebung | gratis |
| GitHub | Code, Prüfung, Ausrollen | gratis (Organisation, privates Repo) |
| Eventfrog | Tickets, Organizer API | bestehender Vertrag |
| Microsoft 365 | Mailversand aus der freigegebenen Mailbox | bestehender Tenant, keine Zusatzlizenz |
| eCall | SMS | pro SMS-Teil, in der App mit ca. CHF 0.10 gerechnet |
| Netzone | DNS (CNAME `spowe`) | bestehend |

Grob gerechnet: rund 125 USD Supabase pro Jahr plus SMS nach Verbrauch.
