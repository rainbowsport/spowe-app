import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { db } from "../lib/supabase";
import { useApp } from "../lib/session";
import type { Lang } from "../lib/format";
import { Btn, Chips, Fehler, Field, Input, Page, Segment, Stripe, toast, useAktion } from "../components/ui";
import { useEvent } from "../lib/event";

const PRONOMEN = ["sie/ihr", "er/ihm", "they/them", "she/her", "he/him", "keine"];

export default function Onboarding() {
  const { status, t, neuLaden, setLang } = useApp();
  const ev = useEvent();
  const p = status!.person;
  const nav = useNavigate();
  const [anzeige, setAnzeige] = useState(p.anzeigename ?? p.vorname);
  const bekannt = p.pronomen && PRONOMEN.includes(p.pronomen) ? p.pronomen : p.pronomen ? "eigene" : null;
  const [wahl, setWahl] = useState<string | null>(bekannt);
  const [eigene, setEigene] = useState(bekannt === "eigene" ? p.pronomen ?? "" : "");
  const [sprache, setSprache] = useState<Lang>(p.sprache);
  const a = useAktion();

  const pronomen = wahl === "eigene" ? eigene.trim() || null : wahl === "keine" ? null : wahl;

  async function speichern() {
    const ok = await a.los(async () => {
      const { error } = await db.from("person")
        .update({ anzeigename: anzeige.trim() || p.vorname, pronomen, sprache }).eq("id", p.id);
      if (error) throw error;
    });
    if (ok) {
      setLang(sprache);
      await neuLaden();
      toast(t("Gespeichert", "Saved"));
      nav(status!.pre_checkin_am ? "/" : "/pre-check-in");
    }
  }

  return (
    <Page title={t("Dein Namensschild", "Your name badge")} back="/">
      <p className="muted">{t("So steht es auf deinem Badge und in der App. Pronomen sind freiwillig.",
                              "This is how it appears on your badge and in the app. Pronouns are optional.")}</p>

      <div className="card" style={{ textAlign: "center", padding: "26px 16px", margin: "16px 0 22px" }}>
        <Stripe />
        <div style={{ fontFamily: "var(--display)", fontWeight: 700, fontSize: 34, marginTop: 18 }}>{anzeige || p.vorname}</div>
        {pronomen && <div style={{ color: "var(--ink-2)", marginTop: 4 }}>{pronomen}</div>}
        <small style={{ display: "block", marginTop: 12, letterSpacing: ".1em" }}>{ev.titel}</small>
      </div>

      <Field label={t("Name auf dem Badge", "Name on badge")} hint={t("Vorname, Spitzname – wie du angesprochen werden möchtest", "First name or nickname – what you'd like to be called")}>
        <Input value={anzeige} maxLength={24} onChange={(e) => setAnzeige(e.target.value)} />
      </Field>
      <Field label={t("Pronomen", "Pronouns")}>
        <Chips value={wahl} onChange={setWahl}
          options={[...PRONOMEN.map((x) => ({ value: x, label: x === "keine" ? t("keine Angabe", "none") : x })),
                    { value: "eigene", label: t("eigene …", "other …") }]} />
      </Field>
      {wahl === "eigene" && <Field label={t("Deine Pronomen", "Your pronouns")}><Input value={eigene} maxLength={30} onChange={(e) => setEigene(e.target.value)} /></Field>}
      <Field label={t("Sprache für Mails und App", "Language for emails and app")}>
        <Segment value={sprache} onChange={setSprache} options={[{ value: "de", label: "Deutsch" }, { value: "en", label: "English" }]} />
      </Field>
      <Fehler text={a.fehler} />
      <Btn block onClick={speichern} disabled={a.laeuft}>{t("Speichern und weiter", "Save and continue")}</Btn>
    </Page>
  );
}
