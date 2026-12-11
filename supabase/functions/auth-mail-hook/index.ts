// Supabase Edge Function «auth-mail-hook» (Send Email Hook)
//
// Supabase Auth ruft diese Function auf, statt selbst eine Mail zu schicken: Login-Links
// («neuen Link anfordern»), Einladungen (Talents) und Änderungen der E-Mail-Adresse.
// Die Mail geht sofort über Microsoft Graph raus, in der Sprache der Person.
//
// Secrets: SEND_EMAIL_HOOK_SECRET (im Dashboard unter Auth → Hooks erzeugt, Format v1,whsec_…),
//          M365_TENANT_ID, M365_CLIENT_ID, M365_CLIENT_SECRET, MAIL_ABSENDER
// Deploy:  supabase functions deploy auth-mail-hook --no-verify-jwt

import { Webhook } from "npm:standardwebhooks@1.0.0";
import { createClient } from "npm:@supabase/supabase-js@2";
import { baueMail, type Sprache } from "../_shared/mail-vorlagen.ts";
import { sendeMail } from "../_shared/graph.ts";
import { appLoginLink } from "../_shared/app-link.ts";
import { ladeEvent } from "../_shared/event.ts";

interface HookPayload {
  user: { email: string; new_email?: string; user_metadata?: Record<string, unknown> };
  email_data: {
    token: string;
    token_hash: string;
    redirect_to: string;
    email_action_type: string;   // magiclink, invite, signup, email_change, recovery, reauthentication …
    site_url: string;
    token_new?: string;
    token_hash_new?: string;
  };
}

const fehlerAntwort = (code: number, message: string) =>
  new Response(JSON.stringify({ error: { http_code: code, message } }), {
    status: code, headers: { "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  const roh = await req.text();
  let p: HookPayload;
  try {
    const secret = (Deno.env.get("SEND_EMAIL_HOOK_SECRET") ?? "").replace("v1,whsec_", "");
    p = new Webhook(secret).verify(roh, Object.fromEntries(req.headers)) as HookPayload;
  } catch {
    return fehlerAntwort(401, "Ungültige Signatur");
  }

  try {
    const { user, email_data: e } = p;
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
                            { auth: { persistSession: false } });
    const { data: person } = await db.rpc("person_fuer_email", { p_email: user.email }).maybeSingle();
    const sprache = ((person as { sprache?: string } | null)?.sprache ?? "de") as Sprache;
    const vorname = (person as { vorname?: string } | null)?.vorname;
    const istTalent = Boolean((person as { ist_talent?: boolean } | null)?.ist_talent);

    // redirect_to hat Supabase bereits gegen die erlaubten Redirect-URLs geprüft
    const verify = (hash: string, typ: string) => appLoginLink(e.redirect_to || e.site_url, hash, typ);

    const vorlage = e.email_action_type === "invite" && istTalent ? "talent_einladung" : "login";
    // Code nur bei der normalen Anmeldung: die App prüft ihn mit verifyOtp(type «email»)
    const code = vorlage === "login" && ["magiclink", "login"].includes(e.email_action_type) ? e.token : undefined;
    const ev = await ladeEvent(db);
    const mail = baueMail(vorlage, sprache, { vorname, code, link: verify(e.token_hash, e.email_action_type) }, ev);

    // Bei einer E-Mail-Änderung bestätigt die neue Adresse; Supabase liefert dafür token_hash_new
    if (e.email_action_type === "email_change" && user.new_email && e.token_hash_new) {
      await sendeMail(user.new_email, baueMail("login", sprache, { vorname, link: verify(e.token_hash_new, "email_change") }, ev));
    } else {
      await sendeMail(user.email, mail);
    }
    return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
  } catch (err) {
    return fehlerAntwort(500, (err as Error).message);
  }
});
