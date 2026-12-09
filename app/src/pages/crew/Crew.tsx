import { db, q, rpc, type Row } from "../../lib/supabase";
import { useApp } from "../../lib/session";
import { chf, tag, tagZeit, von_bis } from "../../lib/format";
import { AUFGABE, lbl } from "../../lib/labels";
import { Absaetze, Badge, Btn, Fehler, Hinweis, Laden, Leer, Page, toast, useAktion, useLaden } from "../../components/ui";

export default function Crew() {
  const { status, t, lang } = useApp();
  const ich = status!.person.id;
  const d = useLaden(async () => {
    const [schichten, belegung, meine, credits, captain] = await Promise.all([
      q<Row[]>(db.from("schicht").select("*, ort:ort_ressource_id(name)").order("start")),
      q<Row[]>(db.from("schicht_belegung").select("*")),
      q<Row[]>(db.from("schicht_einteilung").select("*").eq("person_id", ich)),
      q<Row[]>(db.from("credit_buchung").select("*").eq("person_id", ich).order("erfasst_am", { ascending: false })),
      q<Row[]>(db.from("schicht_einteilung").select("*, person:person_id(vorname, nachname, anzeigename)").neq("person_id", ich)),
    ]);
    const bel = new Map(belegung.map((b) => [b.schicht_id, Number(b.belegt)]));
    return { schichten: schichten.map((s) => ({ ...s, belegt: bel.get(s.id) ?? 0 }) as Row), meine, credits, captain };
  });
  const a = useAktion();

  if (!d.daten) return <Page title="Crew" back="/">{d.fehler ? <Fehler text={d.fehler} retry={d.laden} /> : <Laden />}</Page>;
  const meineIds = new Map(d.daten.meine.filter((e) => e.status !== "storniert").map((e) => [e.schicht_id, e]));
  const meine = d.daten.schichten.filter((s) => meineIds.has(s.id));
  const offen = d.daten.schichten.filter((s) => !meineIds.has(s.id) && s.belegt < s.benoetigt && new Date(s.start) > new Date());
  const alsCaptain = d.daten.schichten.filter((s) => s.captain_id === ich);
  const saldo = d.daten.credits.reduce((x, c) => x + Number(c.betrag_chf), 0);

  async function buchen(id: string) {
    if (await a.los(() => rpc("buche_schicht", { p_schicht: id }))) { toast(t("Danke! Schicht gebucht.", "Thanks! Shift booked.")); d.laden(); }
  }
  async function erschienen(e: Row, ja: boolean) {
    if (await a.los(async () => {
      const r = await db.from("schicht_einteilung").update({ status: ja ? "erschienen" : "nicht_erschienen", bestaetigt_von: ich, bestaetigt_am: new Date().toISOString() }).eq("id", e.id);
      if (r.error) throw r.error;
    })) d.laden();
  }

  const Schicht = ({ s, children }: { s: Row; children?: React.ReactNode }) => (
    <div className="card termin">
      <div className="termin-zeit">{tag(s.start, lang)}<small>{von_bis(s.start, s.ende, lang)}</small></div>
      <div>
        <b>{lbl(AUFGABE, s.aufgabe, lang)}</b>{s.ort?.name && <small> · {s.ort.name}</small>}
        <div><small>{s.belegt}/{s.benoetigt} {t("Personen", "people")}</small></div>
        {s.briefing_text && <div style={{ fontSize: 14, marginTop: 6, color: "var(--ink-2)" }}><Absaetze text={s.briefing_text} /></div>}
        {children}
      </div>
    </div>
  );

  return (
    <Page title="SPOWE Crew" back="/">
      <div className="card card-dark">
        <small>{t("Deine Credits", "Your credits")}</small>
        <div style={{ fontFamily: "var(--display)", fontSize: 34, fontWeight: 700 }}>{chf(saldo)}</div>
        <small>{t("An der Bar mit deinem QR-Code einlösen. Gutschrift, sobald dein Einsatz bestätigt ist.", "Redeem at the bar with your QR code. Credited once your shift is confirmed.")}</small>
      </div>
      <Fehler text={a.fehler} />

      <div className="section-title">{t("Meine Schichten", "My shifts")}</div>
      <div className="stack">
        {meine.map((s) => <Schicht key={s.id} s={s}><div style={{ marginTop: 6 }}><Badge tone="ok">{meineIds.get(s.id)!.status}</Badge></div></Schicht>)}
        {!meine.length && <Leer>{t("Noch keine Schicht.", "No shift yet.")}</Leer>}
      </div>

      {alsCaptain.length > 0 && <>
        <div className="section-title">{t("Als Captain", "As captain")}</div>
        <div className="stack">
          {alsCaptain.map((s) => (
            <Schicht key={s.id} s={s}>
              {d.daten!.captain.filter((e) => e.schicht_id === s.id && e.status !== "storniert").map((e) => (
                <div key={e.id} className="row-between" style={{ marginTop: 6 }}>
                  <span>{e.person?.anzeigename || e.person?.vorname} {e.person?.nachname?.slice(0, 1)}.</span>
                  {e.status === "erschienen" ? <Badge tone="ok">✓</Badge> : (
                    <span className="row"><Btn small onClick={() => erschienen(e, true)}>✓</Btn><Btn small variant="ghost" onClick={() => erschienen(e, false)}>✗</Btn></span>
                  )}
                </div>
              ))}
            </Schicht>
          ))}
        </div>
      </>}

      <div className="section-title">{t("Offene Schichten", "Open shifts")}</div>
      <Hinweis>{t("Pro Einsatz: bis 30 Min. CHF 5, bis 60 Min. CHF 10, bis 90 Min. CHF 15, bis 120 Min. CHF 20.", "Per shift: up to 30 min CHF 5, 60 min CHF 10, 90 min CHF 15, 120 min CHF 20.")}</Hinweis>
      <div className="stack">
        {offen.map((s) => <Schicht key={s.id} s={s}><Btn small style={{ marginTop: 8 }} onClick={() => buchen(s.id)} disabled={a.laeuft}>{t("Übernehmen", "Take it")}</Btn></Schicht>)}
        {!offen.length && <Leer>{t("Zurzeit keine offenen Schichten.", "No open shifts right now.")}</Leer>}
      </div>

      {d.daten.credits.length > 0 && <>
        <div className="section-title">{t("Credit-Verlauf", "Credit history")}</div>
        <div className="card">
          {d.daten.credits.map((c) => (
            <div key={c.id} className="row-between" style={{ padding: "5px 0" }}>
              <small>{tagZeit(c.erfasst_am, lang)} · {c.quelle}</small><b>{Number(c.betrag_chf) > 0 ? "+" : ""}{chf(c.betrag_chf)}</b>
            </div>
          ))}
        </div>
      </>}
    </Page>
  );
}
