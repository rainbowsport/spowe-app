import { useState } from "react";
import { rpc, type Row } from "../../lib/supabase";
import { chf } from "../../lib/format";
import { Btn, Fehler, Input, Page, toast, useAktion } from "../../components/ui";
import QrScanner, { ticketAusScan } from "../../components/QrScanner";

export default function Bar() {
  const [p, setP] = useState<{ id: string; name: string; saldo: number } | null>(null);
  const [betrag, setBetrag] = useState("");
  const [nr, setNr] = useState("");
  const a = useAktion();

  async function scan(text: string) {
    await a.los(async () => {
      const r = await rpc<Row>("checkin_scan", { p_ticket_nr: ticketAusScan(text) });
      if (!r.ok) throw new Error(r.grund);
      const saldo = await rpc<number>("credit_saldo_von", { p_person: r.person_id });
      setP({ id: r.person_id, name: r.name, saldo: Number(saldo) });
    });
  }
  async function einloesen(b: number) {
    if (!p || !b) return;
    if (await a.los(async () => {
      const rest = await rpc<number>("loese_credit_ein", { p_person: p.id, p_betrag: b });
      toast(`${chf(b)} eingelöst · Rest ${chf(rest)}`);
      setP(null); setBetrag("");
    })) setNr("");
  }

  return (
    <Page title="Bar · Credits" back="/">
      {!p ? (
        <>
          <QrScanner onCode={scan} />
          <form className="row" style={{ marginTop: 10, flexWrap: "nowrap" }} onSubmit={(e) => { e.preventDefault(); scan(nr); }}>
            <Input placeholder="Ticketnummer" value={nr} onChange={(e) => setNr(e.target.value)} />
            <Btn small disabled={!nr}>Prüfen</Btn>
          </form>
        </>
      ) : (
        <div className="card">
          <h2>{p.name}</h2>
          <div style={{ fontFamily: "var(--display)", fontSize: 40, fontWeight: 700, margin: "8px 0 16px" }}>{chf(p.saldo)}</div>
          <div className="row">
            {[5, 10, 15, 20].filter((x) => x <= p.saldo).map((x) => <Btn key={x} variant="soft" onClick={() => einloesen(x)} disabled={a.laeuft}>{chf(x)}</Btn>)}
          </div>
          <form className="row" style={{ marginTop: 12, flexWrap: "nowrap" }} onSubmit={(e) => { e.preventDefault(); einloesen(Number(betrag)); }}>
            <Input type="number" inputMode="decimal" step="0.5" min="0.5" max={p.saldo} placeholder="Anderer Betrag" value={betrag} onChange={(e) => setBetrag(e.target.value)} />
            <Btn small disabled={!betrag || a.laeuft}>Einlösen</Btn>
          </form>
          <Btn variant="ghost" block style={{ marginTop: 12 }} onClick={() => setP(null)}>Abbrechen</Btn>
        </div>
      )}
      <Fehler text={a.fehler} />
    </Page>
  );
}
