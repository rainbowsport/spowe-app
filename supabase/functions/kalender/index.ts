// Supabase Edge Function «kalender» – persönliches Kalender-Abo
//
// Abo-Link (in der App unter Profil → Kalender abonnieren):
//   webcal://<projekt-ref>.supabase.co/functions/v1/kalender?t=<kalender_token>
// Google Kalender: https://calendar.google.com/calendar/r?cid=<obiger webcal-Link, URL-kodiert>
// Outlook: «Kalender hinzufügen → Aus dem Internet abonnieren» mit https://… statt webcal://
//
// Öffentlich erreichbar (Kalender-Apps schicken kein Login), geschützt nur durch den geheimen Token.
// Deploy: supabase functions deploy kalender --no-verify-jwt
// Secrets: APP_URL

import { createClient } from "npm:@supabase/supabase-js@2";
import { baueKalender, type Eintrag } from "../_shared/ical.ts";
import { ladeEvent, slug } from "../_shared/event.ts";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  const url = new URL(req.url);
  // Token aus ?t=… oder aus dem letzten Pfadteil (…/kalender/<token>.ics)
  const token = (url.searchParams.get("t") ?? url.pathname.split("/").pop() ?? "").replace(/\.ics$/, "");
  if (!UUID.test(token)) return new Response("Nicht gefunden", { status: 404 });

  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
                          { auth: { persistSession: false } });
  const { data, error } = await db.rpc("kalender_eintraege", { p_token: token });
  if (error) return new Response("Fehler", { status: 500 });
  if (!data?.length) return new Response("Nicht gefunden", { status: 404 });   // unbekannter Token oder kein Ticket

  const sprache = (data[0].sprache === "en" ? "en" : "de") as "de" | "en";
  const app = (Deno.env.get("APP_URL") ?? "").replace(/\/$/, "");
  const ev = await ladeEvent(db);
  const ics = baueKalender(data as Eintrag[], sprache, app, ev);

  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${slug(ev)}.ics"`,
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex",
    },
  });
});
