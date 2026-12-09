// Supabase Edge Function «social-aufraeumen»
//
// Löscht Profilfotos, die social_nach_weekend_loeschen() vorgemerkt hat (30 Tage nach dem Weekend,
// ausser «Profil behalten»), und alte Fotos, die beim Ersetzen übrig blieben. Täglich per Cron.
// Secrets: SYNC_SECRET (Header x-sync-secret)

import { createClient } from "npm:@supabase/supabase-js@2";

Deno.serve(async (req) => {
  if (req.headers.get("x-sync-secret") !== Deno.env.get("SYNC_SECRET")) {
    return new Response(JSON.stringify({ fehler: "Nicht berechtigt" }), { status: 401 });
  }
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
                          { auth: { persistSession: false } });

  const { data: offen, error } = await db.from("social_foto_loeschen").select("pfad").limit(500);
  if (error) return new Response(JSON.stringify({ fehler: error.message }), { status: 500 });

  let geloescht = 0;
  if (offen?.length) {
    const pfade = offen.map((o) => o.pfad as string);
    const { error: e2 } = await db.storage.from("social-fotos").remove(pfade);
    if (!e2) {
      await db.from("social_foto_loeschen").delete().in("pfad", pfade);
      geloescht = pfade.length;
    }
  }
  return new Response(JSON.stringify({ geloescht }), { headers: { "Content-Type": "application/json" } });
});
