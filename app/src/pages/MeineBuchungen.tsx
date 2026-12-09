import { useState } from "react";
import { Link } from "react-router-dom";
import { useApp } from "../lib/session";
import { tag, tagZeit, von_bis } from "../lib/format";
import { BUCHUNG, lbl } from "../lib/labels";
import { Badge, Fehler, Laden, Leer, Page, useLaden } from "../components/ui";
import { ladeProgramm, TerminSheet, type TerminInfo } from "./Programm";

export default function MeineBuchungen() {
  const { t, lang } = useApp();
  const d = useLaden(ladeProgramm);
  const [offen, setOffen] = useState<TerminInfo | null>(null);
  const meine = (d.daten?.termine ?? []).filter((x) => x.meine);
  const angeboten = meine.filter((x) => x.meine!.status === "angeboten");
  const rest = meine.filter((x) => x.meine!.status !== "angeboten");
  const titel = (x: TerminInfo) => (lang === "en" && x.angebot?.titel_en ? x.angebot.titel_en : x.angebot?.titel_de);

  const Zeile = (x: TerminInfo) => (
    <div key={x.id} className="card card-link termin" onClick={() => setOffen(x)}>
      <div className="termin-zeit">{tag(x.start, lang)}<small>{von_bis(x.start, x.ende, lang)}</small></div>
      <div>
        <b>{titel(x)}</b><div><small>{x.ressource?.name}</small></div>
        <div className="termin-meta">
          {x.status === "abgesagt" ? <Badge tone="err">{t("Abgesagt", "Cancelled")}</Badge>
            : <Badge tone={x.meine!.status === "warteliste" ? "neutral" : x.meine!.status === "angeboten" ? "accent" : "ok"}>
                {lbl(BUCHUNG, x.meine!.status, lang)}{x.meine!.warteliste_pos ? ` #${x.meine!.warteliste_pos}` : ""}</Badge>}
          {x.meine!.status === "angeboten" && <small>{t("bis", "until")} {tagZeit(x.meine!.angeboten_bis, lang)}</small>}
        </div>
      </div>
    </div>
  );

  return (
    <Page title={t("Meine Buchungen", "My bookings")} back="/programm">
      <Fehler text={d.fehler} retry={d.laden} />
      {d.laedt && !d.daten && <Laden />}
      {angeboten.length > 0 && <><div className="section-title">{t("Bitte bestätigen", "Please confirm")}</div><div className="stack">{angeboten.map(Zeile)}</div></>}
      {rest.length > 0 && <div className="section-title">{t("Gebucht und Warteliste", "Booked and waiting list")}</div>}
      <div className="stack">{rest.map(Zeile)}</div>
      {d.daten && !meine.length && <Leer>{t("Noch nichts gebucht.", "Nothing booked yet.")} <Link to="/programm">{t("Zum Programm", "Go to programme")}</Link></Leer>}
      <p className="muted" style={{ fontSize: 13, marginTop: 18 }}>
        {t("Tipp: Unter «Ich» kannst du deine Buchungen als Kalender abonnieren.", "Tip: under «Me» you can subscribe to your bookings as a calendar.")}
      </p>
      <TerminSheet termin={offen} onClose={() => setOffen(null)} onChange={() => { d.laden(); setOffen(null); }} />
    </Page>
  );
}
