// Alle Zeiten in Schweizer Zeit, egal wo das Gerät steht
const TZ = "Europe/Zurich";

export type Lang = "de" | "en";
const loc = (l: Lang) => (l === "en" ? "en-GB" : "de-CH");

export function zeit(iso?: string | null, l: Lang = "de") {
  if (!iso) return "";
  return new Intl.DateTimeFormat(loc(l), { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
export function tag(iso?: string | null, l: Lang = "de") {
  if (!iso) return "";
  return new Intl.DateTimeFormat(loc(l), { timeZone: TZ, weekday: "short", day: "numeric", month: "numeric" }).format(new Date(iso));
}
export function tagLang(iso?: string | null, l: Lang = "de") {
  if (!iso) return "";
  return new Intl.DateTimeFormat(loc(l), { timeZone: TZ, weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));
}
export function datum(iso?: string | null, l: Lang = "de") {
  if (!iso) return "";
  const d = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(iso + "T12:00:00Z") : new Date(iso);
  return new Intl.DateTimeFormat(loc(l), { timeZone: TZ, day: "numeric", month: "long", year: "numeric" }).format(d);
}
export function tagZeit(iso?: string | null, l: Lang = "de") {
  return iso ? `${tag(iso, l)}, ${zeit(iso, l)}` : "";
}
export function von_bis(a?: string | null, b?: string | null, l: Lang = "de") {
  return `${zeit(a, l)}–${zeit(b, l)}`;
}
/** YYYY-MM-DD des Tages in Zürich (zum Gruppieren) */
export function tagSchluessel(iso: string) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date(iso));
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g("year")}-${g("month")}-${g("day")}`;
}

/** Offset von Zürich zu einem Zeitpunkt in Minuten (z. B. 120 im Sommer) */
function zuerichOffset(d: Date) {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(d);
  const g = (t: string) => Number(p.find((x) => x.type === t)!.value);
  const alsUtc = Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second"));
  return Math.round((alsUtc - d.getTime()) / 60000);
}

/** «2027-09-25T09:00» (Zürich) → ISO mit Offset, für <input type="datetime-local"> */
export function lokalZuIso(lokal: string): string | null {
  if (!lokal) return null;
  const [d, t] = lokal.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const [h, min] = t.split(":").map(Number);
  const naiv = Date.UTC(y, m - 1, day, h, min);
  const off = zuerichOffset(new Date(naiv));
  return new Date(naiv - off * 60000).toISOString();
}
/** ISO → «2027-09-25T09:00» in Zürich, für <input type="datetime-local"> */
export function isoZuLokal(iso?: string | null): string {
  if (!iso) return "";
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(new Date(iso));
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g("year")}-${g("month")}-${g("day")}T${g("hour")}:${g("minute")}`;
}

export const chf = (n: number | string | null | undefined) =>
  `CHF ${Number(n ?? 0).toFixed(2).replace(/\.00$/, ".–")}`;

export function name(p?: { anzeigename?: string | null; vorname?: string | null } | null) {
  return (p?.anzeigename || p?.vorname || "").trim();
}

// Telefonnummern: Ländervorwahl + Nummer → +41791234567
export const LAENDER: { code: string; name: string; vorwahl: string }[] = [
  { code: "CH", name: "Schweiz", vorwahl: "41" }, { code: "LI", name: "Liechtenstein", vorwahl: "423" },
  { code: "DE", name: "Deutschland", vorwahl: "49" }, { code: "AT", name: "Österreich", vorwahl: "43" },
  { code: "FR", name: "Frankreich", vorwahl: "33" }, { code: "IT", name: "Italien", vorwahl: "39" },
  { code: "NL", name: "Niederlande", vorwahl: "31" }, { code: "BE", name: "Belgien", vorwahl: "32" },
  { code: "LU", name: "Luxemburg", vorwahl: "352" }, { code: "GB", name: "Grossbritannien", vorwahl: "44" },
  { code: "IE", name: "Irland", vorwahl: "353" }, { code: "ES", name: "Spanien", vorwahl: "34" },
  { code: "PT", name: "Portugal", vorwahl: "351" }, { code: "DK", name: "Dänemark", vorwahl: "45" },
  { code: "SE", name: "Schweden", vorwahl: "46" }, { code: "NO", name: "Norwegen", vorwahl: "47" },
  { code: "FI", name: "Finnland", vorwahl: "358" }, { code: "PL", name: "Polen", vorwahl: "48" },
  { code: "CZ", name: "Tschechien", vorwahl: "420" }, { code: "HU", name: "Ungarn", vorwahl: "36" },
  { code: "US", name: "USA/Kanada", vorwahl: "1" },
];

export function telefonZusammen(vorwahl: string, nummer: string): string | null {
  const n = nummer.replace(/[^\d]/g, "").replace(/^0+/, "");
  return n ? `+${vorwahl}${n}` : null;
}
export function telefonTeilen(e164?: string | null): { vorwahl: string; nummer: string } {
  if (!e164) return { vorwahl: "41", nummer: "" };
  const s = e164.replace(/[^\d+]/g, "").replace(/^00/, "+");
  if (s.startsWith("+")) {
    const v = [...LAENDER].sort((a, b) => b.vorwahl.length - a.vorwahl.length)
      .find((x) => s.slice(1).startsWith(x.vorwahl));
    if (v) return { vorwahl: v.vorwahl, nummer: s.slice(1 + v.vorwahl.length) };
  }
  return { vorwahl: "41", nummer: s.replace(/^\+/, "") };
}
export function telefonPruefen(vorwahl: string, nummer: string): string | null {
  const n = nummer.replace(/[^\d]/g, "").replace(/^0+/, "");
  if (!n) return null;
  if (vorwahl === "41" && !/^7[5-9]\d{7}$/.test(n)) return "Schweizer Handynummern haben 10 Stellen und beginnen mit 07…";
  if (n.length < 6 || n.length > 13) return "Die Nummer scheint nicht zu stimmen";
  return null;
}
