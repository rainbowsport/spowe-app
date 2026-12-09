// Supabase Edge Function «talent-einladen»
//
// Aufruf aus der App (OK → Talents) mit dem Login der Person aus Programme/OK.
// 1. lade_talent_ein() läuft mit diesem Login: die Datenbank prüft die Berechtigung.
// 2. Danach verschickt Supabase Auth die Einladung; die Mail baut «auth-mail-hook»
//    (Vorlage talent_einladung). Hat die Person schon ein Login, geht ein normaler Login-Link raus.
//
// Secrets: APP_URL (https://spowe.rainbowsport.ch)
// Deploy:  supabase functions deploy talent-einladen

import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const antwort = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return antwort({ error: "Nur POST" }, 405);

  const auth = req.headers.get("Authorization");
  if (!auth) return antwort({ error: "Nicht angemeldet" }, 401);

  let b: { email?: string; vorname?: string; nachname?: string; rabattcode?: string; professional?: boolean };
  try { b = await req.json(); } catch { return antwort({ error: "Ungültige Anfrage" }, 400); }
  const email = (b.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(email) || !b.vorname?.trim() || !b.nachname?.trim()) {
    return antwort({ error: "Vorname, Nachname und eine gültige E-Mail sind nötig" }, 400);
  }

  const url = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const redirectTo = `${(Deno.env.get("APP_URL") ?? "").replace(/\/$/, "")}/talent`;

  // 1. Person + Rolle anlegen, mit den Rechten der aufrufenden Person
  const alsNutzer = createClient(url, anonKey, {
    global: { headers: { Authorization: auth } }, auth: { persistSession: false },
  });
  const { data: personId, error } = await alsNutzer.rpc("lade_talent_ein", {
    p_email: email, p_vorname: b.vorname.trim(), p_nachname: b.nachname.trim(),
    p_rabattcode: b.rabattcode?.trim() || null, p_professional: Boolean(b.professional),
  });
  if (error) return antwort({ error: error.message }, error.message.includes("Berechtigung") ? 403 : 400);

  // 2. Einladung (neues Login) oder Login-Link (Login existiert schon)
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const inv = await admin.auth.admin.inviteUserByEmail(email, { redirectTo });
  if (!inv.error) return antwort({ person_id: personId, versand: "einladung" });

  const anon = createClient(url, anonKey, { auth: { persistSession: false } });
  const otp = await anon.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: redirectTo } });
  if (otp.error) return antwort({ person_id: personId, versand: "fehler", error: otp.error.message }, 502);
  return antwort({ person_id: personId, versand: "login" });
});
