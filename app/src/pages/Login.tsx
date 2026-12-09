import { useState } from "react";
import { useLocation } from "react-router-dom";
import { db, q, type Row } from "../lib/supabase";
import { useApp } from "../lib/session";
import { Btn, Field, Fehler, Hinweis, Input, Segment, Stripe, useLaden } from "../components/ui";

export default function Login() {
  const { t, lang, setLang } = useApp();
  const loc = useLocation();
  const [email, setEmail] = useState("");
  const [gesendet, setGesendet] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const faq = useLaden(() => q<Row[]>(db.from("info_faq").select("*").eq("oeffentlich", true).order("reihenfolge")));

  // Fehler aus einem abgelaufenen Link (Supabase hängt ihn an die URL)
  const hashFehler = new URLSearchParams(window.location.hash.slice(1)).get("error_description");

  async function senden(e: React.FormEvent) {
    e.preventDefault();
    setLaeuft(true); setFehler(null);
    const weiter = new URLSearchParams(loc.search).get("weiter") ?? "/";
    const { error } = await db.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: { shouldCreateUser: false, emailRedirectTo: window.location.origin + (weiter.startsWith("/") ? weiter : "/") },
    });
    setLaeuft(false);
    if (error) {
      const m = error.message.toLowerCase();
      if (m.includes("signup") || m.includes("not allowed") || m.includes("not found"))
        setFehler(t("Zu dieser Adresse finden wir kein Ticket. Verwende die Adresse vom Ticketkauf. Neue Tickets erscheinen etwa 15 Minuten nach dem Kauf.",
                    "We can't find a ticket for this address. Use the address from your ticket purchase. New tickets appear about 15 minutes after purchase."));
      else if (m.includes("rate") || m.includes("seconds"))
        setFehler(t("Bitte warte kurz, bevor du einen neuen Link anforderst.", "Please wait a moment before requesting a new link."));
      else setFehler(error.message);
      return;
    }
    setGesendet(true);
  }

  return (
    <div className="login">
      <div className="row-between" style={{ marginBottom: 28 }}>
        <Stripe />
      </div>
      <div className="row-between" style={{ alignItems: "flex-start" }}>
        <div className="brand">SPOWE<br />Filzbach 2027<small>Rainbow Sport Zürich · 24.–26.09.2027</small></div>
        <div style={{ width: 96 }}>
          <Segment value={lang} onChange={setLang} options={[{ value: "de", label: "DE" }, { value: "en", label: "EN" }]} />
        </div>
      </div>

      <div style={{ marginTop: 32 }}>
        {hashFehler && <Hinweis tone="warn">{t("Der Link ist abgelaufen oder wurde schon verwendet. Fordere hier einen neuen an.",
                                              "This link has expired or was already used. Request a new one here.")}</Hinweis>}
        {gesendet ? (
          <Hinweis tone="ok">
            <b>{t("Schau in dein Postfach.", "Check your inbox.")}</b><br />
            {t(`Wir haben einen Login-Link an ${email} geschickt. Er ist 24 Stunden gültig.`,
               `We sent a login link to ${email}. It is valid for 24 hours.`)}
            <br /><button className="link" onClick={() => setGesendet(false)}>{t("Andere Adresse", "Different address")}</button>
          </Hinweis>
        ) : (
          <form onSubmit={senden}>
            <Field label={t("E-Mail vom Ticketkauf", "Email used for your ticket")}
                   hint={t("Du bekommst einen Link per Mail. Ein Passwort gibt es nicht.", "We'll email you a link. There is no password.")}>
              <Input type="email" required autoComplete="email" inputMode="email" value={email}
                     onChange={(e) => setEmail(e.target.value)} placeholder="name@beispiel.ch" />
            </Field>
            <Fehler text={fehler} />
            <Btn block disabled={laeuft || !email}>{laeuft ? "…" : t("Login-Link schicken", "Send login link")}</Btn>
          </form>
        )}
      </div>

      {!!faq.daten?.length && (
        <div style={{ marginTop: 36 }}>
          <div className="section-title">{t("Häufige Fragen", "FAQ")}</div>
          {faq.daten.map((f) => (
            <details className="faq" key={f.id}>
              <summary>{lang === "en" && f.frage_en ? f.frage_en : f.frage_de}</summary>
              <div className="antwort">{lang === "en" && f.antwort_en ? f.antwort_en : f.antwort_de}</div>
            </details>
          ))}
        </div>
      )}
      <p className="muted" style={{ fontSize: 13, marginTop: 24, textAlign: "center" }}>
        {t("Fragen?", "Questions?")} <a href="mailto:sportweekend@rainbowsport.ch">sportweekend@rainbowsport.ch</a>
      </p>
    </div>
  );
}
