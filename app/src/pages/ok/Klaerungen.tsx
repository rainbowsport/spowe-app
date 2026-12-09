import { useState } from "react";
import { db, q, rpc, type Row } from "../../lib/supabase";
import { tagZeit } from "../../lib/format";
import { Badge, Btn, Fehler, Field, Hinweis, Input, Laden, Leer, Page, Sheet, toast, useAktion, useLaden } from "../../components/ui";

export default function Klaerungen() {
  const d = useLaden(async () => {
    const [offen, ohnePerson] = await Promise.all([
      q<Row[]>(db.from("sync_klaerung").select("*, lauf:sync_lauf_id(gestartet_am)").is("erledigt_am", null).order("id")),
      q<Row[]>(db.from("ticket").select("eventfrog_ticket_nr, eventfrog_order_id, formular, kategorie:kategorie_id(name, art)").is("person_id", null).eq("status", "gueltig")),
    ]);
    const nrs = offen.map((k) => k.eventfrog_ticket_nr).filter(Boolean);
    const tickets = nrs.length ? await q<Row[]>(db.from("ticket").select("eventfrog_ticket_nr, eventfrog_order_id, formular, status, person:person_id(vorname, nachname, email), kategorie:kategorie_id(name, art)").in("eventfrog_ticket_nr", nrs)) : [];
    return { offen, ohnePerson, tickets: new Map(tickets.map((t) => [t.eventfrog_ticket_nr, t])) };
  });
  const [akt, setAkt] = useState<Row | null>(null);

  return (
    <Page title="Klärungen Eventfrog" wide>
      <Hinweis>Fälle, die der Sync nicht selbst entscheidet: gleiche E-Mail für mehrere Tickets, Zusatzticket ohne Namen, gleicher Name mit anderer E-Mail.
        Nach der Zuordnung behält der Sync sie bei, solange die E-Mail im Ticket gleich bleibt.</Hinweis>
      <Fehler text={d.fehler} retry={d.laden} />
      {!d.daten && !d.fehler && <Laden />}
      <div className="stack">
        {d.daten?.offen.map((k) => {
          const t = d.daten!.tickets.get(k.eventfrog_ticket_nr);
          return (
            <div key={k.id} className="card">
              <div className="row-between"><b>Ticket {k.eventfrog_ticket_nr ?? "–"}</b>{t && <Badge>{t.kategorie?.name}</Badge>}</div>
              <p style={{ margin: "6px 0" }}>{k.problem}</p>
              {t?.formular?.email && <small>Im Ticket: {t.formular.email} · Bestellung {t.eventfrog_order_id}</small>}
              {t?.person && <div><small>Zugeordnet: {t.person.vorname} {t.person.nachname}</small></div>}
              <div><small>Gemeldet {k.lauf?.gestartet_am ? tagZeit(k.lauf.gestartet_am) : ""}</small></div>
              <div className="row" style={{ marginTop: 10 }}>
                <Btn small onClick={() => setAkt({ ...k, ticket: t })}>Person zuordnen</Btn>
                <Btn small variant="ghost" onClick={async () => {
                  const r = await db.from("sync_klaerung").update({ erledigt_am: new Date().toISOString() }).eq("id", k.id);
                  if (!r.error) { toast("Als erledigt markiert"); d.laden(); }
                }}>Erledigt ohne Änderung</Btn>
              </div>
            </div>
          );
        })}
        {d.daten && !d.daten.offen.length && <Leer>Keine offenen Klärungen. 🎉</Leer>}
      </div>
      {!!d.daten?.ohnePerson.length && <>
        <div className="section-title">Gültige Tickets ohne Person ({d.daten.ohnePerson.length})</div>
        <div className="card"><small>{d.daten.ohnePerson.map((t) => `${t.eventfrog_ticket_nr} (${t.kategorie?.name})`).join(" · ")}</small></div>
      </>}
      {akt && <Zuordnen k={akt} onClose={() => setAkt(null)} onDone={() => { setAkt(null); d.laden(); }} />}
    </Page>
  );
}

function Zuordnen({ k, onClose, onDone }: { k: Row; onClose: () => void; onDone: () => void }) {
  const [suche, setSuche] = useState("");
  const [treffer, setTreffer] = useState<Row[]>([]);
  const [neu, setNeu] = useState({ vorname: "", nachname: "", email: k.ticket?.formular?.email ?? "" });
  const a = useAktion();

  async function suchen() {
    await a.los(async () => {
      const s = suche.trim().replace(/[%,()]/g, "");
      setTreffer(await q<Row[]>(db.from("person").select("id, vorname, nachname, email, anzeigename")
        .or(`vorname.ilike.%${s}%,nachname.ilike.%${s}%,email.ilike.%${s}%,anzeigename.ilike.%${s}%`).limit(20)));
    });
  }
  async function zuordnen(person: string) {
    if (await a.los(() => rpc("klaerung_zuordnen", { p_klaerung: k.id, p_person: person }))) { toast("Zugeordnet"); onDone(); }
  }
  async function anlegen() {
    await a.los(async () => {
      const id = await rpc<string>("person_anlegen", { p_vorname: neu.vorname, p_nachname: neu.nachname, p_email: neu.email });
      await rpc("klaerung_zuordnen", { p_klaerung: k.id, p_person: id });
      toast("Person angelegt und zugeordnet"); onDone();
    });
  }

  return (
    <Sheet offen onClose={onClose} title={`Ticket ${k.eventfrog_ticket_nr}`}>
      <p className="muted">{k.problem}</p>
      <form className="row" style={{ flexWrap: "nowrap" }} onSubmit={(e) => { e.preventDefault(); suchen(); }}>
        <Input placeholder="Bestehende Person suchen" value={suche} onChange={(e) => setSuche(e.target.value)} />
        <Btn small disabled={suche.length < 2}>Suchen</Btn>
      </form>
      <div className="stack" style={{ margin: "10px 0" }}>
        {treffer.map((p) => (
          <div key={p.id} className="card card-flat row-between">
            <div><b>{p.vorname} {p.nachname}</b><br /><small>{p.email}</small></div>
            <Btn small onClick={() => zuordnen(p.id)} disabled={a.laeuft}>Zuordnen</Btn>
          </div>
        ))}
      </div>
      <div className="section-title">Oder neue Person</div>
      <div className="grid2">
        <Field label="Vorname"><Input value={neu.vorname} onChange={(e) => setNeu({ ...neu, vorname: e.target.value })} /></Field>
        <Field label="Nachname"><Input value={neu.nachname} onChange={(e) => setNeu({ ...neu, nachname: e.target.value })} /></Field>
      </div>
      <Field label="E-Mail" hint="Muss eindeutig sein; die Person loggt sich damit ein."><Input type="email" value={neu.email} onChange={(e) => setNeu({ ...neu, email: e.target.value })} /></Field>
      <Fehler text={a.fehler} />
      <Btn onClick={anlegen} disabled={a.laeuft || !neu.vorname || !neu.nachname || !neu.email}>Anlegen und zuordnen</Btn>
    </Sheet>
  );
}
