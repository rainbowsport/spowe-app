import { db, q, type Row } from "../../lib/supabase";
import { useApp } from "../../lib/session";
import { tagZeit } from "../../lib/format";
import { Badge, Btn, Fehler, Laden, Leer, Page, toast, useAktion, useLaden } from "../../components/ui";

export default function Meldungen() {
  const { status } = useApp();
  const d = useLaden(async () => {
    const [meldungen, ausgeblendet] = await Promise.all([
      q<Row[]>(db.from("social_meldung").select("*, gemeldet:gemeldet_person_id(id, vorname, nachname)").is("erledigt_am", null).order("erstellt_am")),
      q<Row[]>(db.from("social_profil").select("person_id, spitzname, ausgeblendet_grund, person:person_id(vorname, nachname)").eq("ausgeblendet", true)),
    ]);
    return { meldungen, ausgeblendet };
  });
  const a = useAktion();

  async function ausblenden(person: string, aus: boolean, grund?: string) {
    if (await a.los(async () => {
      const r = await db.from("social_profil").update({ ausgeblendet: aus, ausgeblendet_grund: aus ? grund ?? "durch das OK" : null }).eq("person_id", person);
      if (r.error) throw r.error;
    })) { toast(aus ? "Ausgeblendet" : "Wieder eingeblendet"); d.laden(); }
  }
  async function erledigt(person: string) {
    if (await a.los(async () => {
      const r = await db.from("social_meldung").update({ erledigt_am: new Date().toISOString(), erledigt_von: status!.person.id })
        .eq("gemeldet_person_id", person).is("erledigt_am", null);
      if (r.error) throw r.error;
    })) d.laden();
  }

  const proPerson = new Map<string, Row[]>();
  for (const m of d.daten?.meldungen ?? []) proPerson.set(m.gemeldet_person_id, [...(proPerson.get(m.gemeldet_person_id) ?? []), m]);

  return (
    <Page title="Meldungen «Wer ist dabei»">
      <Fehler text={d.fehler ?? a.fehler} retry={d.laden} />
      {!d.daten && !d.fehler && <Laden />}
      <div className="stack">
        {[...proPerson.entries()].map(([pid, ms]) => (
          <div key={pid} className="card">
            <div className="row-between"><b>{ms[0].gemeldet?.vorname} {ms[0].gemeldet?.nachname}</b><Badge tone="err">{ms.length} Meldung(en)</Badge></div>
            {ms.map((m) => <div key={m.id}><small>{tagZeit(m.erstellt_am)} · {m.grund}</small></div>)}
            <div className="row" style={{ marginTop: 10 }}>
              <Btn small variant="danger" onClick={() => ausblenden(pid, true, ms.map((m) => m.grund).join("; "))}>Ausblenden</Btn>
              <Btn small variant="ghost" onClick={() => erledigt(pid)}>Erledigt</Btn>
            </div>
          </div>
        ))}
        {d.daten && !proPerson.size && <Leer>Keine offenen Meldungen.</Leer>}
      </div>
      {!!d.daten?.ausgeblendet.length && <>
        <div className="section-title">Ausgeblendete Profile</div>
        <div className="stack">{d.daten.ausgeblendet.map((p) => (
          <div key={p.person_id} className="card row-between">
            <div><b>{p.spitzname}</b> <small>({p.person?.vorname} {p.person?.nachname})</small><br /><small>{p.ausgeblendet_grund}</small></div>
            <Btn small variant="ghost" onClick={() => ausblenden(p.person_id, false)}>Einblenden</Btn>
          </div>
        ))}</div>
      </>}
    </Page>
  );
}
