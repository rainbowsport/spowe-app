import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { db, rpc } from "./supabase";
import type { Lang } from "./format";

export type Rolle = "gast" | "talent" | "professional_talent" | "crew" | "extended_crew" | "captain"
  | "hospitality" | "programme" | "finanzen" | "ok" | "admin";

export interface Status {
  person: { id: string; vorname: string; nachname: string; anzeigename: string | null; pronomen: string | null;
            email: string; telefon: string | null; sprache: Lang };
  rollen: Rolle[];
  bereiche: string[];
  tickets: { nr: string; kategorie: string; art: "teilnahme" | "zusatz"; mit_uebernachtung: boolean;
             zimmer_kategorie: string | null; zimmer_kategorie_en: string | null; gueltig_von: string; gueltig_bis: string }[];
  naechte: string[];
  fehlt: string[];
  pre_checkin_am: string | null;
  precheckin_frist: string | null;
  checkin: string | null;
  credit_chf: number;
  einwilligungen: Record<string, boolean>;
  sms_an: boolean;
  onboarding_fertig: boolean;
  social_sichtbar: boolean;
}

interface Ctx {
  session: Session | null;
  status: Status | null;
  laedt: boolean;
  fehler: string | null;
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (de: string, en?: string) => string;
  neuLaden: () => Promise<void>;
  hat: (...r: Rolle[]) => boolean;
  abmelden: () => Promise<void>;
}

const C = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(C);

function startSprache(): Lang {
  try {
    const s = localStorage.getItem("sprache");
    if (s === "de" || s === "en") return s;
  } catch { /* Speicher nicht verfügbar */ }
  return navigator.language?.toLowerCase().startsWith("de") ? "de" : "en";
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [laedt, setLaedt] = useState(true);
  const [fehler, setFehler] = useState<string | null>(null);
  const [lang, setLangState] = useState<Lang>(startSprache);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try { localStorage.setItem("sprache", l); } catch { /* egal */ }
    document.documentElement.lang = l;
  }, []);

  const neuLaden = useCallback(async () => {
    try {
      const s = await rpc<Status | null>("mein_status");
      setStatus(s);
      setFehler(null);
      if (s?.person?.sprache) setLang(s.person.sprache);
    } catch (e) {
      setFehler((e as Error).message);
    }
  }, [setLang]);

  useEffect(() => {
    db.auth.getSession().then(async ({ data }) => {
      setSession(data.session);
      if (data.session) await neuLaden();
      setLaedt(false);
    });
    const { data: sub } = db.auth.onAuthStateChange((ev, s) => {
      setSession(s);
      if (ev === "SIGNED_IN") neuLaden();
      if (ev === "SIGNED_OUT") setStatus(null);
    });
    return () => sub.subscription.unsubscribe();
  }, [neuLaden]);

  const hat = useCallback((...r: Rolle[]) =>
    !!status?.rollen?.some((x) => x === "admin" || r.includes(x)), [status]);

  const t = useCallback((de: string, en?: string) => (lang === "en" && en ? en : de), [lang]);

  const abmelden = useCallback(async () => {
    await db.auth.signOut();
    setStatus(null);
  }, []);

  return (
    <C.Provider value={{ session, status, laedt, fehler, lang, setLang, t, neuLaden, hat, abmelden }}>
      {children}
    </C.Provider>
  );
}

export const STAFF: Rolle[] = ["crew", "extended_crew", "captain", "hospitality", "programme", "finanzen", "ok"];
export const TALENT: Rolle[] = ["talent", "professional_talent"];
