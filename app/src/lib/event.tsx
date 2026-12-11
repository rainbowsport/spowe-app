import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { db } from "./supabase";

// Event-Stammdaten (Titel, Beginn, Ende, Ort) aus unserer DB (event_daten).
// Der Eventfrog-Sync hält sie aktuell; die App fragt Eventfrog nie direkt ab.

export interface EventDaten {
  titel: string;
  beginn: string;          // ISO mit Zeitzone
  ende: string;
  ort: string;
  aus_eventfrog: boolean;
  aktualisiert: string | null;
}

// Rückfall bis zur ersten Antwort (= Startwerte der Migration)
export const EVENT_STANDARD: EventDaten = {
  titel: "SPOWE Filzbach 2027",
  beginn: "2027-09-24T16:00:00+02:00",
  ende: "2027-09-26T16:00:00+02:00",
  ort: "Sportzentrum Kerenzerberg, Filzbach",
  aus_eventfrog: true,
  aktualisiert: null,
};

const Ctx = createContext<{ ev: EventDaten; neuLaden: () => void }>({ ev: EVENT_STANDARD, neuLaden: () => {} });

export function EventProvider({ children }: { children: ReactNode }) {
  const [ev, setEv] = useState<EventDaten>(EVENT_STANDARD);
  const [n, setN] = useState(0);
  useEffect(() => {
    db.rpc("event_daten").then(({ data }) => {
      if (!data) return;
      setEv({
        titel: data.titel || EVENT_STANDARD.titel,
        beginn: data.beginn || EVENT_STANDARD.beginn,
        ende: data.ende || EVENT_STANDARD.ende,
        ort: data.ort || EVENT_STANDARD.ort,
        aus_eventfrog: data.aus_eventfrog !== false,
        aktualisiert: data.aktualisiert ?? null,
      });
    });
  }, [n]);
  useEffect(() => { document.title = ev.titel; }, [ev.titel]);
  return <Ctx.Provider value={{ ev, neuLaden: () => setN((x) => x + 1) }}>{children}</Ctx.Provider>;
}

export const useEvent = () => useContext(Ctx).ev;
export const useEventNeuLaden = () => useContext(Ctx).neuLaden;

const TZ = "Europe/Zurich";
const fmt = (iso: string, o: Intl.DateTimeFormatOptions, lang = "de") =>
  new Date(iso).toLocaleString(lang === "en" ? "en-GB" : "de-CH", { timeZone: TZ, ...o });

/** Kalendertag in Zürich als «YYYY-MM-DD» */
export const tagIso = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: TZ });

/** Alle Tage des Events, z. B. ["2027-09-24", "2027-09-25", "2027-09-26"] */
export function eventTage(ev: EventDaten): string[] {
  const von = tagIso(ev.beginn), bis = tagIso(ev.ende);
  const tage: string[] = [];
  for (let d = new Date(von + "T12:00:00Z"); tage.length < 15; d = new Date(d.getTime() + 864e5)) {
    const s = d.toISOString().slice(0, 10);
    if (s > bis) break;
    tage.push(s);
  }
  return tage.length ? tage : [von];
}

/** Uhrzeit in Zürich als «HH:MM» */
export const uhrzeit = (iso: string) => fmt(iso, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** «24.–26.09.2027» (bzw. «30.09.–02.10.2027» über Monatsgrenzen) */
export function zeitraumKurz(ev: EventDaten): string {
  const a = fmt(ev.beginn, { day: "2-digit", month: "2-digit", year: "numeric" });
  const b = fmt(ev.ende, { day: "2-digit", month: "2-digit", year: "numeric" });
  if (a === b) return a;
  if (a.slice(3) === b.slice(3)) return `${a.slice(0, 3)}–${b}`;
  return `${a.slice(0, 6)}–${b}`;
}

/** Wochentag zu «YYYY-MM-DD», z. B. «Freitag» / «Friday» */
export const wochentag = (tag: string, lang: string) => fmt(tag + "T12:00:00Z", { weekday: "long" }, lang);

/** Für Dateinamen: «spowe-filzbach-2027» */
export const eventSlug = (ev: EventDaten) =>
  ev.titel.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "spowe";
