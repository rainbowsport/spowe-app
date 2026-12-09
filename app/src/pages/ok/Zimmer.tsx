import { useMemo, useState } from "react";
import { db, q, rpc, type Row } from "../../lib/supabase";
import { datum } from "../../lib/format";
import { Badge, Btn, Fehler, Hinweis, Input, Laden, Page, Segment, Select, toast, useAktion, useLaden } from "../../components/ui";
import Crud from "../../components/Crud";

async function lade() {
  const [personen, zimmer, kategorien, naechte] = await Promise.all([
    rpc<Row[]>("zimmer_planung"),
    q<Row[]>(db.from("zimmer").select("*").order("nummer")),
    q<Row[]>(db.from("zimmer_kategorie").select("*")),
    q<Row[]>(db.from("nacht").select("*").order("datum")),
  ]);
  return { personen, zimmer, kategorien, naechte };
}
type Daten = Awaited<ReturnType<typeof lade>>;

/** belegt[zimmer_id][nacht] = Personen */
function belegung(d: Daten) {
  const m = new Map<string, Map<string, Row[]>>();
  for (const p of d.personen) for (const b of p.belegung ?? []) {
    if (!m.has(b.zimmer_id)) m.set(b.zimmer_id, new Map());
    const n = m.get(b.zimmer_id)!;
    n.set(b.nacht, [...(n.get(b.nacht) ?? []), p]);
  }
  return m;
}

/** Automatische Verteilung: Wunschgruppen zusammen, gleiche Kategorie, alle Nächte im selben Zimmer */
function verteile(d: Daten): { person_id: string; zimmer_id: string; nacht: string }[] {
  const offen = d.personen.filter((p) => !(p.belegung ?? []).length);
  const offenIds = new Set(offen.map((p) => p.person_id));
  // Gruppen über nicht verworfene Wünsche (Union-Find)
  const eltern = new Map<string, string>();
  const finde = (x: string): string => { const e = eltern.get(x) ?? x; if (e === x) return x; const r = finde(e); eltern.set(x, r); return r; };
  for (const p of offen) for (const m of p.matches ?? []) {
    if (m.status === "verworfen" || !offenIds.has(m.person_id)) continue;
    const andere = d.personen.find((x) => x.person_id === m.person_id);
    if (andere?.zimmer_kategorie !== p.zimmer_kategorie || p.exklusiv || andere?.exklusiv) continue;
    eltern.set(finde(p.person_id), finde(m.person_id));
  }
  const gruppen = new Map<string, Row[]>();
  for (const p of offen) { const g = finde(p.person_id); gruppen.set(g, [...(gruppen.get(g) ?? []), p]); }

  const bel = belegung(d);
  const frei = (z: Row, nacht: string) => z.betten - (bel.get(z.id)?.get(nacht)?.length ?? 0);
  const exklusivBelegt = (z: Row, nacht: string) => (bel.get(z.id)?.get(nacht) ?? []).some((p) => p.exklusiv);
  const ergebnis: { person_id: string; zimmer_id: string; nacht: string }[] = [];
  const buche = (z: Row, p: Row) => {
    for (const n of p.naechte ?? []) {
      if (!bel.has(z.id)) bel.set(z.id, new Map());
      bel.get(z.id)!.set(n, [...(bel.get(z.id)!.get(n) ?? []), p]);
      ergebnis.push({ person_id: p.person_id, zimmer_id: z.id, nacht: n });
    }
  };
  const reserviertOk = (z: Row, p: Row) => z.reserviert_fuer === "frei"
    || (z.reserviert_fuer === "ok" && p.rollen?.includes("ok")) || (z.reserviert_fuer === "talent" && p.rollen?.some((r: string) => r.includes("talent")))
    || (z.reserviert_fuer === "crew" && p.rollen?.some((r: string) => r.includes("crew")));

  // Grosse Gruppen zuerst, dann Barrierefreiheit/Ruhe, dann Rest
  const liste = [...gruppen.values()].sort((a, b) => b.length - a.length || Number(b.some((p) => p.barrierefrei)) - Number(a.some((p) => p.barrierefrei)));
  for (const g of liste) {
    let rest = [...g];
    while (rest.length) {
      const kat = rest[0].zimmer_kategorie;
      const exklusiv = rest[0].exklusiv;
      const naechte: string[] = [...new Set(rest.flatMap((p) => p.naechte ?? []))];
      const passend = d.zimmer.filter((z) => z.kategorie === kat && reserviertOk(z, rest[0])
        && (!rest.some((p) => p.barrierefrei) || z.barrierefrei)
        && naechte.every((n) => !exklusivBelegt(z, n) && (!exklusiv || frei(z, n) === z.betten)));
      // Zimmer, in dem möglichst viele der Gruppe Platz haben; bei Gleichstand das vollere (Betten gut ausnutzen)
      const platz = (z: Row) => Math.min(...naechte.map((n) => frei(z, n)));
      const kandidat = passend.filter((z) => platz(z) > 0).sort((a, b) => Math.min(platz(b), rest.length) - Math.min(platz(a), rest.length) || platz(a) - platz(b))[0];
      if (!kandidat) break;
      const anzahl = exklusiv ? 1 : Math.min(platz(kandidat), rest.length);
      for (const p of rest.slice(0, anzahl)) buche(kandidat, p);
      rest = rest.slice(anzahl);
    }
  }
  return ergebnis;
}

