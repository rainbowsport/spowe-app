import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { db, q, type Row } from "../../lib/supabase";
import { useApp } from "../../lib/session";
import { ANGEBOT_STATUS, FORMAT, KURSSPRACHE, NIVEAU, WELT, lbl, optionen } from "../../lib/labels";
import { Btn, Chips, Fehler, Field, Hinweis, Input, Laden, Page, Select, Textarea, Toggle, toast, useAktion, useLaden } from "../../components/ui";

const LEER: Row = {
  titel_de: "", titel_en: "", beschreibung_de: "", beschreibung_en: "", erlebniswelt: "move", format: "lektion",
  niveau: "alle", kurssprache: "de", dauer_min: 50, min_tn: null, max_tn: 20, buchungspflichtig: true,
  sicherheitskritisch: false, wiederholungen_gewuenscht: 1, raumwunsch: "", material_bedarf: "", aufbau_min: 0,
  sicherheit_hinweis: "", wetter_alternative_text: "", sportart_id: null,
};

export default function AngebotEditor() {
  const { id } = useParams();
  const neu = id === "neu";
  const { status, t, lang, hat } = useApp();
  const nav = useNavigate();
  const d = useLaden(async () => {
    const [angebot, sportarten] = await Promise.all([
      neu ? Promise.resolve(null) : q<Row>(db.from("angebot").select("*").eq("id", id!).single()),
      q<Row[]>(db.from("sportart").select("id, name_de, name_en").order("name_de")),
    ]);
    return { angebot, sportarten };
  }, [id]);
  const [f, setF] = useState<Row>(LEER);
  const a = useAktion();
  useEffect(() => { if (d.daten) setF(d.daten.angebot ?? LEER); }, [d.daten]);
  const set = (k: string, v: unknown) => setF((x) => ({ ...x, [k]: v }));

  const programme = hat("programme");
  const editierbar = neu || f.status === "vorgeschlagen" || programme;

  async function speichern() {
    if (!f.titel_de?.trim()) { a.setFehler(t("Bitte einen Titel erfassen.", "Please enter a title.")); return; }
    const felder = { ...f };
    for (const k of ["id", "erstellt_am", "geaendert_am"]) delete felder[k];
    const zahl = (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(v));
    Object.assign(felder, { min_tn: zahl(f.min_tn), max_tn: zahl(f.max_tn), dauer_min: zahl(f.dauer_min) ?? 50,
      aufbau_min: zahl(f.aufbau_min) ?? 0, wiederholungen_gewuenscht: zahl(f.wiederholungen_gewuenscht) ?? 1 });
    if (await a.los(async () => {
      if (neu) {
        const r = await db.from("angebot").insert({ ...felder, eingereicht_von: status!.person.id, status: "vorgeschlagen" });
        if (r.error) throw r.error;
      } else {
        const r = await db.from("angebot").update(felder).eq("id", id!);
        if (r.error) throw r.error;
      }
    })) { toast(t("Gespeichert", "Saved")); nav(-1); }
  }
  async function loeschen() {
    if (!confirm(t("Angebot löschen?", "Delete this session?"))) return;
    if (await a.los(async () => { const r = await db.from("angebot").delete().eq("id", id!); if (r.error) throw r.error; })) nav(-1);
  }

  if (!d.daten) return <Page title={t("Angebot", "Session")} back>{d.fehler ? <Fehler text={d.fehler} /> : <Laden />}</Page>;

  return (
    <Page title={neu ? t("Neues Angebot", "New session") : t("Angebot", "Session")} back>
      {!neu && <Hinweis tone={f.status === "bestaetigt" ? "ok" : "info"}>{t("Status", "Status")}: {lbl(ANGEBOT_STATUS, f.status, lang)}
        {!editierbar && ` · ${t("Änderungen bitte ans Programme-Team.", "Please send changes to the programme team.")}`}</Hinweis>}
      <fieldset disabled={!editierbar} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="card">
          <Field label={t("Titel (Deutsch)", "Title (German)")}><Input value={f.titel_de} maxLength={80} onChange={(e) => set("titel_de", e.target.value)} /></Field>
          <Field label={t("Titel (Englisch)", "Title (English)")}><Input value={f.titel_en ?? ""} maxLength={80} onChange={(e) => set("titel_en", e.target.value)} /></Field>
          <Field label={t("Beschreibung (Deutsch)", "Description (German)")}><Textarea value={f.beschreibung_de ?? ""} maxLength={800} onChange={(e) => set("beschreibung_de", e.target.value)} /></Field>
          <Field label={t("Beschreibung (Englisch)", "Description (English)")}><Textarea value={f.beschreibung_en ?? ""} maxLength={800} onChange={(e) => set("beschreibung_en", e.target.value)} /></Field>
        </div>
        <div className="section-title">{t("Art", "Type")}</div>
        <div className="card">
          <Field label={t("Erlebniswelt", "Theme")}><Chips value={f.erlebniswelt} onChange={(v) => v && set("erlebniswelt", v)} options={optionen(WELT, lang)} /></Field>
          <Field label="Format"><Chips value={f.format} onChange={(v) => v && set("format", v)} options={optionen(FORMAT, lang)} /></Field>
          <Field label={t("Niveau", "Level")}><Chips value={f.niveau} onChange={(v) => v && set("niveau", v)} options={optionen(NIVEAU, lang)} /></Field>
          <Field label={t("Sprache", "Language")}><Chips value={f.kurssprache} onChange={(v) => v && set("kurssprache", v)} options={optionen(KURSSPRACHE, lang)} /></Field>
          <Field label={t("Sportart", "Sport")}>
            <Select value={f.sportart_id ?? ""} onChange={(e) => set("sportart_id", e.target.value || null)}>
              <option value="">–</option>
              {d.daten.sportarten.map((s) => <option key={s.id} value={s.id}>{lang === "en" ? s.name_en : s.name_de}</option>)}
            </Select>
          </Field>
        </div>
        <div className="section-title">{t("Umfang", "Size")}</div>
        <div className="card">
          <div className="grid2">
            <Field label={t("Dauer (Min.)", "Duration (min)")}><Input type="number" min={15} max={240} step={5} value={f.dauer_min ?? ""} onChange={(e) => set("dauer_min", e.target.value)} /></Field>
            <Field label={t("Wie oft anbieten?", "How many times?")}><Input type="number" min={1} max={10} value={f.wiederholungen_gewuenscht ?? 1} onChange={(e) => set("wiederholungen_gewuenscht", e.target.value)} /></Field>
            <Field label={t("Min. Teilnehmende", "Min. participants")}><Input type="number" min={0} value={f.min_tn ?? ""} onChange={(e) => set("min_tn", e.target.value)} /></Field>
            <Field label={t("Max. Teilnehmende", "Max. participants")}><Input type="number" min={1} value={f.max_tn ?? ""} onChange={(e) => set("max_tn", e.target.value)} /></Field>
          </div>
          <Toggle checked={!!f.buchungspflichtig} onChange={(v) => set("buchungspflichtig", v)} label={t("Anmeldung nötig", "Booking required")} />
          <Toggle checked={!!f.sicherheitskritisch} onChange={(v) => set("sicherheitskritisch", v)} label={t("Sicherheitskritisch", "Safety-critical")}
            hint={t("Kein automatisches Nachrücken von der Warteliste", "No automatic move-up from waiting list")} />
        </div>
        <div className="section-title">{t("Raum und Material", "Room and equipment")}</div>
        <div className="card">
          <Field label={t("Raumwunsch", "Room preference")} hint={t("z. B. Halle mit Matten, Theorieraum, draussen", "e.g. hall with mats, seminar room, outdoors")}><Input value={f.raumwunsch ?? ""} onChange={(e) => set("raumwunsch", e.target.value)} /></Field>
          <Field label={t("Material", "Equipment")}><Textarea value={f.material_bedarf ?? ""} onChange={(e) => set("material_bedarf", e.target.value)} /></Field>
          <Field label={t("Aufbauzeit vorher (Min.)", "Set-up time before (min)")}><Input type="number" min={0} max={120} step={5} value={f.aufbau_min ?? 0} onChange={(e) => set("aufbau_min", e.target.value)} /></Field>
          <Field label={t("Sicherheitshinweise", "Safety notes")}><Textarea value={f.sicherheit_hinweis ?? ""} onChange={(e) => set("sicherheit_hinweis", e.target.value)} /></Field>
          {(f.format === "outdoor" || f.erlebniswelt === "explore") && (
            <Field label={t("Schlechtwetter-Variante", "Bad-weather alternative")}><Textarea value={f.wetter_alternative_text ?? ""} onChange={(e) => set("wetter_alternative_text", e.target.value)} /></Field>
          )}
        </div>
      </fieldset>
      <div className="stack" style={{ marginTop: 16 }}>
        <Fehler text={a.fehler} />
        {editierbar && <Btn block onClick={speichern} disabled={a.laeuft}>{neu ? t("Einreichen", "Submit") : t("Speichern", "Save")}</Btn>}
        {!neu && f.status === "vorgeschlagen" && f.eingereicht_von === status!.person.id &&
          <Btn block variant="danger" onClick={loeschen} disabled={a.laeuft}>{t("Löschen", "Delete")}</Btn>}
      </div>
    </Page>
  );
}
