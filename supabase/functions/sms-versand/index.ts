// Supabase Edge Function «sms-versand»
//
// Läuft jede Minute (Cron) und versendet wartende SMS aus sms_ausgang über die eCall REST API v2.
// Notfallmeldungen zuerst. Ein «Platz frei» mit abgelaufener Frist bricht die Datenbank vorher ab.
//
// Secrets: SYNC_SECRET (Header x-sync-secret), APP_URL,
//          ECALL_BENUTZER, ECALL_PASSWORT  (eigener API-Unterbenutzer, eCall-Portal → Schnittstellen → Übersicht)
//          ECALL_ABSENDER                  (freigeschalteter Absender, z. B. «SPOWE» oder 0041…)

import { createClient } from "npm:@supabase/supabase-js@2";
import { baueSms, normNummer, type Sprache } from "../_shared/sms.ts";

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Secret ${k} fehlt`);
  return v;
};

// Ziel in der App je Vorlage (kurz halten: zählt in die 160 Zeichen)
const PFAD: Record<string, string> = {
  platz_frei: "/b",               // → Meine Buchungen
  termin_geaendert: "/b",
  termin_abgesagt: "/p",          // → Programm
  schicht_erinnerung: "",
  rundmeldung: "",
};

// Fehler, bei denen ein erneuter Versuch nichts ändert
const ENDGUELTIG = new Set([
  "InvalidContent", "UnknownContentType", "AdrCountryNotWhitelisted", "TooManyMessagesSameReceiverAndContent",
]);

const antwort = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.headers.get("x-sync-secret") !== env("SYNC_SECRET")) return antwort({ fehler: "Nicht berechtigt" }, 401);

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const app = env("APP_URL").replace(/\/$/, "");
  const auth = "Basic " + btoa(`${env("ECALL_BENUTZER")}:${env("ECALL_PASSWORT")}`);

  const { data: liste, error } = await db.rpc("hole_sms", { p_anzahl: 50 });
  if (error) return antwort({ fehler: error.message }, 500);

  let gesendet = 0, fehler = 0;
  for (const s of liste ?? []) {
    const nummer = normNummer(s.empfaenger);
    if (!nummer) {
      await db.rpc("sms_ergebnis", { p_id: s.id, p_ok: false, p_fehler: `Ungültige Nummer: ${s.empfaenger}`, p_endgueltig: true });
      fehler++;
      continue;
    }
    const text = baueSms(s.vorlage, (s.sprache ?? "de") as Sprache, s.daten ?? {}, app + (PFAD[s.vorlage] ?? ""));

    try {
      const res = await fetch("https://rest.ecall.ch/api/v2/message", {
        method: "POST",
        headers: { Authorization: auth, "Content-Type": "application/json" },
        body: JSON.stringify({
          channel: "Sms",
          from: env("ECALL_ABSENDER"),
          to: nummer,
          content: { type: "Text", text },
          customerId: s.id,                       // erscheint im eCall-Protokoll, hilft bei Rückfragen
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (res.ok) {
        await db.rpc("sms_ergebnis", { p_id: s.id, p_ok: true, p_message_id: j.messageId ?? null });
        gesendet++;
      } else {
        const code = j.errorCode ?? `HTTP ${res.status}`;
        await db.rpc("sms_ergebnis", {
          p_id: s.id, p_ok: false, p_fehler: `${code}: ${j.errorMessage ?? ""}`.slice(0, 500),
          p_endgueltig: ENDGUELTIG.has(code) || (res.status === 400 && !j.errorCode),
        });
        fehler++;
        if (res.status === 401 || code === "InsufficientPoints") break;   // Zugang oder Guthaben: Rest später
      }
    } catch (e) {
      await db.rpc("sms_ergebnis", { p_id: s.id, p_ok: false, p_fehler: (e as Error).message });
      fehler++;
    }
  }
  return antwort({ gesendet, fehler });
});
