import { useState } from "react";
import { rpc, type Row } from "../../lib/supabase";
import { ROLLE, optionen } from "../../lib/labels";
import { Btn, Fehler, Laden, Page, Select, useLaden } from "../../components/ui";

export default function Etiketten() {
  const [rolle, setRolle] = useState("");
  const d = useLaden(() => rpc<Row[]>("etiketten", { p_nur_rolle: rolle || null }), [rolle]);
  return (
    <Page title="Namensschilder" wide actions={<Btn small onClick={() => window.print()}>Drucken</Btn>}>
      <div className="row no-print" style={{ marginBottom: 12 }}>
        <Select value={rolle} onChange={(e) => setRolle(e.target.value)} style={{ maxWidth: 240 }}>
          <option value="">Alle mit Ticket</option>
          {optionen(ROLLE).filter((o) => o.value !== "admin").map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
        <small>{d.daten?.length ?? 0} Etiketten · A4, 3 × 8 (70 × 37 mm)</small>
      </div>
      <Fehler text={d.fehler} />
      {d.laedt && !d.daten && <Laden />}
      <div className="etiketten">
        {d.daten?.map((e) => (
          <div key={e.person_id} className="etikett">
            <b>{e.name_auf_schild}</b>
            {e.pronomen && <span>{e.pronomen}</span>}
            {e.funktion && <em>{e.funktion}</em>}
          </div>
        ))}
      </div>
    </Page>
  );
}
