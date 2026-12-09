import { useEffect } from "react";
import { Link } from "react-router-dom";
import { rpc, type Row } from "../../lib/supabase";
import { tagZeit } from "../../lib/format";
import { Fehler, Hinweis, Laden, Page, useLaden } from "../../components/ui";

export default function Dashboard() {
  const d = useLaden(() => rpc<Row>("ok_uebersicht"));
  useEffect(() => { const id = setInterval(d.laden, 30000); return () => clearInterval(id); }, [d.laden]);
  const x = d.daten;

  const K = ({ w, l, to, tone }: { w: unknown; l: string; to?: string; tone?: "warn" | "err" }) => {
    const inhalt = <><b>{String(w ?? "–")}</b><small>{l}</small></>;
    return to ? <Link to={to} className={`card card-link ${tone ?? ""}`}>{inhalt}</Link> : <div className={`card ${tone ?? ""}`}>{inhalt}</div>;
  };

  return (
    <Page title="Übersicht" wide>
      <Fehler text={d.fehler} retry={d.laden} />
      {!x && !d.fehler && <Laden />}
      {x && <>
        <p className="muted" style={{ marginTop: -8 }}>Aktualisiert sich alle 30 Sekunden · letzter Eventfrog-Sync {x.letzter_sync ? tagZeit(x.letzter_sync) : "–"}</p>
        {x.sync_fehler && <Hinweis tone="warn">Letzter Sync mit Fehler: {x.sync_fehler}</Hinweis>}

        <div className="section-title">Teilnehmende</div>
        <div className="kpi">
          <K w={x.personen} l="mit gültigem Ticket" />
          <K w={x.mit_login} l="haben sich eingeloggt" />
          <K w={x.pre_checkin} l="Pre-Check-in erledigt" />
          <K w={x.fast_lane_bereit} l="Fast Lane bereit" />
          <K w={x.eingecheckt} l="eingecheckt" to="/team/checkin" />
          <K w={x.help_desk} l="am Help Desk" tone={x.help_desk ? "warn" : undefined} />
        </div>

        <div className="section-title">Zu erledigen</div>
        <div className="kpi">
          <K w={x.klaerungen_offen} l="Klärungen Eventfrog" to="/ok/klaerungen" tone={x.klaerungen_offen ? "warn" : undefined} />
          <K w={x.ohne_person} l="Tickets ohne Person" to="/ok/klaerungen" tone={x.ohne_person ? "warn" : undefined} />
          <K w={x.angebote_neu} l="neue Angebote" to="/ok/planung" />
          <K w={x.konflikte} l="Konflikte im Programm" to="/ok/planung?tab=konflikte" tone={x.konflikte ? "err" : undefined} />
          <K w={x.zimmer_offen} l="Nächte ohne Bett" to="/ok/zimmer" tone={x.zimmer_offen ? "warn" : undefined} />
          <K w={x.schichten_offen} l="Crew-Plätze offen" to="/ok/schichten" />
          <K w={x.meldungen_offen} l="Profil-Meldungen" to="/ok/meldungen" tone={x.meldungen_offen ? "err" : undefined} />
        </div>

        <div className="section-title">Programm</div>
        <div className="kpi">
          <K w={x.termine_buchbar} l="Termine buchbar" />
          <K w={x.termine_voll} l="davon voll" />
          <K w={x.warteliste} l="auf Wartelisten" />
          <K w={x.social_sichtbar} l="Profile bei «Leute»" />
        </div>

        <div className="section-title">Versand</div>
        <div className="kpi">
          <K w={x.mails_wartend} l="Mails in der Warteschlange" />
          <K w={x.mails_fehler} l="Mails mit Fehler" tone={x.mails_fehler ? "err" : undefined} />
          <K w={x.sms_wartend} l="SMS in der Warteschlange" />
          <K w={x.sms_fehler} l="SMS mit Fehler" tone={x.sms_fehler ? "err" : undefined} />
        </div>

        <div className="section-title">Tickets pro Kategorie</div>
        <table className="tab"><tbody>
          {Object.entries(x.pro_kategorie ?? {}).map(([k, n]) => <tr key={k}><td>{k}</td><td style={{ textAlign: "right" }}><b>{String(n)}</b></td></tr>)}
        </tbody></table>
      </>}
    </Page>
  );
}
