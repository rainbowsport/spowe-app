import { anreiseTag, EVENT_STANDARD, type EventInfo, zeitraum } from "./event.ts";
// Mailvorlagen DE/EN im Stil des App-Entwurfs (weisser Grund, Violett, Regenbogenstreifen).
// E-Mail-taugliches HTML: Tabellen-Layout, Inline-Styles, keine externen Bilder oder Schriften.
// Platzhalter in [ECKIGEN KLAMMERN] vor dem Livegang ersetzen.

export type Sprache = "de" | "en";
export type Vorlage =
  | "willkommen" | "erinnerung_precheckin" | "buchung_offen" | "platz_frei"     // aus mail_ausgang
  | "login" | "talent_einladung";                                                 // aus dem Auth-Hook

export interface MailDaten {
  vorname?: string;
  kategorie?: string;
  frist?: string;       // ISO-Datum oder Zeitstempel
  titel?: string;       // Termin
  start?: string;       // Termin-Beginn
  bis?: string;         // Ende der Buchungsphase
  max?: number | null;  // Buchungen pro Person in der Phase
  link: string;         // Login- oder App-Link
  code?: string;        // Einmal-Code zum Eintippen (installierte App auf dem iPhone)
}

export interface Mail { betreff: string; html: string; text: string; }

const FARBE = { text: "#16131F", leise: "#5A566A", akzent: "#4B2FD6", grund: "#EEF0F4", karte: "#FFFFFF", box: "#F6F5FA" };
const REGENBOGEN = ["#E40303", "#FF8C00", "#FFED00", "#008026", "#004DFF", "#750787"];

const esc = (s: unknown) =>
  String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const TZ = "Europe/Zurich";
