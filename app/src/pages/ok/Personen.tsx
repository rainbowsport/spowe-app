import { useState } from "react";
import { db, q, type Row } from "../../lib/supabase";
import { ROLLE, lbl, optionen } from "../../lib/labels";
import { Badge, Btn, Fehler, Hinweis, Input, Laden, Leer, Page, Select, useAktion, useLaden } from "../../components/ui";

const BEREICHE = ["", "bar", "check_in", "welcome", "games", "material", "aufbau", "abbau", "eingang", "springer"];

export default function Personen() {
  const [suche, setSuche] = useState("");
  const [nurTeam, setNurTeam] = useState(true);
  const d = useLaden(async () => {
    const s = suche.trim().replace(/[%,()]/g, "");
    let abfrage = db.from("person").select("id, vorname, nachname, email, anzeigename, rollen:rolle_zuordnung(id, rolle, bereich)").order("nachname").limit(100);
    if (s) abfrage = abfrage.or(`vorname.ilike.%${s}%,nachname.ilike.%${s}%,email.ilike.%${s}%,anzeigename.ilike.%${s}%`);
    return q<Row[]>(abfrage);
  }, [suche]);
  const [neu, setNeu] = useState<Record<string, { rolle: string; bereich: string }>>({});
  const a = useAktion();

  const liste = (d.daten ?? []).filter((p) => !nurTeam || suche || (p.rollen ?? []).some((r: Row) => r.rolle !== "gast"));

  async function hinzu(p: Row) {
    const n = neu[p.id] ?? { rolle: "crew", bereich: "" };
    if (await a.los(async () => {
      const r = await db.from("rolle_zuordnung").insert({ person_id: p.id, rolle: n.rolle, bereich: n.bereich || null });
      if (r.error) throw r.error;
    })) d.laden();
  }
  async function weg(id: string) {
    if (await a.los(async () => { const r = await db.from("rolle_zuordnung").delete().eq("id", id); if (r.error) throw r.error; })) d.laden();
  }

  return (
    <Page title="Rollen und Berechtigungen" wide>
      <Hinweis>Rollen aus dem Ticket (Gast, Talent, Extended Crew, OK) setzt der Sync. Hier vergibst du zusätzliche Aufgaben:
        Captain, Hospitality, Programme, Finanzen, Crew mit Bereich (z. B. «bar» für das Einlösen der Credits). Hospitality sieht Allergien – nur wenigen Personen geben.</Hinweis>
      <div className="row" style={{ marginBottom: 12 }}>
        <Input placeholder="Name oder E-Mail" value={suche} onChange={(e) => setSuche(e.target.value)} style={{ maxWidth: 320 }} />
        <button className={`chip${nurTeam ? " on" : ""}`} onClick={() => setNurTeam(!nurTeam)}>Nur Team</button>
      </div>
      <Fehler text={d.fehler ?? a.fehler} />
      {d.laedt && !d.daten && <Laden />}
      <div className="scroll-x"><table className="tab">
        <thead><tr><th>Person</th><th>Rollen</th><th>Hinzufügen</th></tr></thead>
        <tbody>{liste.map((p) => {
          const n = neu[p.id] ?? { rolle: "crew", bereich: "" };
          return (
            <tr key={p.id}>
              <td><b>{p.vorname} {p.nachname}</b><br /><small>{p.email}</small></td>
              <td><div className="row" style={{ gap: 4 }}>{(p.rollen ?? []).map((r: Row) => (
                <Badge key={r.id} tone={r.rolle === "gast" ? "neutral" : "accent"}>{lbl(ROLLE, r.rolle)}{r.bereich ? ` · ${r.bereich}` : ""}{" "}
                  <button className="link" style={{ textDecoration: "none" }} onClick={() => weg(r.id)} aria-label="Entfernen">×</button></Badge>
              ))}</div></td>
              <td><div className="row" style={{ flexWrap: "nowrap" }}>
                <Select value={n.rolle} onChange={(e) => setNeu({ ...neu, [p.id]: { ...n, rolle: e.target.value } })} style={{ padding: "6px 8px", fontSize: 14 }}>
                  {optionen(ROLLE).filter((o) => o.value !== "admin").map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
                {["crew", "captain"].includes(n.rolle) && (
                  <Select value={n.bereich} onChange={(e) => setNeu({ ...neu, [p.id]: { ...n, bereich: e.target.value } })} style={{ padding: "6px 8px", fontSize: 14 }}>
                    {BEREICHE.map((b) => <option key={b} value={b}>{b || "ohne Bereich"}</option>)}
                  </Select>
                )}
                <Btn small onClick={() => hinzu(p)} disabled={a.laeuft}>+</Btn>
              </div></td>
            </tr>
          );
        })}</tbody>
      </table></div>
      {d.daten && !liste.length && <Leer>Niemand gefunden.</Leer>}
    </Page>
  );
}
