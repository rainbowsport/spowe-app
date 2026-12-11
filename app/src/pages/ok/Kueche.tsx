import { db, q, rpc, type Row } from "../../lib/supabase";
import { datum } from "../../lib/format";
import { Btn, Fehler, Hinweis, Laden, Page, useLaden } from "../../components/ui";
import { eventSlug, useEvent } from "../../lib/event";

const ART: Record<string, string> = { fruehstueck: "Frühstück", mittag: "Mittagessen", abend: "Abendessen" };

function csv(zeilen: (string | number | null)[][], name: string) {
  const s = zeilen.map((z) => z.map((x) => `"${String(x ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob(["﻿" + s], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = `${name}-kueche.csv`; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function Kueche() {
  const ev = useEvent();
  const d = useLaden(async () => {
    const [zahlen, sensibel] = await Promise.all([
      rpc<Row[]>("kuechen_zahlen"),
      q<Row[]>(db.from("profil_sensibel").select("ernaehrung, allergien, unterstuetzungsbedarf, person:person_id(vorname, nachname)").or("allergien.not.is.null,unterstuetzungsbedarf.not.is.null")),
    ]);
    return { zahlen, sensibel };
  });

  const gruppen = new Map<string, Row[]>();
  for (const z of d.daten?.zahlen ?? []) { const k = `${z.tag}|${z.art}`; gruppen.set(k, [...(gruppen.get(k) ?? []), z]); }

  return (
    <Page title="Küche" wide actions={d.daten && <Btn small variant="soft" onClick={() => csv([
      ["Tag", "Mahlzeit", "Ort", "Ernährung", "Anzahl"], ...d.daten!.zahlen.map((z) => [z.tag, ART[z.art], z.ort, z.ernaehrung, z.anzahl]),
      [], ["Name", "Ernährung", "Allergien", "Unterstützung"],
      ...d.daten!.sensibel.map((s) => [`${s.person?.vorname} ${s.person?.nachname}`, s.ernaehrung, s.allergien, s.unterstuetzungsbedarf])], eventSlug(ev))}>CSV exportieren</Btn>}>
      <Hinweis tone="warn">Gesundheitsdaten: nur an die Küche weitergeben, nicht ausdrucken und herumliegen lassen. Sie werden nach dem Weekend gelöscht.</Hinweis>
      <Fehler text={d.fehler} retry={d.laden} />
      {!d.daten && !d.fehler && <Laden />}
      <div className="grid3">
        {[...gruppen.entries()].map(([k, zs]) => {
          const [tag, art] = k.split("|");
          const total = zs.reduce((x, z) => x + Number(z.anzahl), 0);
          return (
            <div key={k} className="card">
              <small>{datum(tag)}</small><h3>{ART[art]}</h3>
              <div style={{ fontFamily: "var(--display)", fontSize: 30, fontWeight: 700 }}>{total}</div>
              {zs.map((z, i) => <div key={i} className="row-between"><small>{z.ernaehrung}{zs.some((y) => y.ort !== z.ort) ? ` · ${z.ort}` : ""}</small><b>{z.anzahl}</b></div>)}
            </div>
          );
        })}
      </div>
      {!!d.daten?.sensibel.length && <>
        <div className="section-title">Allergien und Bedürfnisse ({d.daten.sensibel.length})</div>
        <div className="scroll-x"><table className="tab">
          <thead><tr><th>Name</th><th>Ernährung</th><th>Allergien</th><th>Unterstützung</th></tr></thead>
          <tbody>{d.daten.sensibel.map((s, i) => <tr key={i}><td>{s.person?.vorname} {s.person?.nachname}</td><td>{s.ernaehrung}</td><td>{s.allergien}</td><td>{s.unterstuetzungsbedarf}</td></tr>)}</tbody>
        </table></div>
      </>}
    </Page>
  );
}
