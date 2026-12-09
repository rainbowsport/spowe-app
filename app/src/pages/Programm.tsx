import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { db, q, rpc, type Row } from "../lib/supabase";
import { useApp } from "../lib/session";
import { tag, tagSchluessel, tagZeit, von_bis } from "../lib/format";
import { BUCHUNG, FORMAT, KURSSPRACHE, NIVEAU, WELT, lbl, optionen } from "../lib/labels";
import { Absaetze, Badge, Btn, Chips, Fehler, Hinweis, Laden, Leer, Page, Segment, Sheet, toast, useAktion, useLaden } from "../components/ui";

export interface TerminInfo extends Row {
  id: string; start: string; ende: string; status: string; kapazitaet: number | null;
  angebot: Row; ressource: Row | null; belegt: number; warteliste: number; kap: number | null;
  leitung: string[]; meine?: Row | null;
}

export async function ladeProgramm(): Promise<{ termine: TerminInfo[]; phase: Row | null }> {
  const [termine, belegung, leitung, meine, phasen] = await Promise.all([
    q<Row[]>(db.from("termin")
      .select("id, start, ende, status, kapazitaet, buchbar_ab, angebot:angebot_id(*), ressource:ressource_id(name)")
      .eq("typ", "programm").in("status", ["veroeffentlicht", "buchbar", "laufend", "durchgefuehrt", "abgesagt"])
      .order("start")),
    q<Row[]>(db.from("termin_belegung").select("*")),
    q<Row[]>(db.from("termin_leitung").select("*")),
    q<Row[]>(db.from("buchung").select("id, termin_id, status, warteliste_pos, angeboten_bis")
      .in("status", ["gebucht", "warteliste", "angeboten", "anwesend"])),
    q<Row[]>(db.from("buchungsphase").select("*").eq("aktiv", true).order("von")),
  ]);
  const bel = new Map(belegung.map((b) => [b.termin_id, b]));
  const mein = new Map(meine.map((b) => [b.termin_id, b]));
  const jetzt = Date.now();
  const phase = phasen.find((p) => new Date(p.von).getTime() <= jetzt && new Date(p.bis).getTime() > jetzt)
    ?? phasen.find((p) => new Date(p.von).getTime() > jetzt) ?? null;
  return {
    phase,
    termine: termine.map((t) => ({
      ...t, belegt: Number(bel.get(t.id)?.belegt ?? 0), warteliste: Number(bel.get(t.id)?.warteliste ?? 0),
      kap: bel.get(t.id)?.kapazitaet ?? null,
      leitung: leitung.filter((l) => l.termin_id === t.id).map((l) => l.name),
      meine: mein.get(t.id) ?? null,
    })) as TerminInfo[],
  };
}

