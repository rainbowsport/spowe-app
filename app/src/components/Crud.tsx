import { useState, type ReactNode } from "react";
import { db, q, type Row } from "../lib/supabase";
import { isoZuLokal, lokalZuIso } from "../lib/format";
import { Btn, Chips, Fehler, Field, Input, Laden, Leer, Select, Sheet, Textarea, Toggle, toast, useAktion, useLaden } from "./ui";

export interface Feld {
  key: string;
  label: string;
  typ?: "text" | "textarea" | "number" | "bool" | "select" | "datetime" | "multi" | "date";
  options?: { value: string; label: string }[];
  hint?: string;
  pflicht?: boolean;
}

/** Einfache Pflege einer Tabelle: Liste + Bearbeiten im Sheet */
export default function Crud({ table, felder, order = "id", ascending = true, zeile, neu = {}, pk = "id", titel, filter, select = "*", leerText }:
  { table: string; felder: Feld[]; order?: string; ascending?: boolean; zeile: (r: Row) => ReactNode; neu?: Row; pk?: string;
    titel?: string; filter?: (r: Row) => boolean; select?: string; leerText?: string }) {
  const d = useLaden(() => q<Row[]>(db.from(table).select(select).order(order, { ascending })), [table]);
  const [edit, setEdit] = useState<Row | null>(null);
  const [istNeu, setIstNeu] = useState(false);
  const a = useAktion();

  const sauber = (r: Row) => {
    const x: Row = {};
    for (const f of felder) {
      let v = r[f.key];
      if (f.typ === "number") v = v === "" || v === null || v === undefined ? null : Number(v);
      if (f.typ === "datetime") v = v ? lokalZuIso(v) : null;
      if ((f.typ === "text" || f.typ === "textarea" || f.typ === "select" || f.typ === "date") && typeof v === "string") v = v.trim() || null;
      x[f.key] = v;
    }
    return x;
  };

  async function speichern() {
    const fehlt = felder.find((f) => f.pflicht && (edit![f.key] === null || edit![f.key] === undefined || edit![f.key] === ""));
    if (fehlt) { a.setFehler(`${fehlt.label} fehlt`); return; }
    if (await a.los(async () => {
      const daten = sauber(edit!);
      const r = istNeu ? await db.from(table).insert(daten) : await db.from(table).update(daten).eq(pk, edit![pk]);
      if (r.error) throw r.error;
    })) { setEdit(null); toast("Gespeichert"); d.laden(); }
  }
  async function loeschen() {
    if (!confirm("Wirklich löschen?")) return;
    if (await a.los(async () => { const r = await db.from(table).delete().eq(pk, edit![pk]); if (r.error) throw r.error; })) { setEdit(null); d.laden(); }
  }
  const oeffnen = (r: Row, n: boolean) => {
    const x = { ...r };
    for (const f of felder) if (f.typ === "datetime") x[f.key] = isoZuLokal(x[f.key]);
    setEdit(x); setIstNeu(n); a.setFehler(null);
  };

  const liste = (d.daten ?? []).filter(filter ?? (() => true));
  return (
    <div>
      <div className="row-between" style={{ marginBottom: 10 }}>
        {titel ? <h2>{titel}</h2> : <span />}
        <Btn small onClick={() => oeffnen({ ...neu }, true)}>+ Neu</Btn>
      </div>
      <Fehler text={d.fehler} retry={d.laden} />
      {d.laedt && !d.daten && <Laden />}
      <div className="stack">
        {liste.map((r) => <div key={r[pk]} className="card card-link" onClick={() => oeffnen(r, false)}>{zeile(r)}</div>)}
        {d.daten && !liste.length && <Leer>{leerText ?? "Noch keine Einträge."}</Leer>}
      </div>
      <Sheet offen={!!edit} onClose={() => setEdit(null)} title={istNeu ? "Neu" : "Bearbeiten"}>
        {edit && felder.map((f) => {
          const v = edit[f.key];
          const set = (x: unknown) => setEdit({ ...edit, [f.key]: x });
          if (f.typ === "bool") return <Toggle key={f.key} checked={!!v} onChange={set} label={f.label} hint={f.hint} />;
          return (
            <Field key={f.key} label={f.label + (f.pflicht ? " *" : "")} hint={f.hint}>
              {f.typ === "textarea" ? <Textarea value={v ?? ""} onChange={(e) => set(e.target.value)} />
               : f.typ === "select" ? <Select value={v ?? ""} onChange={(e) => set(e.target.value || null)}><option value="">–</option>{f.options!.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
               : f.typ === "multi" ? <Chips multi value={v ?? []} onChange={(x) => set(x.length ? x : null)} options={f.options!} />
               : <Input type={f.typ === "number" ? "number" : f.typ === "datetime" ? "datetime-local" : f.typ === "date" ? "date" : "text"} value={v ?? ""} onChange={(e) => set(e.target.value)} />}
            </Field>
          );
        })}
        <Fehler text={a.fehler} />
        <div className="row" style={{ marginTop: 10 }}>
          <Btn onClick={speichern} disabled={a.laeuft}>Speichern</Btn>
          {!istNeu && <Btn variant="danger" onClick={loeschen} disabled={a.laeuft}>Löschen</Btn>}
        </div>
      </Sheet>
    </div>
  );
}
