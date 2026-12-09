import { useState } from "react";
import { db, q, rpc, type Row } from "../../lib/supabase";
import { datum } from "../../lib/format";
import { ROLLE, lbl } from "../../lib/labels";
import { Badge, Btn, Fehler, Field, Hinweis, Input, Page, Segment, Textarea, toast, useAktion, useLaden } from "../../components/ui";
import QrScanner, { ticketAusScan } from "../../components/QrScanner";

const FEHLT: Record<string, string> = {
  ticket: "Kein gültiges Ticket", pre_checkin: "Pre-Check-in fehlt", einwilligungen: "Einwilligungen fehlen", zimmer: "Zimmer nicht bestätigt",
};

export default function CheckinDesk() {
  const [modus, setModus] = useState<"scan" | "suche">("scan");
  const [nr, setNr] = useState("");
  const [suche, setSuche] = useState("");
  const [treffer, setTreffer] = useState<Row[]>([]);
  const [r, setR] = useState<Row | null>(null);
  const [notiz, setNotiz] = useState("");
  const a = useAktion();
  const items = useLaden(() => q<Row[]>(db.from("checkin_item").select("*").order("name")));
  const zaehler = useLaden(() => rpc<Row>("ok_uebersicht").catch(() => null));

  async function scan(ticket: string) {
    const t = ticketAusScan(ticket);
    setNr(t); setNotiz("");
    await a.los(async () => setR(await rpc<Row>("checkin_scan", { p_ticket_nr: t })));
  }
  async function suchen() {
    await a.los(async () => setTreffer(await rpc<Row[]>("desk_suche", { p_q: suche })));
  }
  async function ausgeben(code: string) {
    if (await a.los(async () => {
      const x = await db.from("checkin_item_ausgabe").insert({ person_id: r!.person_id, item_code: code });
      if (x.error) throw x.error;
    })) setR({ ...r!, ausgegeben: [...(r!.ausgegeben ?? []), code] });
  }
  async function bestaetigen(help: boolean) {
    const lane = help ? "help" : r!.rollen?.some((x: string) => x !== "gast") ? "talent_crew" : "fast";
    if (await a.los(() => rpc("checkin_bestaetigen", { p_person: r!.person_id, p_lane: lane, p_offene_punkte: help ? notiz || "Help Desk" : null }))) {
      toast(help ? "An den Help Desk" : `${r!.name} eingecheckt`);
      setR(null); setNr(""); zaehler.laden();
    }
  }

  const fehlt: string[] = r?.fehlt ?? [];
  const offen = (r?.items ?? []).filter((c: string) => !(r?.ausgegeben ?? []).includes(c));
  const name = (c: string) => items.daten?.find((i) => i.code === c)?.name ?? c;

  return (
    <Page title="Check-in" back="/" wide>
      {zaehler.daten && <p className="muted" style={{ marginTop: -8 }}>{zaehler.daten.eingecheckt} / {zaehler.daten.personen} eingecheckt · {zaehler.daten.help_desk} am Help Desk</p>}
      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))" }}>
        <div>
          <Segment value={modus} onChange={setModus} options={[{ value: "scan", label: "QR scannen" }, { value: "suche", label: "Name suchen" }]} />
          {modus === "scan" ? (
            <>
              <QrScanner onCode={scan} aktiv={!r} />
              <form className="row" style={{ marginTop: 10, flexWrap: "nowrap" }} onSubmit={(e) => { e.preventDefault(); scan(nr); }}>
                <Input placeholder="Ticketnummer" value={nr} onChange={(e) => setNr(e.target.value)} />
                <Btn small disabled={!nr}>Prüfen</Btn>
              </form>
            </>
          ) : (
            <>
              <form className="row" style={{ flexWrap: "nowrap" }} onSubmit={(e) => { e.preventDefault(); suchen(); }}>
                <Input placeholder="Name oder E-Mail" value={suche} autoFocus onChange={(e) => setSuche(e.target.value)} />
                <Btn small disabled={suche.length < 2}>Suchen</Btn>
              </form>
              <div className="stack" style={{ marginTop: 10 }}>
                {treffer.map((x) => (
                  <div key={x.ticket_nr} className="card card-link" onClick={() => scan(x.ticket_nr)}>
                    <b>{x.name}</b><br /><small>{x.kategorie} · {x.ticket_nr}</small>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div>
          <Fehler text={a.fehler} />
          {r && !r.ok && <div className="card scan-result bad"><h2>✗ {r.grund}</h2><p>Ticket {nr}</p><Btn variant="ghost" onClick={() => setR(null)}>Nächste Person</Btn></div>}
          {r?.ok && (
            <div className={`card scan-result${fehlt.length ? " help" : ""}`}>
              <div className="row-between"><h2>{r.name}</h2>{r.checkin_status !== "offen" && <Badge tone="warn">schon: {r.checkin_status}</Badge>}</div>
              <div className="row" style={{ margin: "6px 0 12px" }}>
                <Badge tone="accent">{r.kategorie}</Badge>
                {(r.rollen ?? []).filter((x: string) => x !== "gast").map((x: string) => <Badge key={x}>{lbl(ROLLE, x)}</Badge>)}
              </div>
              <dl className="kv">
                <dt>Zimmer</dt><dd><b style={{ fontSize: 22, fontFamily: "var(--display)" }}>{r.zimmer ?? "–"}</b></dd>
                <dt>Nächte</dt><dd>{(r.naechte ?? []).map((n: string) => datum(n)).join(", ") || "keine (Tagesgast)"}</dd>
              </dl>
              {fehlt.length > 0 ? <Hinweis tone="warn">{fehlt.map((f) => FEHLT[f] ?? f).join(" · ")}</Hinweis> : <Hinweis tone="ok">Fast Lane: alles bereit</Hinweis>}

              {(r.items ?? []).length > 0 && <>
                <div className="section-title">Ausgeben</div>
                <div className="row">
                  {(r.items as string[]).map((c) => (r.ausgegeben ?? []).includes(c)
                    ? <Badge key={c} tone="ok">✓ {name(c)}</Badge>
                    : <Btn key={c} small variant="soft" onClick={() => ausgeben(c)} disabled={a.laeuft}>{name(c)}</Btn>)}
                </div>
              </>}

              <div className="stack" style={{ marginTop: 16 }}>
                {offen.length > 0 && <small>Noch nicht ausgegeben: {offen.map(name).join(", ")}</small>}
                <Btn block onClick={() => bestaetigen(false)} disabled={a.laeuft}>Einchecken</Btn>
                <Field label="Offene Punkte für den Help Desk"><Textarea value={notiz} onChange={(e) => setNotiz(e.target.value)} placeholder="z. B. Zimmerwechsel, Zahlung offen" /></Field>
                <Btn block variant="ghost" onClick={() => bestaetigen(true)} disabled={a.laeuft}>An den Help Desk</Btn>
                <button className="link" onClick={() => setR(null)}>Abbrechen</button>
              </div>
            </div>
          )}
          {!r && <div className="card muted">Ticket scannen oder Person suchen.</div>}
        </div>
      </div>
    </Page>
  );
}
