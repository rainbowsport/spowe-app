import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { db, q, type Row } from "../../lib/supabase";
import { useApp } from "../../lib/session";
import { eventTage, uhrzeit, useEvent, wochentag, type EventDaten } from "../../lib/event";
import { isoZuLokal, lokalZuIso, tag, tagZeit, von_bis } from "../../lib/format";
import { ANGEBOT_STATUS, WELT, lbl } from "../../lib/labels";
import { Badge, Btn, Card, Fehler, Field, Hinweis, Input, Laden, Leer, Page, Textarea, toast, useAktion, useLaden } from "../../components/ui";

// Zeitfenster des Weekends für die Schnellwahl der Verfügbarkeit – aus Beginn/Ende des Events
function vorlagen(ev: EventDaten) {
  const tage = eventTage(ev);
  const ab = uhrzeit(ev.beginn), bis = uhrzeit(ev.ende);
  return tage.map((t, i) => {
    const erster = i === 0, letzter = i === tage.length - 1;
    const wde = wochentag(t, "de"), wen = wochentag(t, "en");
    if (erster && !letzter) return { de: `${wde} ab ${ab}`, en: `${wen} from ${ab}`, von: `${t}T${ab}`, bis: `${t}T23:00` };
    if (letzter && !erster) return { de: `${wde} bis ${bis}`, en: `${wen} until ${bis}`, von: `${t}T08:00`, bis: `${t}T${bis}` };
    if (erster && letzter) return { de: `${wde} ${ab}–${bis}`, en: `${wen} ${ab}–${bis}`, von: `${t}T${ab}`, bis: `${t}T${bis}` };
    return { de: `${wde} ganzer Tag`, en: `${wen} all day`, von: `${t}T08:00`, bis: `${t}T22:00` };
  });
}

