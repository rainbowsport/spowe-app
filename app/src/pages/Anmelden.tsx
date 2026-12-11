import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { EmailOtpType } from "@supabase/supabase-js";
import { db } from "../lib/supabase";
import { useApp } from "../lib/session";
import { Hinweis, Laden, Stripe } from "../components/ui";

// Ziel der Login-Links aus den Mails: /anmelden?token_hash=…&type=…&weiter=/pfad
// Der Link zeigt bewusst auf die App-Adresse (nicht auf supabase.co):
// – Android öffnet ihn so direkt in der installierten App,
// – Link-Prüfer der Mailprogramme (z. B. Safe Links) verbrauchen den Einmal-Link nicht, weil erst die App ihn einlöst.
const TYPEN: EmailOtpType[] = ["magiclink", "invite", "email_change", "signup", "recovery", "email"];

export default function Anmelden() {
  const { t } = useApp();
  const nav = useNavigate();
  const [fehler, setFehler] = useState(false);
  const einmal = useRef(false);

  useEffect(() => {
    if (einmal.current) return;   // StrictMode ruft Effekte doppelt auf; der Token gilt nur einmal
    einmal.current = true;
    const p = new URLSearchParams(window.location.search);
    const hash = p.get("token_hash");
    const typ = p.get("type") as EmailOtpType | null;
    const weiter = p.get("weiter") ?? "/";
    const ziel = weiter.startsWith("/") && !weiter.startsWith("//") ? weiter : "/";
    if (!hash || !typ || !TYPEN.includes(typ)) { setFehler(true); return; }
    db.auth.verifyOtp({ token_hash: hash, type: typ }).then(({ error }) => {
      if (error) setFehler(true);
      else nav(ziel, { replace: true });
    });
  }, [nav]);

  if (!fehler) return <Laden />;
  return (
    <div className="login">
      <Stripe />
      <h1 style={{ margin: "20px 0 10px" }}>{t("Link nicht mehr gültig", "Link no longer valid")}</h1>
      <Hinweis tone="warn">{t("Der Link ist abgelaufen oder wurde schon verwendet.", "This link has expired or was already used.")}</Hinweis>
      <Link className="btn btn-primary btn-block" to="/login">{t("Neuen Link anfordern", "Request a new link")}</Link>
    </div>
  );
}