export function datum(iso: string | undefined, sp: Sprache, mitZeit = false): string {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? iso + "T12:00:00Z" : iso);
  const opt: Intl.DateTimeFormatOptions = { timeZone: TZ, weekday: "long", day: "numeric", month: "long" };
  if (mitZeit) Object.assign(opt, { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleString(sp === "de" ? "de-CH" : "en-GB", opt);
}

interface Inhalt {
  betreff: string;
  titel: string;
  absaetze: string[];      // bereits escaped, dürfen <strong> enthalten
  knopf: string;
  hinweis?: string;        // kleiner Text unter dem Knopf
  box?: { titel: string; text: string };
}

function rahmen(sp: Sprache, i: Inhalt, link: string, ev: EventInfo): Mail {
  const streifen = REGENBOGEN.map((c) => `<td style="height:6px;background:${c};font-size:0;line-height:0">&nbsp;</td>`).join("");
  const p = (t: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.55;color:${FARBE.text}">${t}</p>`;
  const html = `<!doctype html>
<html lang="${sp}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(i.betreff)}</title></head>
<body style="margin:0;padding:0;background:${FARBE.grund}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FARBE.grund}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:584px;background:${FARBE.karte};border-radius:12px;overflow:hidden;font-family:Inter,Segoe UI,Helvetica,Arial,sans-serif">
<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${streifen}</tr></table></td></tr>
<tr><td style="padding:32px 36px 12px">
<p style="margin:0 0 16px;font-size:13px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:${FARBE.leise}">${esc(ev.titel)} · ${esc(zeitraum(ev, sp))}</p>
<h1 style="margin:0 0 20px;font-size:28px;line-height:1.2;color:${FARBE.text}">${i.titel}</h1>
${i.absaetze.map(p).join("\n")}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:4px 0 16px"><tr><td style="background:${FARBE.akzent};border-radius:10px">
<a href="${esc(link)}" style="display:inline-block;padding:14px 26px;color:#FFFFFF;font-size:16px;font-weight:600;text-decoration:none">${esc(i.knopf)}</a>
</td></tr></table>
${i.hinweis ? `<p style="margin:0 0 20px;font-size:13px;line-height:1.5;color:${FARBE.leise}">${i.hinweis}</p>` : ""}
${i.box ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${FARBE.box};border-radius:10px;margin:0 0 20px"><tr><td style="padding:16px 18px">
<p style="margin:0 0 6px;font-size:14px;font-weight:600;color:${FARBE.text}">${i.box.titel}</p>
<p style="margin:0;font-size:14px;line-height:1.5;color:#3D394A">${i.box.text}</p></td></tr></table>` : ""}
</td></tr>
<tr><td style="background:${FARBE.box};padding:18px 36px;font-size:12px;line-height:1.6;color:${FARBE.leise}">
${sp === "de"
    ? `Rainbow Sport Zürich · ${esc(ev.titel)}, ${esc(ev.ort)}<br>Fragen? Antworte einfach auf diese Mail.`
    : `Rainbow Sport Zürich · ${esc(ev.titel)}, ${esc(ev.ort)}<br>Questions? Just reply to this email.`}
</td></tr>
</table></td></tr></table></body></html>`;

  const klar = (s: string) => s.replace(/<[^>]+>/g, "")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const text = [
    klar(i.titel), "",
    ...i.absaetze.map(klar), "",
    `${i.knopf}: ${link}`,
    i.hinweis ? "\n" + klar(i.hinweis) : "",
    i.box ? `\n${klar(i.box.titel)}\n${klar(i.box.text)}` : "",
    "", "Rainbow Sport Zürich",
  ].join("\n");
  return { betreff: i.betreff, html, text };
}

export function baueMail(v: Vorlage, sp: Sprache, d: MailDaten, ev: EventInfo = EVENT_STANDARD): Mail {
  const titel = ev.titel;
  const tagAn = anreiseTag(ev, sp);
  const n = esc(d.vorname || (sp === "de" ? "du" : "there"));
  const de = sp === "de";
  const loginHinweis = de
    ? "Der Knopf meldet dich direkt an, ohne Passwort. Er ist 24 Stunden gültig; danach forderst du in der App einfach einen neuen Link an."
    : "The button signs you in directly, no password needed. It is valid for 24 hours; after that, request a new link in the app.";

  switch (v) {
    case "willkommen":
      return rahmen(sp, {
        betreff: de ? `Willkommen beim ${titel} – richte jetzt deinen Zugang ein` : `Welcome to ${titel} – set up your access`,
        titel: de ? `Hallo ${n}, schön bist du dabei!` : `Hi ${n}, great to have you!`,
        absaetze: [
          de
            ? `Dein Ticket${d.kategorie ? ` <strong>${esc(d.kategorie)}</strong>` : ""} ist bestätigt. Damit am ${esc(tagAn)} beim Ankommen alles schnell geht, richte jetzt deinen Zugang zur SPOWE-App ein. Das dauert etwa fünf Minuten.`
            : `Your ticket${d.kategorie ? ` <strong>${esc(d.kategorie)}</strong>` : ""} is confirmed. To make arrival on ${esc(tagAn)} quick, please set up your access to the SPOWE app now. It takes about five minutes.`,
          de
            ? "In der App wählst du, was auf deinem Namensschild steht, prüfst Anreise, Essen und Unverträglichkeiten und sagst uns, ob du in einer Crew-Schicht mithilfst."
            : "In the app you choose what goes on your name badge, check travel, food and allergies, and let us know whether you’d like to help in a crew shift.",
        ],
        knopf: de ? "Jetzt einrichten" : "Set up now",
        hinweis: loginHinweis,
        box: d.frist ? { titel: de ? `Bitte bis ${esc(datum(d.frist, sp))} erledigen` : `Please complete by ${esc(datum(d.frist, sp))}`,
          text: de ? `Wer den Pre-Check-in abgeschlossen hat, nimmt am ${esc(tagAn)} die Fast Lane: Code zeigen, Schlüssel holen, fertig.`
            : `Once your pre-check-in is done, you take the fast lane on ${esc(tagAn)}: show your code, get your key, done.` } : undefined,
      }, d.link, ev);

    case "erinnerung_precheckin":
      return rahmen(sp, {
        betreff: de ? `Erinnerung: Pre-Check-in bis ${datum(d.frist, sp)}` : `Reminder: pre-check-in by ${datum(d.frist, sp)}`,
        titel: de ? `${n}, dein Pre-Check-in fehlt noch` : `${n}, your pre-check-in is still open`,
        absaetze: [de
          ? `Bitte erledige ihn bis <strong>${esc(datum(d.frist, sp))}</strong>. Es dauert nur ein paar Minuten, und am ${esc(tagAn)} nimmst du dann die Fast Lane statt den Help Desk.`
          : `Please complete it by <strong>${esc(datum(d.frist, sp))}</strong>. It only takes a few minutes, and on ${esc(tagAn)} you’ll use the fast lane instead of the help desk.`],
        knopf: de ? "Pre-Check-in öffnen" : "Open pre-check-in",
        hinweis: loginHinweis,
      }, d.link, ev);

    case "buchung_offen":
      return rahmen(sp, {
        betreff: de ? "Das Sportprogramm ist offen – sichere dir deine Lektionen" : "Sports programme is open – book your sessions",
        titel: de ? "Jetzt Lektionen buchen" : "Book your sessions now",
        absaetze: [
          de ? `Hallo ${n}, die Buchung für das Sportprogramm ist offen.` : `Hi ${n}, booking for the sports programme is now open.`,
          d.max
            ? (de ? `In dieser ersten Runde kannst du bis zu <strong>${d.max} Lektionen</strong> buchen${d.bis ? ` (bis ${esc(datum(d.bis, sp))})` : ""}. Danach öffnen wir die restlichen Plätze für alle.`
              : `In this first round you can book up to <strong>${d.max} sessions</strong>${d.bis ? ` (until ${esc(datum(d.bis, sp))})` : ""}. After that, remaining places open to everyone.`)
            : (de ? "Ist eine Lektion voll, setzt dich die App auf die Warteliste und meldet sich, sobald ein Platz frei wird."
              : "If a session is full, the app puts you on the waiting list and lets you know when a place opens up."),
        ],
        knopf: de ? "Programm ansehen" : "View programme",
        hinweis: loginHinweis,
      }, d.link, ev);

    case "platz_frei":
      return rahmen(sp, {
        betreff: de ? `Platz frei: ${d.titel ?? "Lektion"}` : `Place available: ${d.titel ?? "session"}`,
        titel: de ? "Ein Platz ist frei geworden" : "A place has opened up",
        absaetze: [
          de
            ? `Hallo ${n}, in <strong>${esc(d.titel)}</strong> am ${esc(datum(d.start, sp, true))} ist ein Platz für dich frei.`
            : `Hi ${n}, a place in <strong>${esc(d.titel)}</strong> on ${esc(datum(d.start, sp, true))} is available for you.`,
          de
            ? `Bitte bestätige ihn bis <strong>${esc(datum(d.frist, sp, true))}</strong>. Danach geht er an die nächste Person auf der Warteliste.`
            : `Please confirm by <strong>${esc(datum(d.frist, sp, true))}</strong>. After that it goes to the next person on the waiting list.`,
        ],
        knopf: de ? "Platz annehmen" : "Accept place",
        hinweis: loginHinweis,
      }, d.link, ev);

    case "talent_einladung":
      return rahmen(sp, {
        betreff: de ? `Deine Einladung als Talent beim ${titel}` : `Your invitation as a talent at ${titel}`,
        titel: de ? `Hallo ${n}, danke fürs Mitgestalten!` : `Hi ${n}, thanks for shaping the weekend!`,
        absaetze: [
          de
            ? `Wir freuen uns, dass du am ${esc(titel)} eine Lektion, einen Workshop oder einen Talk anbieten möchtest. In der App erfasst du deine Angebote, deine Verfügbarkeit und was du an Material und Raum brauchst.`
            : `We’re delighted you’d like to offer a session, workshop or talk at ${esc(titel)}. In the app you enter your offers, your availability and what you need in terms of equipment and space.`,
          de
            ? "Das Programme-Team plant danach alle Angebote und meldet sich bei dir mit Zeit und Raum."
            : "The programme team then schedules all offers and gets back to you with time and room.",
        ],
        knopf: de ? "Angebote erfassen" : "Enter your offers",
        hinweis: de
          ? "Der Knopf meldet dich direkt an, ohne Passwort. Funktioniert er nicht mehr, forderst du in der App einen neuen Link an."
          : "The button signs you in directly, no password needed. If it no longer works, request a new link in the app.",
      }, d.link, ev);

    case "login":
    default:
      return rahmen(sp, {
        betreff: de ? "Dein Anmeldelink für die SPOWE-App" : "Your sign-in link for the SPOWE app",
        titel: de ? "Hier ist dein Anmeldelink" : "Here’s your sign-in link",
        absaetze: [de
          ? `Hallo ${n}, mit dem Knopf meldest du dich in der SPOWE-App an. Hast du keinen Link angefordert, kannst du diese Mail ignorieren.`
          : `Hi ${n}, use the button to sign in to the SPOWE app. If you didn’t request a link, you can ignore this email.`],
        knopf: de ? "Anmelden" : "Sign in",
        hinweis: de ? "Der Link ist 24 Stunden gültig und funktioniert nur einmal." : "The link is valid for 24 hours and works only once.",
        box: d.code ? {
          titel: de ? `Oder Code eingeben: ${esc(d.code)}` : `Or enter this code: ${esc(d.code)}`,
          text: de ? "Hast du die SPOWE-App auf dem Startbildschirm, tipp den Code dort auf der Anmeldeseite ein. So bleibst du in der App angemeldet."
            : "If you have the SPOWE app on your home screen, type the code on its sign-in page. That keeps you signed in inside the app.",
        } : undefined,
      }, d.link, ev);
  }
}
