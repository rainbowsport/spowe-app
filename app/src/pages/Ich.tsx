import { Link } from "react-router-dom";
import { db, rpc, SUPABASE_URL } from "../lib/supabase";
import { useApp } from "../lib/session";
import { name } from "../lib/format";
import { ROLLE, lbl } from "../lib/labels";
import { Btn, Card, Fehler, Page, Segment, Toggle, toast, useAktion, useLaden } from "../components/ui";
import Version from "../components/Version";

export default function Ich() {
  const { status, t, lang, setLang, neuLaden, abmelden } = useApp();
  const s = status!;
  const a = useAktion();
  const token = useLaden(() => rpc<string>("mein_kalender_token"));

  const https = token.daten ? `${SUPABASE_URL}/functions/v1/kalender?t=${token.daten}` : "";
  const webcal = https.replace(/^https:/, "webcal:");
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;

  async function sprache(l: "de" | "en") {
    setLang(l);
    await a.los(async () => { const r = await db.from("person").update({ sprache: l }).eq("id", s.person.id); if (r.error) throw r.error; });
    neuLaden();
  }
  async function sms(v: boolean) {
    if (await a.los(async () => { const r = await db.from("einwilligung").insert({ person_id: s.person.id, art: "sms", erteilt: v }); if (r.error) throw r.error; })) {
      await neuLaden(); toast(v ? t("SMS eingeschaltet", "SMS on") : t("SMS ausgeschaltet", "SMS off"));
    }
  }
  async function kopieren() {
    try { await navigator.clipboard.writeText(https); toast(t("Link kopiert", "Link copied")); }
    catch { prompt(t("Link kopieren:", "Copy link:"), https); }
  }
  async function erneuern() {
    if (!confirm(t("Neuen Link erstellen? Bestehende Abos funktionieren dann nicht mehr.", "Create a new link? Existing subscriptions will stop working."))) return;
    if (await a.los(() => rpc("erneuere_kalender_token"))) { token.laden(); toast(t("Neuer Link erstellt", "New link created")); }
  }

  return (
    <Page title={t("Ich", "Me")}>
      <Card to="/onboarding">
        <div className="row-between">
          <div><h2>{name(s.person)}</h2><small>{s.person.pronomen ?? t("Pronomen ergänzen", "Add pronouns")} · {s.person.email}</small></div>
          <span className="check-arrow">›</span>
        </div>
        <div className="row" style={{ marginTop: 8 }}>{s.rollen.map((r) => <span key={r} className="badge badge-neutral">{lbl(ROLLE, r, lang)}</span>)}</div>
      </Card>

      <div className="section-title">{t("Einstellungen", "Settings")}</div>
      <div className="card">
        <Segment value={lang} onChange={sprache} options={[{ value: "de", label: "Deutsch" }, { value: "en", label: "English" }]} />
        <Toggle checked={s.sms_an} onChange={sms} disabled={a.laeuft || !s.person.telefon}
          label={t("SMS am Weekend", "Texts during the weekend")}
          hint={s.person.telefon ? t("Platz frei, Absage, Crew-Schicht. Notfälle kommen immer.", "Free place, cancellation, crew shift. Emergencies always come through.")
                                 : t("Erfasse zuerst deine Handynummer im Pre-Check-in.", "Add your mobile number in the pre-check-in first.")} />
        <Link to="/pre-check-in" className="check"><span className="check-text">{t("Pre-Check-in bearbeiten", "Edit pre-check-in")}<small>{t("Anreise, Essen, Einwilligungen, Telefon", "Travel, food, consents, phone")}</small></span><span className="check-arrow">›</span></Link>
        <Link to="/leute/profil" className="check"><span className="check-text">{t("Profil bei «Wer ist dabei»", "Profile on «Who's coming»")}<small>{s.social_sichtbar ? t("Sichtbar", "Visible") : t("Nicht sichtbar", "Not visible")}</small></span><span className="check-arrow">›</span></Link>
      </div>
      <Fehler text={a.fehler} />

      <div className="section-title">{t("Kalender abonnieren", "Subscribe to calendar")}</div>
      <div className="card">
        <p style={{ fontSize: 14 }}>{t("Deine Lektionen, Schichten und Einsätze erscheinen in deinem Kalender und aktualisieren sich von selbst.",
          "Your sessions, shifts and talent slots appear in your calendar and update automatically.")}</p>
        {token.daten && (
          <div className="stack">
            <a className="btn btn-primary" href={webcal}>{t("Apple Kalender / iPhone", "Apple Calendar / iPhone")}</a>
            <a className="btn btn-ghost" href={google} target="_blank" rel="noreferrer">Google Kalender</a>
            <Btn variant="ghost" onClick={kopieren}>{t("Link für Outlook kopieren", "Copy link for Outlook")}</Btn>
            <small>{t("Outlook: Kalender hinzufügen → Aus dem Internet abonnieren → Link einfügen. Der Link ist persönlich – bitte nicht teilen.",
                      "Outlook: Add calendar → Subscribe from web → paste link. The link is personal – please don't share it.")}</small>
            <button className="link" style={{ fontSize: 13 }} onClick={erneuern}>{t("Link geteilt? Neuen Link erstellen", "Shared the link? Create a new one")}</button>
          </div>
        )}
      </div>

      <div className="section-title">{t("Mehr", "More")}</div>
      <div className="card">
        <Link to="/feedback" className="check"><span className="check-text">{t("Feedback geben", "Give feedback")}</span><span className="check-arrow">›</span></Link>
        <Link to="/infos?tab=awareness" className="check"><span className="check-text">Awareness</span><span className="check-arrow">›</span></Link>
        <a href="mailto:sportweekend@rainbowsport.ch" className="check"><span className="check-text">{t("Kontakt", "Contact")}<small>sportweekend@rainbowsport.ch</small></span><span className="check-arrow">›</span></a>
      </div>
      <p className="muted" style={{ fontSize: 13, margin: "14px 4px" }}>
        {t("Name und E-Mail kommen aus deinem Ticket. Ticket stornieren oder übertragen: über Eventfrog.",
           "Name and email come from your ticket. To cancel or transfer your ticket, use Eventfrog.")}
      </p>
      <Btn block variant="ghost" onClick={abmelden}>{t("Abmelden", "Log out")}</Btn>
      <Version />
    </Page>
  );
}
