import { useState } from "react";
import { useLocation } from "react-router-dom";
import { db, q, type Row } from "../lib/supabase";
import { useApp } from "../lib/session";
import { Btn, Field, Fehler, Hinweis, Input, Segment, Stripe, useLaden } from "../components/ui";
import Installieren, { istInstalliert } from "../components/Installieren";
import Version from "../components/Version";
import { useEvent, zeitraumKurz } from "../lib/event";

export default function Login() {
  const { t, lang, setLang } = useApp();
  const ev = useEvent();
  const [titel1, ...titelRest] = ev.titel.split(" ");
  const loc = useLocation();
  const [email, setEmail] = useState("");
  const [gesendet, setGesendet] = useState(false);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laeuft, setLaeuft] = useState(false);
  const [code, setCode] = useState("");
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

  // Code aus der Mail: nötig in der installierten App auf dem iPhone, weil der Link dort in Safari aufgeht
  async function codePruefen(e: React.FormEvent) {
    e.preventDefault();
    setLaeuft(true); setFehler(null);
    const { error } = await db.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "email" });
    setLaeuft(false);
    if (error) setFehler(t("Der Code stimmt nicht oder ist abgelaufen. Fordere einen neuen Link an.",
                           "The code is wrong or has expired. Request a new link."));
  }

  return (
    <div className="login">
      <div className="row-between" style={{ marginBottom: 28 }}>
        <Stripe />
      </div>
      <div className="row-between" style={{ alignItems: "flex-start" }}>
        <div className="brand">{titel1}{titelRest.length > 0 && <><br />{titelRest.join(" ")}</>}<small>Rainbow Sport Zürich · {zeitraumKurz(ev)}</small></div>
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
            <br /><button className="link" onClick={() => { setGesendet(false); setCode(""); setFehler(null); }}>{t("Andere Adresse", "Different address")}</button>
          </Hinweis>
        ) : null}
        {gesendet && (
          <form onSubmit={codePruefen}>
            <Field label={t("Oder Code aus der Mail eingeben", "Or enter the code from the email")}
                   hint={istInstalliert()
                     ? t("In der App auf dem Startbildschirm geht das am einfachsten mit dem Code.", "In the home-screen app, the code is the easiest way.")
                     : t("Praktisch, wenn du die Mail auf einem anderen Gerät liest.", "Handy if you read the email on another device.")}>
              <Input className="code-input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6,10}" maxLength={10}
                     value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="••••••••" />
            </Field>
            <Fehler text={fehler} />
            <Btn block disabled={laeuft || code.length < 6}>{laeuft ? "…" : t("Anmelden", "Sign in")}</Btn>
          </form>
        )}
        {!gesendet && (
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
        <Installieren />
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
      <Version mitDb={false} />
    </div>
  );
}
