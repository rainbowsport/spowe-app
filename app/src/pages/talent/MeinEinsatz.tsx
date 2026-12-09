import { useParams } from "react-router-dom";
import { db, q, rpc, type Row } from "../../lib/supabase";
import { useApp } from "../../lib/session";
import { tag, von_bis } from "../../lib/format";
import { BUCHUNG, lbl } from "../../lib/labels";
import { Badge, Btn, Fehler, Hinweis, Laden, Leer, Page, useAktion, useLaden } from "../../components/ui";

export default function MeinEinsatz() {
  const { id } = useParams();
  const { t, lang } = useApp();
  const d = useLaden(async () => {
    const [termin, tn] = await Promise.all([
      q<Row>(db.from("termin").select("*, angebot:angebot_id(*), ressource:ressource_id(name)").eq("id", id!).single()),
      rpc<Row[]>("termin_teilnehmende", { p_termin: id }),
    ]);
    return { termin, tn };
  }, [id]);
  const a = useAktion();

  if (!d.daten) return <Page title={t("Einsatz", "Session")} back="/talent">{d.fehler ? <Fehler text={d.fehler} /> : <Laden />}</Page>;
  const { termin, tn } = d.daten;
  const dabei = tn.filter((x) => x.status !== "warteliste");
  const warte = tn.filter((x) => x.status === "warteliste");
  const laeuftSchon = new Date(termin.start).getTime() - Date.now() < 30 * 60e3;

  return (
    <Page title={lang === "en" && termin.angebot?.titel_en ? termin.angebot.titel_en : termin.angebot?.titel_de} back="/talent">
      <div className="card">
        <dl className="kv">
          <dt>{t("Wann", "When")}</dt><dd>{tag(termin.start, lang)}, {von_bis(termin.start, termin.ende, lang)}</dd>
          <dt>{t("Wo", "Where")}</dt><dd>{termin.ressource?.name ?? "–"}</dd>
          <dt>{t("Angemeldet", "Booked")}</dt><dd>{dabei.length}{termin.kapazitaet ?? termin.angebot?.max_tn ? ` / ${termin.kapazitaet ?? termin.angebot?.max_tn}` : ""}{warte.length ? ` · ${warte.length} ${t("Warteliste", "waiting")}` : ""}</dd>
          {termin.angebot?.aufbau_min > 0 && <><dt>{t("Aufbau", "Set-up")}</dt><dd>{termin.angebot.aufbau_min} min {t("vorher", "before")}</dd></>}
        </dl>
      </div>
      {!laeuftSchon && <Hinweis>{t("Anwesenheit kannst du ab 30 Minuten vor Beginn erfassen.", "You can take attendance from 30 minutes before the start.")}</Hinweis>}
      <Fehler text={a.fehler} />
      <div className="section-title">{t("Teilnehmende", "Participants")}</div>
      <div className="card">
        {dabei.map((x) => (
          <div key={x.buchung_id} className="row-between" style={{ padding: "8px 0", borderBottom: "1px solid var(--line)" }}>
            <div><b>{x.name}</b>{x.pronomen && <small> · {x.pronomen}</small>}<br /><small>{lbl(BUCHUNG, x.status, lang)}</small></div>
            {laeuftSchon && x.status !== "angeboten" && (
              <div className="row">
                <Btn small variant={x.status === "anwesend" ? "primary" : "ghost"} disabled={a.laeuft}
                  onClick={async () => { if (await a.los(() => rpc("setze_anwesenheit", { p_buchung: x.buchung_id, p_anwesend: true }))) d.laden(); }}>✓</Btn>
                <Btn small variant={x.status === "no_show" ? "danger" : "ghost"} disabled={a.laeuft}
                  onClick={async () => { if (await a.los(() => rpc("setze_anwesenheit", { p_buchung: x.buchung_id, p_anwesend: false }))) d.laden(); }}>✗</Btn>
              </div>
            )}
          </div>
        ))}
        {!dabei.length && <Leer>{t("Noch niemand angemeldet.", "Nobody booked yet.")}</Leer>}
      </div>
      {warte.length > 0 && <>
        <div className="section-title">{t("Warteliste", "Waiting list")}</div>
        <div className="card">{warte.map((x) => <div key={x.buchung_id} style={{ padding: "4px 0" }}><Badge>#{x.warteliste_pos}</Badge> {x.name}</div>)}</div>
      </>}
    </Page>
  );
}
