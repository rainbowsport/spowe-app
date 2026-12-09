import { db, q, type Row } from "../../lib/supabase";
import { tagZeit } from "../../lib/format";
import { Badge, Fehler, Laden, Leer, Page, useLaden } from "../../components/ui";

export default function FeedbackListe() {
  const d = useLaden(() => q<Row[]>(db.from("feedback").select("*, termin:termin_id(start, angebot:angebot_id(titel_de))").order("erstellt_am", { ascending: false })));
  const schnitt = (b: string) => {
    const xs = (d.daten ?? []).filter((f) => (f.bereich ?? "allgemein") === b && f.bewertung);
    return xs.length ? (xs.reduce((s, f) => s + f.bewertung, 0) / xs.length).toFixed(1) : null;
  };
  const bereiche = [...new Set((d.daten ?? []).map((f) => f.bereich ?? "allgemein"))];
  return (
    <Page title="Feedback">
      <Fehler text={d.fehler} retry={d.laden} />
      {!d.daten && !d.fehler && <Laden />}
      {bereiche.length > 0 && <div className="kpi" style={{ marginBottom: 14 }}>{bereiche.map((b) => <div key={b} className="card"><b>{schnitt(b) ?? "–"}</b><small>{b} ★</small></div>)}</div>}
      <div className="stack">
        {d.daten?.map((f) => (
          <div key={f.id} className="card">
            <div className="row-between"><span><Badge>{f.bereich ?? "allgemein"}</Badge> {f.bewertung && "★".repeat(f.bewertung)}</span><small>{tagZeit(f.erstellt_am)}</small></div>
            {f.termin && <small>{f.termin.angebot?.titel_de}</small>}
            {f.text && <p style={{ marginTop: 6 }}>{f.text}</p>}
            {!f.person_id && <small>anonym</small>}
          </div>
        ))}
        {d.daten && !d.daten.length && <Leer>Noch kein Feedback.</Leer>}
      </div>
    </Page>
  );
}
