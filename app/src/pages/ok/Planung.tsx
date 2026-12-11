import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { db, q, rpc, type Row } from "../../lib/supabase";
import { isoZuLokal, lokalZuIso, tag, tagZeit, von_bis, zeit } from "../../lib/format";
import { ANGEBOT_STATUS, TERMIN_STATUS, WELT, lbl, optionen } from "../../lib/labels";
import { Badge, Btn, Fehler, Field, Hinweis, Input, Laden, Leer, Page, Segment, Select, Sheet, toast, useAktion, useLaden } from "../../components/ui";
import { planeVorschlag, type Vorschlag } from "./planer";
import { eventTage, useEvent } from "../../lib/event";

const START_H = 8, ENDE_H = 23, ZEILE = 18;   // 15-Minuten-Zeilen à 18 px
const FARBE: Record<string, string> = {
  move: "#E8403A", explore: "#2E9A57", learn: "#3C7DE0", play: "#E0861B", connect: "#C9A800",
  recharge: "#1E9E9C", taste: "#9C5518", celebrate: "#7B4FD6",
};

async function lade() {
  const [angebote, termine, ressourcen, oeffnungen, verfuegbarkeit, mahlzeiten, talents, konflikte] = await Promise.all([
    q<Row[]>(db.from("angebot").select("*, talent:eingereicht_von(id, vorname, nachname, anzeigename)").order("titel_de")),
    q<Row[]>(db.from("termin").select("*, angebot:angebot_id(id, titel_de, erlebniswelt, max_tn, aufbau_min, dauer_min), termin_talent(person_id, rolle)").order("start")),
    q<Row[]>(db.from("ressource").select("*").order("name")),
    q<Row[]>(db.from("ressource_oeffnung").select("*")),
    q<Row[]>(db.from("talent_verfuegbarkeit").select("*")),
    q<Row[]>(db.from("mahlzeit").select("*")),
    q<Row[]>(db.from("talent_profil").select("person:person_id(id, vorname, nachname, anzeigename)")),
    rpc<Row[]>("konflikte"),
  ]);
  return { angebote, termine, ressourcen, oeffnungen, verfuegbarkeit, mahlzeiten, talents: talents.map((t) => t.person).filter(Boolean), konflikte };
}
type Daten = Awaited<ReturnType<typeof lade>>;
const pname = (p?: Row | null) => (p ? `${p.anzeigename || p.vorname} ${p.nachname}` : "–");

export default function Planung() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") ?? "plan";
  const d = useLaden(lade);
  const a = useAktion();

  async function veroeffentlichen(von: string, nach: string) {
    const betroffen = (d.daten?.termine ?? []).filter((t) => t.typ === "programm" && t.status === von);
    if (!betroffen.length) { toast("Keine Termine in diesem Status"); return; }
    if (!confirm(`${betroffen.length} Termine von «${lbl(TERMIN_STATUS, von)}» auf «${lbl(TERMIN_STATUS, nach)}» setzen?`)) return;
    if (await a.los(async () => {
      const ids = betroffen.map((t) => t.id);
      const angebotIds = [...new Set(betroffen.map((t) => t.angebot_id))];
      const r1 = await db.from("angebot").update({ status: "bestaetigt" }).in("id", angebotIds).neq("status", "bestaetigt");
      if (r1.error) throw r1.error;
      const r2 = await db.from("termin").update({ status: nach }).in("id", ids);
      if (r2.error) throw r2.error;
    })) { toast("Erledigt"); d.laden(); }
  }

  return (
    <Page title="Programm planen" wide actions={<>
      <Btn small variant="soft" onClick={() => veroeffentlichen("eingeplant", "veroeffentlicht")} disabled={a.laeuft}>Veröffentlichen</Btn>
      <Btn small onClick={() => veroeffentlichen("veroeffentlicht", "buchbar")} disabled={a.laeuft}>Buchung freigeben</Btn>
    </>}>
      <Segment value={tab} onChange={(v) => setSp({ tab: v })} options={[
        { value: "plan", label: "Stundenplan" }, { value: "vorschlag", label: "Automatisch planen" },
        { value: "angebote", label: `Angebote${d.daten ? ` (${d.daten.angebote.length})` : ""}` },
        { value: "konflikte", label: `Konflikte${d.daten?.konflikte.length ? ` (${d.daten.konflikte.length})` : ""}` }]} />
      <Fehler text={d.fehler ?? a.fehler} retry={d.laden} />
      {!d.daten && !d.fehler && <Laden />}
      {d.daten && tab === "plan" && <Stundenplan d={d.daten} neu={d.laden} />}
      {d.daten && tab === "vorschlag" && <AutoPlan d={d.daten} neu={d.laden} />}
      {d.daten && tab === "angebote" && <Angebote d={d.daten} neu={d.laden} />}
      {d.daten && tab === "konflikte" && <Konflikte d={d.daten} />}
    </Page>
  );
}