export default function Programm() {
  const { t, lang } = useApp();
  const d = useLaden(ladeProgramm);
  const [tagWahl, setTagWahl] = useState<string | null>(null);
  const [welten, setWelten] = useState<string[]>([]);
  const [nurFrei, setNurFrei] = useState(false);
  const [offen, setOffen] = useState<TerminInfo | null>(null);

  const tage = useMemo(() => [...new Set((d.daten?.termine ?? []).map((x) => tagSchluessel(x.start)))].sort(), [d.daten]);
  const aktiverTag = tagWahl ?? tage.find((x) => x >= tagSchluessel(new Date().toISOString())) ?? tage[0];
  const liste = (d.daten?.termine ?? []).filter((x) => tagSchluessel(x.start) === aktiverTag
    && (!welten.length || welten.includes(x.angebot?.erlebniswelt))
    && (!nurFrei || (x.status === "buchbar" && (x.kap === null || x.belegt < x.kap))));

  const titel = (a: Row) => (lang === "en" && a?.titel_en ? a.titel_en : a?.titel_de);
  const phase = d.daten?.phase;
  const phaseOffen = phase && new Date(phase.von) <= new Date();

  return (
    <Page title={t("Programm", "Programme")} actions={<Link to="/meine-buchungen" className="btn btn-soft btn-sm">{t("Meine", "Mine")}</Link>}>
      {phase && (phaseOffen
        ? <Hinweis>{t("Buchung offen", "Booking open")}{phase.max_buchungen_pro_person ? ` · ${t("max.", "max.")} ${phase.max_buchungen_pro_person} ${t("Buchungen", "bookings")}` : ""} · {t("bis", "until")} {tagZeit(phase.bis, lang)}</Hinweis>
        : <Hinweis>{t("Buchung öffnet am", "Booking opens on")} {tagZeit(phase.von, lang)}</Hinweis>)}
      {tage.length > 1 && <Segment value={aktiverTag} onChange={setTagWahl} options={tage.map((x) => ({ value: x, label: tag(x + "T12:00:00Z", lang) }))} />}
      <Chips multi value={welten} onChange={setWelten} options={optionen(WELT, lang)} />
      <div className="row" style={{ margin: "10px 0 14px" }}>
        <button className={`chip${nurFrei ? " on" : ""}`} onClick={() => setNurFrei(!nurFrei)}>{t("Nur mit freien Plätzen", "Only with free places")}</button>
      </div>
      <Fehler text={d.fehler} retry={d.laden} />
      {d.laedt && !d.daten && <Laden />}
      {d.daten && !d.daten.termine.length && <Leer>{t("Das Programm ist noch nicht veröffentlicht.", "The programme hasn't been published yet.")}</Leer>}
      <div className="stack">
        {liste.map((x) => {
          const voll = x.kap !== null && x.belegt >= x.kap;
          return (
            <div key={x.id} className="card card-link termin" onClick={() => setOffen(x)}>
              <div className="termin-zeit">{von_bis(x.start, x.ende, lang).split("–")[0]}<small>{x.angebot?.dauer_min} min</small></div>
              <div>
                <b><span className={`welt welt-${x.angebot?.erlebniswelt}`} />{titel(x.angebot)}</b>
                <div><small>{x.ressource?.name}{x.leitung.length ? ` · ${x.leitung.join(", ")}` : ""}</small></div>
                <div className="termin-meta">
                  {x.status === "abgesagt" && <Badge tone="err">{t("Abgesagt", "Cancelled")}</Badge>}
                  {x.meine && <Badge tone={x.meine.status === "gebucht" || x.meine.status === "anwesend" ? "ok" : "accent"}>
                    {lbl(BUCHUNG, x.meine.status, lang)}{x.meine.warteliste_pos ? ` #${x.meine.warteliste_pos}` : ""}</Badge>}
                  {!x.angebot?.buchungspflichtig && <Badge>{t("Ohne Anmeldung", "No booking needed")}</Badge>}
                  {x.angebot?.niveau !== "alle" && <Badge>{lbl(NIVEAU, x.angebot?.niveau, lang)}</Badge>}
                  {x.angebot?.kurssprache !== "de" && <Badge>{lbl(KURSSPRACHE, x.angebot?.kurssprache, lang)}</Badge>}
                  {x.kap !== null && x.angebot?.buchungspflichtig && <Badge tone={voll ? "warn" : "neutral"}>
                    {voll ? t("Voll", "Full") + (x.warteliste ? ` · ${x.warteliste} ${t("warten", "waiting")}` : "") : `${x.kap - x.belegt} ${t("frei", "free")}`}</Badge>}
                </div>
                {x.kap !== null && <div className={`platz${voll ? " voll" : ""}`}><i style={{ width: `${Math.min(100, (x.belegt / Math.max(1, x.kap)) * 100)}%` }} /></div>}
              </div>
            </div>
          );
        })}
        {d.daten && d.daten.termine.length > 0 && !liste.length && <Leer>{t("Keine passenden Angebote.", "No matching sessions.")}</Leer>}
      </div>
      <TerminSheet termin={offen} onClose={() => setOffen(null)} onChange={() => { d.laden(); setOffen(null); }} />
    </Page>
  );
}

