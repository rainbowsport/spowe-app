import { useState } from "react";
import { db, q, type Row } from "../../lib/supabase";
import { tagZeit } from "../../lib/format";
import { Badge, Btn, Fehler, Field, Hinweis, Input, Laden, Page, Toggle, toast, useAktion, useLaden } from "../../components/ui";

export default function Talents() {
  const d = useLaden(async () => {
    const [profile, angebote, tickets] = await Promise.all([
      q<Row[]>(db.from("talent_profil").select("*, person:person_id(id, vorname, nachname, email, rabattcode, auth_user_id)").order("eingeladen_am", { ascending: false })),
      q<Row[]>(db.from("angebot").select("eingereicht_von, status")),
      q<Row[]>(db.from("ticket").select("person_id, status, kategorie:kategorie_id(name)").eq("status", "gueltig")).catch(() => [] as Row[]),
    ]);
    return { profile, angebote, tickets };
  });
  const [f, setF] = useState({ vorname: "", nachname: "", email: "", rabattcode: "", professional: false });
  const a = useAktion();

  async function einladen(e: React.FormEvent) {
    e.preventDefault();
    if (await a.los(async () => {
      const { data, error } = await db.functions.invoke("talent-einladen", { body: f });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const msg = ctx ? (await ctx.json().catch(() => null))?.error : null;
        throw new Error(msg ?? error.message);
      }
      toast(data?.versand === "login" ? "Hat schon ein Login – Login-Link verschickt" : "Einladung verschickt");
    })) { setF({ vorname: "", nachname: "", email: "", rabattcode: "", professional: false }); d.laden(); }
  }

  return (
    <Page title="Talents" wide>
      <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", alignItems: "start" }}>
        <form className="card" onSubmit={einladen}>
          <h2>Talent einladen</h2>
          <p className="muted" style={{ fontSize: 14, marginTop: 6 }}>Das Talent bekommt eine Mail mit Login-Link und erfasst seine Angebote selbst.
            Kauft es später ein Ticket mit dem persönlichen Rabattcode oder derselben E-Mail, verknüpft der Sync beides automatisch.</p>
          <div className="grid2">
            <Field label="Vorname"><Input required value={f.vorname} onChange={(e) => setF({ ...f, vorname: e.target.value })} /></Field>
            <Field label="Nachname"><Input required value={f.nachname} onChange={(e) => setF({ ...f, nachname: e.target.value })} /></Field>
          </div>
          <Field label="E-Mail"><Input type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
          <Field label="Persönlicher Eventfrog-Rabattcode" hint="Optional. Damit wird das Ticket sicher zugeordnet, auch mit anderer E-Mail.">
            <Input value={f.rabattcode} onChange={(e) => setF({ ...f, rabattcode: e.target.value })} />
          </Field>
          <Toggle checked={f.professional} onChange={(v) => setF({ ...f, professional: v })} label="Professional Talent" hint="Bezahltes Engagement" />
          <Fehler text={a.fehler} />
          <Btn disabled={a.laeuft}>{a.laeuft ? "…" : "Einladen"}</Btn>
        </form>

        <div>
          <div className="section-title" style={{ marginTop: 0 }}>Eingeladen ({d.daten?.profile.length ?? 0})</div>
          <Fehler text={d.fehler} retry={d.laden} />
          {!d.daten && !d.fehler && <Laden />}
          <div className="stack">
            {d.daten?.profile.map((t) => {
              const ang = d.daten!.angebote.filter((x) => x.eingereicht_von === t.person_id);
              const ticket = d.daten!.tickets.find((x) => x.person_id === t.person_id);
              return (
                <div key={t.person_id} className="card">
                  <div className="row-between"><b>{t.person?.vorname} {t.person?.nachname}</b>
                    {ticket ? <Badge tone="ok">{ticket.kategorie?.name}</Badge> : <Badge tone="warn">noch kein Ticket</Badge>}</div>
                  <small>{t.person?.email}{t.person?.rabattcode ? ` · Code ${t.person.rabattcode}` : ""}</small>
                  <div className="row" style={{ marginTop: 6 }}>
                    <Badge tone={t.person?.auth_user_id ? "ok" : "neutral"}>{t.person?.auth_user_id ? "Login aktiv" : "noch nicht eingeloggt"}</Badge>
                    <Badge>{ang.length} Angebote</Badge>
                    {ang.some((x) => x.status === "vorgeschlagen") && <Badge tone="accent">neu eingereicht</Badge>}
                  </div>
                  {t.eingeladen_am && <small>Eingeladen {tagZeit(t.eingeladen_am)}</small>}
                </div>
              );
            })}
          </div>
          <Hinweis>Programme sieht Tickets nur mit der Rolle Hospitality oder OK; sonst steht hier «noch kein Ticket».</Hinweis>
        </div>
      </div>
    </Page>
  );
}