function Angebote({ d, neu }: { d: Daten; neu: () => void }) {
  const [filter, setFilter] = useState("alle");
  const a = useAktion();
  const geplant = (id: string) => d.termine.filter((t) => t.angebot_id === id && !["abgesagt", "ersetzt"].includes(t.status)).length;
  const liste = d.angebote.filter((x) => filter === "alle" || x.status === filter);
  async function status(id: string, s: string) {
    if (await a.los(async () => { const r = await db.from("angebot").update({ status: s }).eq("id", id); if (r.error) throw r.error; })) neu();
  }
  return (
    <>
      <div className="row-between" style={{ marginBottom: 10 }}>
        <Select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 220 }}>
          <option value="alle">Alle Status</option>
          {optionen(ANGEBOT_STATUS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>
        <Link to="/talent/angebot/neu" className="btn btn-primary btn-sm">+ Angebot</Link>
      </div>
      <Fehler text={a.fehler} />
      <div className="scroll-x"><table className="tab">
        <thead><tr><th>Angebot</th><th>Talent</th><th>Welt</th><th>Dauer</th><th>Geplant</th><th>Raum / Material</th><th>Status</th></tr></thead>
        <tbody>{liste.map((x) => (
          <tr key={x.id}>
            <td><Link to={`/talent/angebot/${x.id}`}><b>{x.titel_de}</b></Link>{x.sicherheitskritisch && <> <Badge tone="warn">Sicherheit</Badge></>}</td>
            <td>{pname(x.talent)}</td>
            <td><span className="welt" style={{ background: FARBE[x.erlebniswelt] }} />{lbl(WELT, x.erlebniswelt)}</td>
            <td>{x.dauer_min}′{x.aufbau_min ? ` +${x.aufbau_min}′` : ""}</td>
            <td>{geplant(x.id)} / {x.wiederholungen_gewuenscht}</td>
            <td><small>{[x.raumwunsch, x.material_bedarf].filter(Boolean).join(" · ")}</small></td>
            <td><Select value={x.status} onChange={(e) => status(x.id, e.target.value)} style={{ padding: "6px 8px", fontSize: 14 }}>
              {optionen(ANGEBOT_STATUS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></td>
          </tr>
        ))}</tbody>
      </table></div>
      {!liste.length && <Leer>Keine Angebote.</Leer>}
    </>
  );
}

function Konflikte({ d }: { d: Daten }) {
  const titel = (id: string) => { const t = d.termine.find((x) => x.id === id); return t ? `${t.angebot?.titel_de ?? t.bezeichnung} (${tagZeit(t.start)})` : id; };
  if (!d.konflikte.length) return <Hinweis tone="ok">Keine Konflikte.</Hinweis>;
  return <div className="stack">{d.konflikte.map((k, i) => (
    <div key={i} className="card"><Badge tone="err">{k.regel}</Badge><div style={{ marginTop: 6 }}><b>{titel(k.termin_id)}</b>{k.konflikt_mit && <> ↔ {titel(k.konflikt_mit)}</>}</div><small>{k.beschreibung}</small></div>
  ))}</div>;
}

function Stundenplan({ d, neu }: { d: Daten; neu: () => void }) {
  const TAGE = eventTage(useEvent());
  const [tagWahl, setTagWahl] = useState(TAGE[1] ?? TAGE[0]);
  const [edit, setEdit] = useState<Row | null>(null);
  const [ziel, setZiel] = useState<string | null>(null);
  const a = useAktion();
  const konfliktIds = new Set(d.konflikte.flatMap((k) => [k.termin_id, k.konflikt_mit]));
  const tagStart = Date.parse(lokalZuIso(`${tagWahl}T${String(START_H).padStart(2, "0")}:00`)!);
  const zeilen = (ENDE_H - START_H) * 4;

  const offen = useMemo(() => d.angebote
    .filter((x) => ["bestaetigt", "abgestimmt", "in_pruefung"].includes(x.status))
    
    .map((x): Row => ({ ...x, rest: (x.wiederholungen_gewuenscht ?? 1) - d.termine.filter((t) => t.angebot_id === x.id && !["abgesagt", "ersetzt"].includes(t.status)).length }))
    .filter((x) => x.rest > 0), [d]);

  const termineTag = d.termine.filter((t) => isoZuLokal(t.start).startsWith(tagWahl) && t.status !== "ersetzt");
  const yZuIso = (y: number) => new Date(tagStart + Math.max(0, Math.floor(y / ZEILE)) * 15 * 60e3).toISOString();

  async function anlegen(angebotId: string, ressourceId: string, start: string) {
    const ang = d.angebote.find((x) => x.id === angebotId)!;
    const ende = new Date(Date.parse(start) + (ang.dauer_min ?? 50) * 60e3).toISOString();
    if (await a.los(async () => {
      const r = await db.from("termin").insert({ typ: "programm", angebot_id: angebotId, ressource_id: ressourceId, start, ende, status: "eingeplant" }).select("id").single();
      if (r.error) throw r.error;
      if (ang.eingereicht_von) {
        const r2 = await db.from("termin_talent").insert({ termin_id: r.data.id, person_id: ang.eingereicht_von, rolle: "lead" });
        if (r2.error) throw r2.error;
      }
    })) neu();
  }
  async function verschieben(terminId: string, ressourceId: string, start: string) {
    const t = d.termine.find((x) => x.id === terminId)!;
    const ende = new Date(Date.parse(start) + (Date.parse(t.ende) - Date.parse(t.start))).toISOString();
    if (await a.los(async () => { const r = await db.from("termin").update({ ressource_id: ressourceId, start, ende }).eq("id", terminId); if (r.error) throw r.error; })) neu();
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 240px", gap: 16 }}>
      <div>
        <div className="row-between">
          <Segment value={tagWahl} onChange={setTagWahl} options={TAGE.map((x) => ({ value: x, label: tag(x + "T12:00:00Z") }))} />
          <Btn small variant="ghost" onClick={() => setEdit({ typ: "sperre", start: yZuIso(4 * 4 * ZEILE), ende: null, neu: true })}>+ Sperre</Btn>
        </div>
        <Fehler text={a.fehler} />
        <div className="scroll-x">
          <div style={{ display: "grid", gridTemplateColumns: `48px repeat(${d.ressourcen.length}, minmax(110px, 1fr))`, gap: 1, background: "var(--line)", borderRadius: 10, overflow: "hidden", minWidth: 48 + d.ressourcen.length * 110 }}>
            <div className="plan-col-head" />
            {d.ressourcen.map((r) => <div key={r.id} className="plan-col-head">{r.name}<br /><small>{r.typ}{r.kapazitaet_personen ? ` · ${r.kapazitaet_personen}` : ""}</small></div>)}
            <div style={{ background: "#FAF9FD", position: "relative", height: zeilen * ZEILE }}>
              {Array.from({ length: ENDE_H - START_H }, (_, i) => <div key={i} className="plan-time" style={{ position: "absolute", top: i * 4 * ZEILE, right: 0, left: 0 }}>{START_H + i}:00</div>)}
            </div>
            {d.ressourcen.map((r) => (
              <div key={r.id} className={`plan-cell${ziel === r.id ? " drop" : ""}`} style={{ height: zeilen * ZEILE, backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${4 * ZEILE - 1}px, #EEEBF5 ${4 * ZEILE - 1}px ${4 * ZEILE}px)` }}
                onDragOver={(e) => { e.preventDefault(); setZiel(r.id); }} onDragLeave={() => setZiel(null)}
                onDrop={(e) => {
                  e.preventDefault(); setZiel(null);
                  const y = e.clientY - (e.currentTarget as HTMLElement).getBoundingClientRect().top;
                  const [art, id] = e.dataTransfer.getData("text/plain").split(":");
                  if (art === "angebot") anlegen(id, r.id, yZuIso(y)); else if (art === "termin") verschieben(id, r.id, yZuIso(y));
                }}
                onClick={(e) => {
                  if (e.target !== e.currentTarget) return;
                  const y = e.clientY - (e.currentTarget as HTMLElement).getBoundingClientRect().top;
                  setEdit({ typ: "programm", ressource_id: r.id, start: yZuIso(y), neu: true });
                }}>
                {termineTag.filter((t) => t.ressource_id === r.id).map((t) => {
                  const top = ((Date.parse(t.start) - tagStart) / 60e3 / 15) * ZEILE;
                  const h = ((Date.parse(t.ende) - Date.parse(t.start)) / 60e3 / 15) * ZEILE;
                  return (
                    <div key={t.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", `termin:${t.id}`)}
                      className={`plan-block${t.typ === "sperre" ? " sperre" : ""}${konfliktIds.has(t.id) ? " konflikt" : ""}`}
                      style={{ top, height: Math.max(h - 2, 16), background: t.typ === "sperre" ? undefined : FARBE[t.angebot?.erlebniswelt] ?? "#4B2FD6", opacity: t.status === "abgesagt" ? .4 : 1 }}
                      onClick={() => setEdit({ ...t, talents: (t.termin_talent ?? []).map((x: Row) => x.person_id) })}>
                      <b>{t.angebot?.titel_de ?? t.bezeichnung}</b><small>{von_bis(t.start, t.ende)} · {lbl(TERMIN_STATUS, t.status)}</small>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        {termineTag.filter((t) => !t.ressource_id).length > 0 && (
          <div style={{ marginTop: 10 }}><small>Ohne Raum (Sperren für alle): </small>
            {termineTag.filter((t) => !t.ressource_id).map((t) => <Btn key={t.id} small variant="ghost" onClick={() => setEdit(t)}>{t.bezeichnung ?? t.angebot?.titel_de} {von_bis(t.start, t.ende)}</Btn>)}
          </div>
        )}
        {!d.ressourcen.length && <Hinweis tone="warn">Noch keine Räume erfasst: OK → Einstellungen → Räume.</Hinweis>}
      </div>

      <div>
        <div className="section-title" style={{ marginTop: 6 }}>Noch einzuplanen</div>
        <small>In den Plan ziehen oder auf eine freie Stelle klicken.</small>
        <div className="pool" style={{ marginTop: 8 }}>
          {offen.map((x) => (
            <div key={x.id} className="card" draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", `angebot:${x.id}`)} style={{ borderLeft: `5px solid ${FARBE[x.erlebniswelt]}` }}>
              <b style={{ fontSize: 14 }}>{x.titel_de}</b><br />
              <small>{x.dauer_min}′ · noch {x.rest}× · {pname(x.talent)}</small>
              {x.status !== "bestaetigt" && <div><Badge>{lbl(ANGEBOT_STATUS, x.status)}</Badge></div>}
            </div>
          ))}
          {!offen.length && <Leer>Alles eingeplant.</Leer>}
        </div>
      </div>

      {edit && <TerminEditor t={edit} d={d} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); neu(); }} />}
    </div>
  );
}

function TerminEditor({ t, d, onClose, onSaved }: { t: Row; d: Daten; onClose: () => void; onSaved: () => void }) {
  const ang0 = d.angebote.find((x) => x.id === t.angebot_id);
  const [f, setF] = useState<Row>({
    typ: t.typ ?? "programm", angebot_id: t.angebot_id ?? "", bezeichnung: t.bezeichnung ?? "",
    start: isoZuLokal(t.start), dauer: t.ende ? Math.round((Date.parse(t.ende) - Date.parse(t.start)) / 60e3) : ang0?.dauer_min ?? 50,
    ressource_id: t.ressource_id ?? "", kapazitaet: t.kapazitaet ?? "", status: t.status ?? "eingeplant",
    buchbar_ab: isoZuLokal(t.buchbar_ab), talents: t.talents ?? [],
  });
  const a = useAktion();
  const set = (k: string, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const ang = d.angebote.find((x) => x.id === f.angebot_id);

  async function speichern() {
    const start = lokalZuIso(f.start);
    if (!start) { a.setFehler("Beginn fehlt"); return; }
    const daten = {
      typ: f.typ, angebot_id: f.typ === "programm" ? f.angebot_id || null : null, bezeichnung: f.typ === "sperre" ? f.bezeichnung || "Sperre" : null,
      start, ende: new Date(Date.parse(start) + Number(f.dauer) * 60e3).toISOString(), ressource_id: f.ressource_id || null,
      kapazitaet: f.kapazitaet === "" ? null : Number(f.kapazitaet), status: f.status, buchbar_ab: lokalZuIso(f.buchbar_ab),
    };
    if (await a.los(async () => {
      let id = t.id as string | undefined;
      if (t.neu) { const r = await db.from("termin").insert(daten).select("id").single(); if (r.error) throw r.error; id = r.data.id; }
      else { const r = await db.from("termin").update(daten).eq("id", id!); if (r.error) throw r.error; }
      if (f.typ === "programm") {
        const r1 = await db.from("termin_talent").delete().eq("termin_id", id!);
        if (r1.error) throw r1.error;
        const tal: string[] = f.talents.length ? f.talents : ang?.eingereicht_von ? [ang.eingereicht_von] : [];
        if (tal.length) {
          const r2 = await db.from("termin_talent").insert(tal.map((p, i) => ({ termin_id: id, person_id: p, rolle: i === 0 ? "lead" : "co" })));
          if (r2.error) throw r2.error;
        }
      }
    })) { toast("Gespeichert"); onSaved(); }
  }
  async function loeschen() {
    if (!confirm("Termin löschen? Bei veröffentlichten Terminen besser «Abgesagt» wählen, damit Gebuchte informiert werden.")) return;
    if (await a.los(async () => { const r = await db.from("termin").delete().eq("id", t.id); if (r.error) throw r.error; })) onSaved();
  }

  return (
    <Sheet offen onClose={onClose} title={t.neu ? (f.typ === "sperre" ? "Neue Sperre" : "Neuer Termin") : "Termin"}>
      {f.typ === "programm" ? (
        <Field label="Angebot">
          <Select value={f.angebot_id} onChange={(e) => { set("angebot_id", e.target.value); const x = d.angebote.find((y) => y.id === e.target.value); if (x) set("dauer", x.dauer_min); }}>
            <option value="">–</option>
            {d.angebote.filter((x) => x.status !== "abgesagt").map((x) => <option key={x.id} value={x.id}>{x.titel_de} ({pname(x.talent)})</option>)}
          </Select>
        </Field>
      ) : <Field label="Bezeichnung"><Input value={f.bezeichnung} placeholder="z. B. Partyaufbau" onChange={(e) => set("bezeichnung", e.target.value)} /></Field>}
      <div className="grid2">
        <Field label="Beginn"><Input type="datetime-local" step={900} value={f.start} onChange={(e) => set("start", e.target.value)} /></Field>
        <Field label="Dauer (Min.)"><Input type="number" step={5} value={f.dauer} onChange={(e) => set("dauer", e.target.value)} /></Field>
        <Field label="Raum" hint={f.typ === "sperre" ? "Leer = Sperre für das ganze Programm" : undefined}>
          <Select value={f.ressource_id} onChange={(e) => set("ressource_id", e.target.value)}>
            <option value="">–</option>{d.ressourcen.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
          </Select>
        </Field>
        {f.typ === "programm" && <Field label="Plätze" hint={ang?.max_tn ? `Standard aus Angebot: ${ang.max_tn}` : undefined}><Input type="number" value={f.kapazitaet} onChange={(e) => set("kapazitaet", e.target.value)} /></Field>}
      </div>
      {f.typ === "programm" && <>
        <Field label="Status" hint="«Abgesagt» informiert alle Gebuchten per SMS (am Weekend).">
          <Select value={f.status} onChange={(e) => set("status", e.target.value)}>{optionen(TERMIN_STATUS).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
        </Field>
        <Field label="Buchbar ab (optional)"><Input type="datetime-local" value={f.buchbar_ab} onChange={(e) => set("buchbar_ab", e.target.value)} /></Field>
        <Field label="Talents" hint="Erstes Talent = Lead">
          <Select multiple value={f.talents} onChange={(e) => set("talents", [...e.target.selectedOptions].map((o) => o.value))} style={{ minHeight: 120 }}>
            {d.talents.map((p) => <option key={p.id} value={p.id}>{pname(p)}</option>)}
          </Select>
        </Field>
      </>}
      {!t.neu && <p className="muted" style={{ fontSize: 13 }}>{tagZeit(t.start)} – {zeit(t.ende)}</p>}
      <Fehler text={a.fehler} />
      <div className="row"><Btn onClick={speichern} disabled={a.laeuft}>Speichern</Btn>{!t.neu && <Btn variant="danger" onClick={loeschen} disabled={a.laeuft}>Löschen</Btn>}</div>
    </Sheet>
  );
}

function AutoPlan({ d, neu }: { d: Daten; neu: () => void }) {
  const ev = useEvent();
  const [vorschlaege, setVorschlaege] = useState<Vorschlag[] | null>(null);
  const [wahl, setWahl] = useState<Set<number>>(new Set());
  const a = useAktion();

  function rechnen() {
    const v = planeVorschlag({ ...d, ev });
    setVorschlaege(v); setWahl(new Set(v.map((_, i) => i)));
  }
  async function uebernehmen() {
    const liste = (vorschlaege ?? []).filter((_, i) => wahl.has(i));
    if (await a.los(async () => {
      for (const v of liste) {
        const r = await db.from("termin").insert({ typ: "programm", angebot_id: v.angebot.id, ressource_id: v.ressource.id, start: v.start, ende: v.ende, status: "eingeplant" }).select("id").single();
        if (r.error) throw new Error(`${v.angebot.titel_de}: ${r.error.message}`);
        if (v.angebot.eingereicht_von) {
          const r2 = await db.from("termin_talent").insert({ termin_id: r.data.id, person_id: v.angebot.eingereicht_von, rolle: "lead" });
          if (r2.error) throw r2.error;
        }
      }
    })) { toast(`${liste.length} Termine eingeplant`); setVorschlaege(null); neu(); }
  }

  const offen = d.angebote.filter((x) => ["bestaetigt", "abgestimmt"].includes(x.status)).length;
  return (
    <div>
      <Hinweis>Die Planung verteilt alle <b>bestätigten und abgestimmten</b> Angebote ({offen}) mit offenen Wiederholungen auf freie Räume.
        Sie beachtet Öffnungszeiten, Essenszeiten und Sperren, 10 Minuten Wechselzeit, Aufbauzeit, die Verfügbarkeit der Talents und den Raumwunsch.
        Wiederholungen landen möglichst an verschiedenen Tagen. Nichts wird gespeichert, bevor du «Übernehmen» drückst; danach kannst du alles im Stundenplan verschieben.</Hinweis>
      <Btn onClick={rechnen}>Vorschlag berechnen</Btn>
      {vorschlaege && (
        <div style={{ marginTop: 16 }}>
          {!vorschlaege.length ? <Leer>Nichts mehr einzuplanen – oder kein freier Platz gefunden.</Leer> : <>
            <div className="scroll-x"><table className="tab">
              <thead><tr><th><input type="checkbox" checked={wahl.size === vorschlaege.length} onChange={(e) => setWahl(e.target.checked ? new Set(vorschlaege.map((_, i) => i)) : new Set())} /></th><th>Wann</th><th>Angebot</th><th>Raum</th><th>Talent</th></tr></thead>
              <tbody>{vorschlaege.map((v, i) => (
                <tr key={i}>
                  <td><input type="checkbox" checked={wahl.has(i)} onChange={(e) => { const n = new Set(wahl); if (e.target.checked) n.add(i); else n.delete(i); setWahl(n); }} /></td>
                  <td>{tag(v.start)} {von_bis(v.start, v.ende)}</td>
                  <td><span className="welt" style={{ background: FARBE[v.angebot.erlebniswelt] }} />{v.angebot.titel_de}</td>
                  <td>{v.ressource.name}<br /><small>{v.grund}</small></td>
                  <td>{pname(v.angebot.talent)}</td>
                </tr>
              ))}</tbody>
            </table></div>
            <Fehler text={a.fehler} />
            <div className="row" style={{ marginTop: 12 }}><Btn onClick={uebernehmen} disabled={a.laeuft || !wahl.size}>{wahl.size} Termine übernehmen</Btn><Btn variant="ghost" onClick={() => setVorschlaege(null)}>Verwerfen</Btn></div>
          </>}
          {(() => {
            const zuwenig = d.angebote.filter((x) => ["bestaetigt", "abgestimmt"].includes(x.status)).map((x) => ({
              x, fehlt: (x.wiederholungen_gewuenscht ?? 1) - d.termine.filter((t) => t.angebot_id === x.id && !["abgesagt", "ersetzt"].includes(t.status)).length - vorschlaege.filter((v) => v.angebot.id === x.id).length,
            })).filter((y) => y.fehlt > 0);
            return zuwenig.length ? <Hinweis tone="warn">Kein Platz gefunden für: {zuwenig.map((y) => `${y.x.titel_de} (${y.fehlt}×)`).join(", ")}. Mehr Räume/Öffnungszeiten erfassen oder von Hand planen.</Hinweis> : null;
          })()}
        </div>
      )}
    </div>
  );
}