export function TerminSheet({ termin: x, onClose, onChange }: { termin: TerminInfo | null; onClose: () => void; onChange: () => void }) {
  const { t, lang } = useApp();
  const a = useAktion();
  if (!x) return null;
  const titel = lang === "en" && x.angebot?.titel_en ? x.angebot.titel_en : x.angebot?.titel_de;
  const text = lang === "en" && x.angebot?.beschreibung_en ? x.angebot.beschreibung_en : x.angebot?.beschreibung_de;
  const voll = x.kap !== null && x.belegt >= x.kap;
  const m = x.meine;

  const tun = async (fn: () => Promise<unknown>, msg: string) => {
    if (await a.los(fn)) { toast(msg); onChange(); }
  };

  return (
    <Sheet offen onClose={onClose} title={titel}>
      <div className="row" style={{ marginBottom: 12 }}>
        <Badge tone="accent"><span className={`welt welt-${x.angebot?.erlebniswelt}`} />{lbl(WELT, x.angebot?.erlebniswelt, lang)}</Badge>
        <Badge>{lbl(FORMAT, x.angebot?.format, lang)}</Badge>
        <Badge>{lbl(NIVEAU, x.angebot?.niveau, lang)}</Badge>
        <Badge>{lbl(KURSSPRACHE, x.angebot?.kurssprache, lang)}</Badge>
      </div>
      <dl className="kv">
        <dt>{t("Wann", "When")}</dt><dd>{tag(x.start, lang)}, {von_bis(x.start, x.ende, lang)}</dd>
        <dt>{t("Wo", "Where")}</dt><dd>{x.ressource?.name ?? "–"}</dd>
        {x.leitung.length > 0 && <><dt>{t("Mit", "With")}</dt><dd>{x.leitung.join(", ")}</dd></>}
        {x.kap !== null && <><dt>{t("Plätze", "Places")}</dt><dd>{x.belegt} / {x.kap}{x.warteliste ? ` · ${x.warteliste} ${t("auf der Warteliste", "waiting")}` : ""}</dd></>}
      </dl>
      {text && <div style={{ marginTop: 14, color: "var(--ink-2)" }}><Absaetze text={text} /></div>}
      {x.angebot?.sicherheitskritisch && <Hinweis tone="warn">{t("Bei diesem Angebot rückt niemand automatisch nach. Plätze vergibt das Programme-Team.", "No automatic move-up for this session. The programme team allocates places.")}</Hinweis>}

      <div style={{ marginTop: 16 }}>
        <Fehler text={a.fehler} />
        {x.status === "abgesagt" ? <Hinweis tone="warn">{t("Dieses Angebot ist abgesagt.", "This session is cancelled.")}</Hinweis>
        : !x.angebot?.buchungspflichtig ? <Hinweis>{t("Keine Anmeldung nötig – komm einfach vorbei.", "No booking needed – just come along.")}</Hinweis>
        : m?.status === "angeboten" ? (
          <div className="stack">
            <Hinweis>{t("Ein Platz ist für dich frei. Bestätige bis", "A place is free for you. Confirm by")} {tagZeit(m.angeboten_bis, lang)}.</Hinweis>
            <Btn block disabled={a.laeuft} onClick={() => tun(() => rpc("nehme_platz_an", { p_buchung: m.id }), t("Platz bestätigt", "Place confirmed"))}>{t("Platz annehmen", "Accept place")}</Btn>
            <Btn block variant="ghost" disabled={a.laeuft} onClick={() => tun(() => rpc("storniere_buchung", { p_buchung: m.id }), t("Platz freigegeben", "Place released"))}>{t("Nein danke", "No thanks")}</Btn>
          </div>
        ) : m ? (
          <div className="stack">
            <Hinweis tone="ok">{m.status === "warteliste" ? `${t("Du bist auf der Warteliste, Position", "You're on the waiting list, position")} ${m.warteliste_pos}.` : t("Du bist angemeldet.", "You're booked.")}</Hinweis>
            {new Date(x.start) > new Date() && m.status !== "anwesend" &&
              <Btn block variant="danger" disabled={a.laeuft} onClick={() => tun(() => rpc("storniere_buchung", { p_buchung: m.id }), t("Storniert", "Cancelled"))}>
                {m.status === "warteliste" ? t("Von der Warteliste nehmen", "Leave waiting list") : t("Stornieren", "Cancel booking")}</Btn>}
          </div>
        ) : x.status === "buchbar" ? (
          <Btn block disabled={a.laeuft} onClick={() => tun(() => rpc("buche_termin", { p_termin: x.id }),
            voll ? t("Auf der Warteliste", "On the waiting list") : t("Gebucht", "Booked"))}>
            {voll ? t("Auf die Warteliste", "Join waiting list") : t("Buchen", "Book")}</Btn>
        ) : <Hinweis>{x.buchbar_ab ? `${t("Buchbar ab", "Bookable from")} ${tagZeit(x.buchbar_ab, lang)}` : t("Noch nicht buchbar.", "Not bookable yet.")}</Hinweis>}
      </div>
    </Sheet>
  );
}