export default function Zimmer() {
  const [tab, setTab] = useState<"personen" | "zimmer" | "liste">("personen");
  const d = useLaden(lade);
  const a = useAktion();
  const [suche, setSuche] = useState("");
  const [nurOffen, setNurOffen] = useState(true);

  const bel = useMemo(() => (d.daten ? belegung(d.daten) : new Map()), [d.daten]);
  const offenAnz = (d.daten?.personen ?? []).filter((p) => !(p.belegung ?? []).length).length;
  const vorgeschlagen = (d.daten?.personen ?? []).flatMap((p) => p.belegung ?? []).filter((b: Row) => b.status === "vorgeschlagen").length;

  async function auswerten() {
    if (await a.los(async () => { const n = await rpc<number>("schlage_zimmer_matches_vor", { p_schwelle: 0.45 }); toast(`${n} Wunsch-Treffer gefunden`); })) d.laden();
  }
  async function auto() {
    const v = verteile(d.daten!);
    if (!v.length) { toast("Keine passenden freien Betten gefunden"); return; }
    if (!confirm(`${new Set(v.map((x) => x.person_id)).size} Personen automatisch einteilen (als Vorschlag)?`)) return;
    if (await a.los(async () => {
      const r = await db.from("zimmer_belegung").insert(v.map((x) => ({ ...x, quelle: "algorithmus", status: "vorgeschlagen" })));
      if (r.error) throw r.error;
    })) d.laden();
  }
  async function alleBestaetigen() {
    if (!confirm(`${vorgeschlagen} vorgeschlagene Belegungen bestätigen?`)) return;
    if (await a.los(async () => {
      const r = await db.from("zimmer_belegung").update({ status: "bestaetigt", bestaetigt_am: new Date().toISOString() }).eq("status", "vorgeschlagen");
      if (r.error) throw r.error;
    })) d.laden();
  }
  async function zuteilen(p: Row, zimmerId: string) {
    if (await a.los(async () => {
      const r1 = await db.from("zimmer_belegung").delete().eq("person_id", p.person_id);
      if (r1.error) throw r1.error;
      if (!zimmerId) return;
      const z = d.daten!.zimmer.find((x) => x.id === zimmerId)!;
      const r2 = await db.from("zimmer_belegung").insert((p.naechte ?? []).map((n: string) => ({
        person_id: p.person_id, zimmer_id: zimmerId, nacht: n, quelle: "manuell", status: "bestaetigt",
        bestaetigt_am: new Date().toISOString(), kategorie_abweichung_ok: z.kategorie !== p.zimmer_kategorie,
      })));
      if (r2.error) throw r2.error;
    })) d.laden();
  }
  async function match(p: Row, m: Row, status: string) {
    if (await a.los(async () => {
      const r = await db.from("zimmer_wunsch_match").update({ status }).eq("person_id", p.person_id).eq("wunsch_person_id", m.person_id);
      if (r.error) throw r.error;
    })) d.laden();
  }

  const freieBetten = (z: Row, naechte: string[]) => Math.min(...naechte.map((n) => z.betten - (bel.get(z.id)?.get(n)?.length ?? 0)));
  const liste = (d.daten?.personen ?? []).filter((p) => (!nurOffen || !(p.belegung ?? []).length || (p.belegung ?? []).some((b: Row) => b.status === "vorgeschlagen"))
    && (!suche || `${p.name} ${p.wunsch_freitext ?? ""}`.toLowerCase().includes(suche.toLowerCase())));

  return (
    <Page title="Zimmer" wide actions={<>
      <Btn small variant="ghost" onClick={auswerten} disabled={a.laeuft}>Wünsche auswerten</Btn>
      <Btn small variant="soft" onClick={auto} disabled={a.laeuft || !d.daten}>Automatisch verteilen</Btn>
      {vorgeschlagen > 0 && <Btn small onClick={alleBestaetigen} disabled={a.laeuft}>{vorgeschlagen} bestätigen</Btn>}
    </>}>
      <Hinweis>Die Zuteilung sehen die Gäste nicht in der App. Sie erfahren ihr Zimmer beim Check-in.</Hinweis>
      <Segment value={tab} onChange={setTab} options={[{ value: "personen", label: `Personen (${offenAnz} offen)` }, { value: "liste", label: "Belegung" }, { value: "zimmer", label: "Zimmer erfassen" }]} />
      <Fehler text={d.fehler ?? a.fehler} retry={d.laden} />
      {!d.daten && !d.fehler && <Laden />}

      {d.daten && tab === "personen" && <>
        <div className="row" style={{ marginBottom: 10 }}>
          <Input placeholder="Name oder Wunsch suchen" value={suche} onChange={(e) => setSuche(e.target.value)} style={{ maxWidth: 320 }} />
          <button className={`chip${nurOffen ? " on" : ""}`} onClick={() => setNurOffen(!nurOffen)}>Nur offene und Vorschläge</button>
        </div>
        <div className="scroll-x"><table className="tab">
          <thead><tr><th>Person</th><th>Gebucht</th><th>Wunsch (Eventfrog)</th><th>Erkannt</th><th>Zimmer</th></tr></thead>
          <tbody>{liste.map((p) => {
            const aktuell = (p.belegung ?? [])[0];
            return (
              <tr key={p.person_id}>
                <td><b>{p.name}</b>{p.pronomen && <small> · {p.pronomen}</small>}<br />
                  <small>{(p.naechte ?? []).map((n: string) => datum(n).replace(/ \d{4}$/, "")).join(", ")}</small>
                  {p.barrierefrei && <> <Badge tone="warn">barrierefrei</Badge></>}{p.ruhig && <> <Badge>ruhig</Badge></>}</td>
                <td>{p.kategorie}{p.exklusiv && <> <Badge tone="accent">allein</Badge></>}</td>
                <td><small>{p.wunsch_freitext ?? "–"}</small></td>
                <td>{(p.matches ?? []).map((m: Row) => (
                  <div key={m.person_id} className="row" style={{ gap: 4, marginBottom: 4 }}>
                    <Badge tone={m.status === "bestaetigt" ? "ok" : m.status === "verworfen" ? "err" : "neutral"}>{m.name} {Math.round(m.aehnlichkeit * 100)}%</Badge>
                    {m.status === "vorschlag" && <><button className="link" onClick={() => match(p, m, "bestaetigt")}>✓</button><button className="link" onClick={() => match(p, m, "verworfen")}>✗</button></>}
                  </div>
                ))}</td>
                <td>
                  <Select value={aktuell?.zimmer_id ?? ""} onChange={(e) => zuteilen(p, e.target.value)} style={{ minWidth: 150, padding: "6px 8px", fontSize: 14 }}>
                    <option value="">–</option>
                    {d.daten!.zimmer.filter((z) => z.kategorie === p.zimmer_kategorie || z.id === aktuell?.zimmer_id).map((z) => {
                      const f = freieBetten(z, p.naechte ?? []);
                      return <option key={z.id} value={z.id} disabled={f <= 0 && z.id !== aktuell?.zimmer_id}>{z.nummer} ({f} frei)</option>;
                    })}
                    <optgroup label="Andere Kategorie (Upgrade)">
                      {d.daten!.zimmer.filter((z) => z.kategorie !== p.zimmer_kategorie).map((z) => <option key={z.id} value={z.id}>{z.nummer} · {z.kategorie} ({freieBetten(z, p.naechte ?? [])} frei)</option>)}
                    </optgroup>
                  </Select>
                  {aktuell && <div><Badge tone={aktuell.status === "bestaetigt" ? "ok" : "warn"}>{aktuell.status}</Badge></div>}
                </td>
              </tr>
            );
          })}</tbody>
        </table></div>
      </>}

      {d.daten && tab === "liste" && (
        <div className="scroll-x"><table className="tab">
          <thead><tr><th>Zimmer</th><th>Kategorie</th>{d.daten.naechte.map((n) => <th key={n.datum}>{n.bezeichnung}</th>)}</tr></thead>
          <tbody>{d.daten.zimmer.map((z) => (
            <tr key={z.id}>
              <td><b>{z.nummer}</b>{z.reserviert_fuer !== "frei" && <> <Badge>{z.reserviert_fuer}</Badge></>}</td>
              <td>{z.kategorie} · {z.betten} Betten</td>
              {d.daten!.naechte.map((n) => {
                const ps: Row[] = bel.get(z.id)?.get(n.datum) ?? [];
                return <td key={n.datum}><small>{ps.map((p) => p.name).join(", ") || "–"}</small><br /><Badge tone={ps.length >= z.betten ? "ok" : ps.length ? "warn" : "neutral"}>{ps.length}/{z.betten}</Badge></td>;
              })}
            </tr>
          ))}</tbody>
        </table></div>
      )}

      {d.daten && tab === "zimmer" && (
        <Crud table="zimmer" order="nummer" neu={{ betten: 3, kategorie: "standard", reserviert_fuer: "frei" }}
          felder={[
            { key: "nummer", label: "Nummer", pflicht: true }, { key: "gebaeude", label: "Gebäude" }, { key: "stock", label: "Stock" },
            { key: "kategorie", label: "Kategorie", typ: "select", pflicht: true, options: d.daten.kategorien.map((k) => ({ value: k.code, label: k.name_de })) },
            { key: "betten", label: "Betten", typ: "number", pflicht: true },
            { key: "reserviert_fuer", label: "Reserviert für", typ: "select", options: [{ value: "frei", label: "frei" }, { value: "ok", label: "OK" }, { value: "talent", label: "Talents" }, { value: "crew", label: "Crew" }] },
            { key: "barrierefrei", label: "Barrierefrei", typ: "bool" }, { key: "ruhig", label: "Ruhige Lage", typ: "bool" },
            { key: "bemerkung", label: "Bemerkung", typ: "textarea" },
          ]}
          zeile={(z) => <div className="row-between"><b>{z.nummer}</b><small>{z.kategorie} · {z.betten} Betten{z.barrierefrei ? " · barrierefrei" : ""}</small></div>} />
      )}
    </Page>
  );
}