export default function TalentPortal() {
  const { status, t, lang } = useApp();
  const ev = useEvent();
  const VORLAGEN = vorlagen(ev);
  const tage = eventTage(ev);
  const ich = status!.person.id;
  const d = useLaden(async () => {
    const [profil, angebote, verf, einsaetze] = await Promise.all([
      q<Row | null>(db.from("talent_profil").select("*").eq("person_id", ich).maybeSingle()),
      q<Row[]>(db.from("angebot").select("id, titel_de, titel_en, status, erlebniswelt, dauer_min, wiederholungen_gewuenscht").eq("eingereicht_von", ich).order("erstellt_am")),
      q<Row[]>(db.from("talent_verfuegbarkeit").select("*").eq("person_id", ich).order("von")),
      q<Row[]>(db.from("termin_talent").select("rolle, bestaetigt_am, rueckbestaetigt_am, termin:termin_id(id, start, ende, status, ressource:ressource_id(name), angebot:angebot_id(titel_de, titel_en))").eq("person_id", ich)),
    ]);
    return { profil, angebote, verf, einsaetze: einsaetze.filter((e) => e.termin).sort((a, b) => a.termin.start.localeCompare(b.termin.start)) };
  });

  const [p, setP] = useState<Row>({});
  const [von, setVon] = useState("");
  const [bis, setBis] = useState("");
  const a = useAktion();
  useEffect(() => { if (d.daten) setP(d.daten.profil ?? {}); }, [d.daten]);

  async function profilSpeichern() {
    if (await a.los(async () => {
      const r = await db.from("talent_profil").upsert({ person_id: ich, qualifikation: p.qualifikation ?? null, kurzbio_de: p.kurzbio_de ?? null,
        kurzbio_en: p.kurzbio_en ?? null, wunsch_konditionen: p.wunsch_konditionen ?? null });
      if (r.error) throw r.error;
    })) toast(t("Gespeichert", "Saved"));
  }
  async function verfDazu(v: string, b: string) {
    if (!v || !b || b <= v) { a.setFehler(t("Bitte Beginn und Ende wählen.", "Please choose start and end.")); return; }
    if (await a.los(async () => {
      const r = await db.from("talent_verfuegbarkeit").insert({ person_id: ich, von: lokalZuIso(v), bis: lokalZuIso(b) });
      if (r.error) throw r.error;
    })) { setVon(""); setBis(""); d.laden(); }
  }
  async function verfWeg(id: string) {
    if (await a.los(async () => { const r = await db.from("talent_verfuegbarkeit").delete().eq("id", id); if (r.error) throw r.error; })) d.laden();
  }
  async function rueckbestaetigen(terminId: string) {
    if (await a.los(async () => {
      const r = await db.from("termin_talent").update({ rueckbestaetigt_am: new Date().toISOString() }).eq("termin_id", terminId).eq("person_id", ich);
      if (r.error) throw r.error;
    })) { toast(t("Bestätigt – danke!", "Confirmed – thanks!")); d.laden(); }
  }

  if (!d.daten) return <Page title="Talent" back="/">{d.fehler ? <Fehler text={d.fehler} retry={d.laden} /> : <Laden />}</Page>;
  const titel = (x: Row) => (lang === "en" && x?.titel_en ? x.titel_en : x?.titel_de);

  return (
    <Page title={t("Talent-Bereich", "Talent area")} back="/">
      <Hinweis>{t("Erfasse hier deine Angebote und wann du da bist. Das Programme-Team plant daraus den Stundenplan und meldet sich bei dir.",
        "Enter your sessions and when you're available. The programme team builds the timetable from this and gets back to you.")}</Hinweis>

      <div className="row-between"><div className="section-title">{t("Meine Angebote", "My sessions")}</div>
        <Link to="/talent/angebot/neu" className="btn btn-primary btn-sm" style={{ marginTop: 12 }}>+ {t("Neu", "New")}</Link></div>
      <div className="stack">
        {d.daten.angebote.map((x) => (
          <Card key={x.id} to={`/talent/angebot/${x.id}`}>
            <div className="row-between"><b><span className={`welt welt-${x.erlebniswelt}`} />{titel(x)}</b>
              <Badge tone={x.status === "bestaetigt" ? "ok" : x.status === "abgesagt" ? "err" : "neutral"}>{lbl(ANGEBOT_STATUS, x.status, lang)}</Badge></div>
            <small>{lbl(WELT, x.erlebniswelt, lang)} · {x.dauer_min} min · {x.wiederholungen_gewuenscht}×</small>
          </Card>
        ))}
        {!d.daten.angebote.length && <Leer>{t("Noch keine Angebote erfasst.", "No sessions yet.")}</Leer>}
      </div>

      <div className="section-title">{t("Meine Einsätze", "My schedule")}</div>
      <div className="stack">
        {d.daten.einsaetze.map((e) => (
          <div key={e.termin.id} className="card termin">
            <div className="termin-zeit">{tag(e.termin.start, lang)}<small>{von_bis(e.termin.start, e.termin.ende, lang)}</small></div>
            <div>
              <Link to={`/talent/einsatz/${e.termin.id}`}><b>{titel(e.termin.angebot)}</b></Link>
              <div><small>{e.termin.ressource?.name ?? t("Raum folgt", "Room tbc")} · {e.rolle}</small></div>
              <div className="row" style={{ marginTop: 6 }}>
                {e.termin.status === "abgesagt" ? <Badge tone="err">{t("Abgesagt", "Cancelled")}</Badge>
                  : e.rueckbestaetigt_am ? <Badge tone="ok">{t("Von dir bestätigt", "Confirmed by you")}</Badge>
                  : <Btn small onClick={() => rueckbestaetigen(e.termin.id)} disabled={a.laeuft}>{t("Zeit passt – bestätigen", "Time works – confirm")}</Btn>}
              </div>
            </div>
          </div>
        ))}
        {!d.daten.einsaetze.length && <Leer>{t("Noch nicht eingeplant.", "Not scheduled yet.")}</Leer>}
      </div>

      <div className="section-title">{t("Wann bist du da?", "When are you available?")}</div>
      <div className="card">
        {d.daten.verf.map((v) => (
          <div key={v.id} className="row-between" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
            <span>{tagZeit(v.von, lang)} – {tagZeit(v.bis, lang)}</span>
            <button className="link" onClick={() => verfWeg(v.id)}>{t("Entfernen", "Remove")}</button>
          </div>
        ))}
        {!d.daten.verf.length && <p className="muted" style={{ fontSize: 14 }}>{t("Ohne Angabe gehen wir davon aus, dass du das ganze Weekend da bist.", "Without an entry we assume you're there all weekend.")}</p>}
        <div className="row" style={{ margin: "12px 0" }}>
          {VORLAGEN.map((v) => <Btn key={v.von} small variant="soft" onClick={() => verfDazu(v.von, v.bis)}>+ {lang === "en" ? v.en : v.de}</Btn>)}
        </div>
        <div className="grid2">
          <Field label={t("Von", "From")}><Input type="datetime-local" value={von} min={`${tage[0]}T08:00`} max={`${tage[tage.length - 1]}T23:00`} onChange={(e) => setVon(e.target.value)} /></Field>
          <Field label={t("Bis", "Until")}><Input type="datetime-local" value={bis || (von ? isoZuLokal(new Date(new Date(lokalZuIso(von)!).getTime() + 3 * 3600e3).toISOString()) : "")} onChange={(e) => setBis(e.target.value)} /></Field>
        </div>
        <Btn small variant="ghost" onClick={() => verfDazu(von, bis)}>{t("Zeitfenster hinzufügen", "Add time slot")}</Btn>
      </div>

      <div className="section-title">{t("Über dich", "About you")}</div>
      <div className="card">
        <Field label={t("Qualifikation, Erfahrung", "Qualifications, experience")}><Textarea value={p.qualifikation ?? ""} onChange={(e) => setP({ ...p, qualifikation: e.target.value })} /></Field>
        <Field label={t("Kurzbio (Deutsch)", "Short bio (German)")} hint={t("Erscheint im Programm", "Shown in the programme")}><Textarea value={p.kurzbio_de ?? ""} maxLength={400} onChange={(e) => setP({ ...p, kurzbio_de: e.target.value })} /></Field>
        <Field label={t("Kurzbio (Englisch)", "Short bio (English)")}><Textarea value={p.kurzbio_en ?? ""} maxLength={400} onChange={(e) => setP({ ...p, kurzbio_en: e.target.value })} /></Field>
        <Field label={t("Wünsche an uns", "Requests")} hint={t("z. B. Material, Zeiten, Konditionen", "e.g. equipment, times, conditions")}><Textarea value={p.wunsch_konditionen ?? ""} onChange={(e) => setP({ ...p, wunsch_konditionen: e.target.value })} /></Field>
        <Btn onClick={profilSpeichern} disabled={a.laeuft}>{t("Speichern", "Save")}</Btn>
      </div>
      <Fehler text={a.fehler} />
    </Page>
  );
}
