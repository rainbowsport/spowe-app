# 2 Start-Checkliste

Von null bis live, in dieser Reihenfolge. Jeder Punkt verweist auf die Details in [3 Einrichtung](3-einrichtung.md).
Zum Abhaken: `[ ]` durch `[x]` ersetzen oder die Liste ausdrucken.

Zeitbedarf: Teil A–D etwa einen halben Tag, Teil E (Testdurchlauf) zwei bis drei Stunden.

## A Konten und Grundlagen

- [ ] Gemeinsamen Passwortmanager-Ordner «SPOWE-App» fürs OK anlegen. Alles Folgende dort ablegen.
- [ ] Plus-Adressen in Microsoft 365 prüfen: Mail an `sportweekend+test@rainbowsport.ch` kommt im Postfach an. → [3.4](3-einrichtung.md#34-microsoft-365-mailversand)
- [ ] GitHub-Organisation und privates Repo `spowe-app`, Code hochladen, `main` schützen. → [3.1](3-einrichtung.md#31-github)
- [ ] Claude-GitHub-App für die Organisation installieren, nur für `spowe-app`. → [3.1](3-einrichtung.md#31-github)

## B Testumgebung

- [ ] Supabase-Projekt `spowe-test` (EU Frankfurt). → [3.2](3-einrichtung.md#32-supabase)
- [ ] GitHub-Umgebung `test` mit Supabase-Secrets und -Variablen. → [3.2](3-einrichtung.md#32-supabase)
- [ ] Cloudflare-Konto, Pages-Projekt `spowe-app`, API-Token, Variablen in der GitHub-Umgebung `test`. → [3.6](3-einrichtung.md#36-cloudflare-pages)
- [ ] Repo-Variable `AUSROLLEN_AKTIV=true` setzen. → [3.1](3-einrichtung.md#31-github)
- [ ] Erstes Ausrollen: *Actions → Ausrollen → Run workflow*. Job «test» grün, Job «live» ablehnen.
- [ ] Vault-Einträge `projekt_url` und `sync_secret` im SQL-Editor. → [3.2](3-einrichtung.md#32-supabase)
- [ ] Supabase-Einstellungen: Login, Redirect-URLs, Registrierung aus, Send Email Hook. → [3.2](3-einrichtung.md#32-supabase)
- [ ] Microsoft 365: App-Registrierung, Berechtigung nur auf die Mailbox, Secrets in Supabase. → [3.4](3-einrichtung.md#34-microsoft-365-mailversand)
- [ ] eCall: API-Benutzer, Absender, Länder, Guthaben, Secrets. → [3.5](3-einrichtung.md#35-ecall-sms)
- [ ] `APP_URL=https://test.spowe-app.pages.dev` im Test-Projekt. → [3.2](3-einrichtung.md#32-supabase)
- [ ] Cloudflare Access für Test und Vorschauen. → [3.7](3-einrichtung.md#37-cloudflare-access-testumgebung)
- [ ] Prüfen: `https://test.spowe-app.pages.dev` im privaten Fenster fragt nach der Mailadresse; danach erscheint die Login-Seite.

## C Eventfrog anbinden (Test)

- [ ] In Eventfrog ein **Test-Event** «SPOWE Test» mit denselben Ticketkategorien und Formularfragen wie das echte Event (Preis CHF 0 oder Rabattcode 100 %).
- [ ] Neuen API-Key «Organizer API: Read» erstellen und als Secret setzen. → [3.3](3-einrichtung.md#33-eventfrog)
- [ ] `?modus=events` → Event-ID des Test-Events setzen.
- [ ] `?modus=kategorien` → Eventfrog-IDs in der App unter **OK → Einstellungen → Ticketkategorien** eintragen.
- [ ] Ein Testticket kaufen (siehe E1), dann `?modus=struktur` → **Ausgabe an Claude geben**, damit die Feldnamen exakt gesetzt werden.
- [ ] `?modus=probe` → Kategorie, Ernährung, Zimmerwunsch, Pronomen stimmen?

## D Erste Daten in der Test-App

- [ ] Eigene Person zur OK-Rolle machen (einmal SQL). → [3.2](3-einrichtung.md#erste-ok-person)
- [ ] **OK → Einstellungen → Räume** und **Öffnungszeiten** erfassen.
- [ ] **OK → Einstellungen → Buchungsphasen**: eine Phase «frei», die jetzt beginnt.
- [ ] **OK → Infos & FAQ → Kontakte**: OK- und Awareness-Kontakte erfassen und aktivieren.
- [ ] **OK → Infos & FAQ**: FAQ und Texte lesen und anpassen; WhatsApp-Links eintragen.
- [ ] **OK → Zimmer → Zimmer erfassen**: ein paar Testzimmer.
- [ ] **OK → Schichten**: zwei Testschichten.
- [ ] **OK → Einstellungen → App**: `sms_fenster_von` / `_bis` für den Test auf heute setzen.

## E Testdurchlauf

Mit Plus-Adressen, alle Mails landen im Postfach sportweekend@rainbowsport.ch.

| # | Schritt | Erwartet | ✓ |
| --- | --- | --- | --- |
| E1 | Im Test-Event Tickets kaufen: Standard für `sportweekend+gast1@`, Comfort für `+gast2@` mit Zimmerwunsch «gast1», Tagesticket für `+tag@`, Extended Crew für `+crew@` | Nach höchstens 15 Min. in **OK → Übersicht** gezählt | |
| E2 | Postfach prüfen | Je eine Willkommens-Mail mit Login-Button | |
| E3 | Login-Button aus der Mail von `+gast1` | App öffnet eingeloggt, Startseite mit QR-Code | |
| E4 | Namensschild: Name und Pronomen | Vorschau stimmt, Häkchen auf der Startseite | |
| E5 | Pre-Check-in komplett, Handynummer eines echten Handys | «Fast Lane ✓» auf der Startseite | |
| E6 | Login-Seite: Adresse ohne Ticket (z. B. `+niemand@`) | Meldung «kein Ticket gefunden», keine Mail | |
| E7 | **OK → Talents**: `+talent@` einladen; Mail öffnen, Angebot erfassen, Verfügbarkeit setzen | Einladung kommt an; Angebot erscheint in **OK → Programm → Angebote** | |
| E8 | Angebot bestätigen, **Automatisch planen**, übernehmen, «Veröffentlichen», «Buchung freigeben» | Termine im Stundenplan, für Gäste im Programm buchbar | |
| E9 | Kapazität eines Termins auf 1 setzen; `+gast1` bucht, `+gast2` bucht | `+gast2` auf der Warteliste | |
| E10 | `+gast1` storniert | `+gast2` bekommt «Platz frei» per Mail und SMS, kann annehmen | |
| E11 | Termin absagen (Status «Abgesagt») | SMS an Gebuchte, im Programm als abgesagt | |
| E12 | **Ich → Kalender abonnieren** auf einem Handy | Gebuchte Lektionen im Kalender | |
| E13 | **Leute**: `+gast1` macht Profil sichtbar mit Foto, `+gast2` nicht | `+gast2` sieht `+gast1`, aber nicht umgekehrt; Winken geht erst mit sichtbarem Profil | |
| E14 | **OK → Zimmer**: Wünsche auswerten, automatisch verteilen, bestätigen | gast1 und gast2 zusammen; Tagesgast ohne Bett; Gäste sehen das Zimmer nirgends | |
| E15 | **Check-in** auf einem zweiten Handy: QR aus der App von `+gast1` scannen | Name, Zimmer, Fast Lane; Einchecken | |
| E16 | QR-Code des **Eventfrog-Tickets** (PDF/Wallet) scannen | Gleiche Person erkannt (sonst `ticketAusScan` anpassen lassen) | |
| E17 | `+crew` übernimmt Schicht; Captain bestätigt; an der Bar Credits einlösen | Credits gutgeschrieben und abgezogen | |
| E18 | **OK → SMS**: Vorschau und Rundmeldung an «Alle» | Kostenschätzung, SMS kommt an | |
| E19 | In Eventfrog das Ticket von `+gast2` stornieren | Nach dem nächsten Sync: Buchungen frei, Person ohne gültiges Ticket | |
| E20 | Ticket auf eine andere Person übertragen | Neue Person bekommt eine Willkommens-Mail; die alte hat kein gültiges Ticket mehr (Startseite zeigt das an) | |

Was nicht klappt: in einem Chat mit Claude beschreiben (mit Schritt-Nummer); die Korrektur kommt als Pull Request.

## F Sicherheitsprüfung

- [ ] Zwei-Faktor-Anmeldung bei allen Konten (GitHub, Supabase, Cloudflare, Eventfrog, eCall, Microsoft 365), für alle Admins.
- [ ] Sicherheitsprüfung gemäss GitHub-Issue [#15 «Sicherheitsprüfung vor dem Livegang»](https://github.com/rainbowsport/spowe-app/issues/15):
      Rechte pro Rolle gezielt angreifen, Edge Functions, Supabase Security Advisor, Konten. Claude führt sie mit einem separaten
      Prüf-Agenten durch, das OK bestätigt.
- [ ] Alle Befunde behoben (Pull Requests), Issue geschlossen.

## G Live schalten

- [ ] Supabase-Projekt `spowe-live` wie in B (Pro-Plan ab Juni), GitHub-Umgebung `live` mit Pflicht-Freigabe.
- [ ] Cloudflare-Variablen in der Umgebung `live`; eigene Domain `spowe.rainbowsport.ch` im Pages-Projekt, **danach** CNAME bei Netzone. → [3.6](3-einrichtung.md#36-cloudflare-pages)
- [ ] Ausrollen auf Live freigeben.
- [ ] Alle Einstellungen aus B, C und D im Live-Projekt wiederholen, mit dem echten Event und `APP_URL=https://spowe.rainbowsport.ch`.
- [ ] `willkommen_aktiv` erst auf `true`, wenn alles stimmt (sonst gehen sofort Mails an alle bisherigen Ticketkäufer).
- [ ] Datenschutzerklärung auf rainbowsport.ch und SMS-Klausel in den AGB. → [7 Datenschutz](7-datenschutz.md)
- [ ] `sms_fenster_von` / `_bis` auf das Weekend setzen, eCall-Guthaben prüfen.
