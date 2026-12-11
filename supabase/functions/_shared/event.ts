// Event-Stammdaten für Mails und Kalender – aus unserer DB (event_daten), nie live aus Eventfrog
// deno-lint-ignore-file no-explicit-any
export interface EventInfo { titel: string; beginn: string; ende: string; ort: string }

// Rückfall, falls die DB nichts liefert (entspricht den Startwerten der Migration)
export const EVENT_STANDARD: EventInfo = {
  titel: "SPOWE Filzbach 2027",
  beginn: "2027-09-24T16:00:00+02:00",
  ende: "2027-09-26T16:00:00+02:00",
  ort: "Sportzentrum Kerenzerberg, Filzbach",
};

export async function ladeEvent(db: { rpc: (f: string) => PromiseLike<{ data: any }> }): Promise<EventInfo> {
  try {
    const { data } = await db.rpc("event_daten");
    return {
      titel: data?.titel || EVENT_STANDARD.titel,
      beginn: data?.beginn || EVENT_STANDARD.beginn,
      ende: data?.ende || EVENT_STANDARD.ende,
      ort: data?.ort || EVENT_STANDARD.ort,
    };
  } catch {
    return EVENT_STANDARD;
  }
}

const TZ = "Europe/Zurich";
const teil = (iso: string, sp: "de" | "en", o: Intl.DateTimeFormatOptions) =>
  new Date(iso).toLocaleString(sp === "de" ? "de-CH" : "en-GB", { timeZone: TZ, ...o });

/** «24.–26. September 2027» / «24–26 September 2027» (über Monatsgrenzen ausgeschrieben) */
export function zeitraum(ev: EventInfo, sp: "de" | "en"): string {
  const gleicherMonat = teil(ev.beginn, sp, { month: "numeric", year: "numeric" }) === teil(ev.ende, sp, { month: "numeric", year: "numeric" });
  const t1 = teil(ev.beginn, sp, { day: "numeric" }).replace(".", "");
  const t2 = teil(ev.ende, sp, { day: "numeric" }).replace(".", "");
  if (gleicherMonat) {
    const rest = teil(ev.ende, sp, { month: "long", year: "numeric" });
    return sp === "de" ? `${t1}.–${t2}. ${rest}` : `${t1}–${t2} ${rest}`;
  }
  const lang = { day: "numeric", month: "long" } as const;
  return `${teil(ev.beginn, sp, lang)} – ${teil(ev.ende, sp, { ...lang, year: "numeric" })}`;
}

/** Wochentag des Beginns, z. B. «Freitag» */
export const anreiseTag = (ev: EventInfo, sp: "de" | "en") => teil(ev.beginn, sp, { weekday: "long" });

/** Kurzform fürs Dateinamen/UID: «spowe-filzbach-2027» */
export const slug = (ev: EventInfo) =>
  ev.titel.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "spowe";
