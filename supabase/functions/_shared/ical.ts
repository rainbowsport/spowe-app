// iCalendar (RFC 5545) für das persönliche Kalender-Abo
import { EVENT_STANDARD, type EventInfo, slug } from "./event.ts";

export interface Eintrag {
  uid: string; art: string; titel: string; beschreibung: string | null; ort: string | null;
  start: string; ende: string; abgesagt: boolean; geaendert: string; sprache?: string;
}

const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Text nach RFC 5545 maskieren */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

/** Zeilen auf 75 Bytes falten (UTF-8-sicher) */
function falte(zeile: string): string {
  const enc = new TextEncoder();
  if (enc.encode(zeile).length <= 75) return zeile;
  const teile: string[] = [];
  let akt = "", max = 75;
  for (const z of zeile) {
    if (enc.encode(akt + z).length > max) { teile.push(akt); akt = z; max = 74; } else akt += z;
  }
  teile.push(akt);
  return teile.join("\r\n ");
}

export function baueKalender(eintraege: Eintrag[], sprache: "de" | "en", appUrl: string, ev: EventInfo = EVENT_STANDARD): string {
  const jetzt = utc(new Date().toISOString());
  const z: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Rainbow Sport Zuerich//SPOWE App//DE",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(ev.titel)} – ${sprache === "en" ? "my schedule" : "meine Termine"}`,
    "X-WR-TIMEZONE:Europe/Zurich",
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",      // Wunsch an den Kalender: stündlich aktualisieren
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const e of eintraege) {
    if (!e.start || !e.ende) continue;
    const beschr = [e.beschreibung ?? "", `${sprache === "en" ? "Details" : "Details"}: ${appUrl}`]
      .filter(Boolean).join("\n\n");
    z.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}@${slug(ev)}`,
      `DTSTAMP:${jetzt}`,
      `LAST-MODIFIED:${utc(e.geaendert)}`,
      `DTSTART:${utc(e.start)}`,
      `DTEND:${utc(e.ende)}`,
      `SUMMARY:${esc((e.abgesagt ? (sprache === "en" ? "CANCELLED: " : "ABGESAGT: ") : "") + e.titel)}`,
      `DESCRIPTION:${esc(beschr)}`,
      ...(e.ort ? [`LOCATION:${esc(e.ort)}`] : []),
      `STATUS:${e.abgesagt ? "CANCELLED" : "CONFIRMED"}`,
      `CATEGORIES:${e.art.toUpperCase()}`,
      "TRANSP:" + (e.art === "weekend" ? "TRANSPARENT" : "OPAQUE"),
      // Erinnerung 15 Min. vorher, nicht für den ganzen Weekend-Block
      ...(e.art !== "weekend" && !e.abgesagt
        ? ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(e.titel)}`, "TRIGGER:-PT15M", "END:VALARM"]
        : []),
      "END:VEVENT",
    );
  }
  z.push("END:VCALENDAR");
  return z.map(falte).join("\r\n") + "\r\n";
}
