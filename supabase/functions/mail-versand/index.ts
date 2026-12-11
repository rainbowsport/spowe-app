// Supabase Edge Function «mail-versand»
//
// Läuft jede Minute (Cron) und versendet bis zu 20 Mails aus mail_ausgang über Microsoft Graph.
// Exchange Online erlaubt 30 Nachrichten pro Minute und Mailbox; 20 lassen Luft für Login-Mails.
//
// Secrets: SYNC_SECRET (Header x-sync-secret), APP_URL (z. B. https://spowe.rainbowsport.ch),
//          M365_TENANT_ID, M365_CLIENT_ID, M365_CLIENT_SECRET, MAIL_ABSENDER

import { createClient } from "npm:@supabase/supabase-js@2";
import { baueMail, type Sprache, type Vorlage } from "../_shared/mail-vorlagen.ts";
import { GraphFehler, sendeMail } from "../_shared/graph.ts";
import { appLoginLink } from "../_shared/app-link.ts";
import { ladeEvent } from "../_shared/event.ts";

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Secret ${k} fehlt`);
  return v;
};

// Ziel in der App je Vorlage
const PFAD: Record<string, string> = {
  willkommen: "/onboarding",
  erinnerung_precheckin: "/pre-check-in",
  buchung_offen: "/programm",
  platz_frei: "/meine-buchungen",
};

const antwort = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.headers.get("x-sync-secret") !== env("SYNC_SECRET")) return antwort({ fehler: "Nicht berechtigt" }, 401);

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const appUrl = env("APP_URL").replace(/\/$/, "");

  const { data: mails, error } = await db.rpc("hole_mails", { p_anzahl: 20 });
  if (error) return antwort({ fehler: error.message }, 500);
  if (!mails?.length) return antwort({ gesendet: 0 });

  const { data: frist } = await db.from("app_einstellung").select("wert").eq("schluessel", "precheckin_frist").maybeSingle();

  const ev = await ladeEvent(db);   // Titel, Datum, Ort aus unserer DB
  let gesendet = 0, fehler = 0;
  for (const m of mails) {
    try {
      const ziel = appUrl + (PFAD[m.vorlage] ?? "/");

      // Persönlicher Login-Link: «invite» legt das Login beim ersten Mal an, danach «magiclink».
      // Der Trigger verknuepfe_login verbindet das neue Login über die E-Mail mit der Person.
      let { data: link, error: le } = await db.auth.admin.generateLink({
        type: "magiclink", email: m.empfaenger, options: { redirectTo: ziel },
      });
      if (le) {
        ({ data: link, error: le } = await db.auth.admin.generateLink({
          type: "invite", email: m.empfaenger, options: { redirectTo: ziel },
        }));
      }
      if (le || !link?.properties?.hashed_token) throw new GraphFehler(`Login-Link: ${le?.message ?? "leer"}`, true);

      const mail = baueMail(m.vorlage as Vorlage, (m.sprache ?? "de") as Sprache, {
        ...m.daten,
        frist: m.daten?.frist ?? (m.vorlage === "willkommen" ? frist?.wert : undefined),
        link: appLoginLink(ziel, link.properties.hashed_token, link.properties.verification_type),
      }, ev);

      await sendeMail(m.empfaenger, mail);
      await db.rpc("mail_ergebnis", { p_id: m.id, p_ok: true });
      gesendet++;
    } catch (e) {
      const f = e as GraphFehler;
      fehler++;
      // nicht wiederholbar (z. B. ungültige Adresse): gleich auf «fehler» setzen
      if (f.wiederholbar === false) {
        await db.from("mail_ausgang").update({ status: "fehler", fehler: f.message }).eq("id", m.id);
      } else {
        await db.rpc("mail_ergebnis", { p_id: m.id, p_ok: false, p_fehler: f.message });
      }
      if (f.warteSek) break;          // Graph drosselt: Rest bleibt für den nächsten Lauf
    }
  }
  return antwort({ gesendet, fehler });
});
