import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { db } from "../lib/supabase";
import { useApp } from "../lib/session";
import { Btn, Chips, Fehler, Field, Page, Textarea, Toggle, toast, useAktion } from "../components/ui";

export default function Feedback() {
  const { status, t } = useApp();
  const nav = useNavigate();
  const [bereich, setBereich] = useState<string | null>(null);
  const [bewertung, setBewertung] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [anonym, setAnonym] = useState(true);
  const a = useAktion();

  async function senden() {
    const ok = await a.los(async () => {
      const r = await db.from("feedback").insert({
        person_id: anonym ? null : status!.person.id, bereich, bewertung: bewertung ? Number(bewertung) : null, text: text.trim() || null,
      });
      if (r.error) throw r.error;
    });
    if (ok) { toast(t("Danke für dein Feedback!", "Thanks for your feedback!")); nav("/ich"); }
  }

  return (
    <Page title="Feedback" back="/ich">
      <div className="card">
        <Field label={t("Worum geht es?", "What is it about?")}>
          <Chips value={bereich} onChange={setBereich} options={[
            { value: "programm", label: t("Programm", "Programme") }, { value: "essen", label: t("Essen", "Food") },
            { value: "zimmer", label: t("Zimmer", "Rooms") }, { value: "party", label: "Party" },
            { value: "app", label: "App" }, { value: "allgemein", label: t("Allgemein", "General") }]} />
        </Field>
        <Field label={t("Wie war es?", "How was it?")}>
          <Chips value={bewertung} onChange={setBewertung} options={["1", "2", "3", "4", "5"].map((x) => ({ value: x, label: "★".repeat(Number(x)) }))} />
        </Field>
        <Field label={t("Dein Feedback", "Your feedback")}><Textarea value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} /></Field>
        <Toggle checked={anonym} onChange={setAnonym} label={t("Anonym senden", "Send anonymously")} />
      </div>
      <div style={{ marginTop: 16 }}>
        <Fehler text={a.fehler} />
        <Btn block onClick={senden} disabled={a.laeuft || (!text.trim() && !bewertung)}>{t("Senden", "Send")}</Btn>
      </div>
    </Page>
  );
}
