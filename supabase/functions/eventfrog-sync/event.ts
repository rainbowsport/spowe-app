// Event-Stammdaten aus der Eventfrog Organizer API lesen (Titel, Beginn, Ende, Ort).
// Die Feldnamen sind nicht verbindlich dokumentiert; wir prüfen mehrere Varianten.
// Prüfen gegen das echte Event: ?modus=event
import type { Json } from "./normalize.ts";

const TZ = "Europe/Zurich";

// Offset von Zürich für ein Datum, z. B. «+02:00» im Sommer
function offset(datum: string, zeit: string): string {
  const probe = new Date(`${datum}T${zeit}:00Z`);
  const teile = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(probe).map((p) => [p.type, p.value]));
  const lokal = Date.UTC(+teile.year, +teile.month - 1, +teile.day, +teile.hour, +teile.minute);
  const min = Math.round((lokal - probe.getTime()) / 60000);
  const v = min >= 0 ? "+" : "-";
  const a = Math.abs(min);
  return `${v}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}

// Datum (+ optional Zeit) aus Eventfrog → ISO mit Zürcher Offset
export function zeitpunkt(wert: unknown, zeit?: unknown): string | null {
  if (typeof wert !== "string" || !wert) return null;
  if (/[zZ]$|[+-]\d{2}:?\d{2}$/.test(wert)) return new Date(wert).toISOString();   // hat schon Zeitzone
  const m = wert.match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);
  if (!m) return null;
  const hhmm = m[2] ?? (typeof zeit === "string" && /^\d{2}:\d{2}/.test(zeit) ? zeit.slice(0, 5) : "00:00");
  return `${m[1]}T${hhmm}:00${offset(m[1], hhmm)}`;
}

const text = (v: unknown): string | null => {
  if (typeof v === "string") return v.trim() || null;
  if (v && typeof v === "object") {
    const o = v as Json;
    return text(o.de ?? o.title ?? o.name ?? Object.values(o).find((x) => typeof x === "string"));
  }
  return null;
};

export interface EventStamm { titel: string | null; beginn: string | null; ende: string | null; ort: string | null }

export function eventStammdaten(e: Json, titel: (o: Json) => string): EventStamm {
  const orte = (e.locations ?? e.location ?? e.venue) as Json | Json[] | undefined;
  const ort0 = Array.isArray(orte) ? orte[0] : orte;
  const ortName = ort0 ? text((ort0 as Json).title ?? (ort0 as Json).name ?? ort0) : text(e.locationName);
  const ortStadt = ort0 ? text((ort0 as Json).city ?? ((ort0 as Json).address as Json | undefined)?.city) : null;
  return {
    titel: titel(e) || null,
    beginn: zeitpunkt(e.begin ?? e.beginDate ?? e.startDate ?? e.start, e.beginTime ?? e.startTime),
    ende: zeitpunkt(e.end ?? e.endDate ?? e.stopDate, e.endTime),
    ort: ortName && ortStadt && !ortName.includes(ortStadt) ? `${ortName}, ${ortStadt}` : ortName,
  };
}
