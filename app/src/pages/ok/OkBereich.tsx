import { NavLink, Navigate, Route, Routes } from "react-router-dom";
import { useApp, type Rolle } from "../../lib/session";
import Dashboard from "./Dashboard";
import Planung from "./Planung";
import Zimmer from "./Zimmer";
import Klaerungen from "./Klaerungen";
import Talents from "./Talents";
import Personen from "./Personen";
import Rundmeldung from "./Rundmeldung";
import InfosPflegen from "./InfosPflegen";
import Etiketten from "./Etiketten";
import Kueche from "./Kueche";
import Einstellungen from "./Einstellungen";
import Meldungen from "./Meldungen";
import Schichten from "./Schichten";
import FeedbackListe from "./FeedbackListe";

const BEREICHE: { pfad: string; name: string; rollen: Rolle[]; el: JSX.Element }[] = [
  { pfad: "", name: "Übersicht", rollen: ["ok", "hospitality", "programme", "captain"], el: <Dashboard /> },
  { pfad: "planung", name: "Programm", rollen: ["programme", "ok"], el: <Planung /> },
  { pfad: "talents", name: "Talents", rollen: ["programme", "ok"], el: <Talents /> },
  { pfad: "zimmer", name: "Zimmer", rollen: ["hospitality"], el: <Zimmer /> },
  { pfad: "klaerungen", name: "Klärungen", rollen: ["ok", "hospitality"], el: <Klaerungen /> },
  { pfad: "schichten", name: "Schichten", rollen: ["captain", "ok"], el: <Schichten /> },
  { pfad: "sms", name: "SMS", rollen: ["ok", "programme", "captain"], el: <Rundmeldung /> },
  { pfad: "personen", name: "Rollen", rollen: ["ok"], el: <Personen /> },
  { pfad: "infos", name: "Infos & FAQ", rollen: ["ok", "programme"], el: <InfosPflegen /> },
  { pfad: "kueche", name: "Küche", rollen: ["hospitality"], el: <Kueche /> },
  { pfad: "etiketten", name: "Badges", rollen: ["hospitality", "ok"], el: <Etiketten /> },
  { pfad: "meldungen", name: "Meldungen", rollen: ["ok"], el: <Meldungen /> },
  { pfad: "feedback", name: "Feedback", rollen: ["ok", "programme"], el: <FeedbackListe /> },
  { pfad: "einstellungen", name: "Einstellungen", rollen: ["ok", "programme", "hospitality"], el: <Einstellungen /> },
];

export default function OkBereich() {
  const { hat } = useApp();
  const meine = BEREICHE.filter((b) => hat(...b.rollen));
  return (
    <>
      <nav className="staff-nav no-print">
        <NavLink to="/" end>‹ App</NavLink>
        {meine.map((b) => <NavLink key={b.pfad} to={`/ok/${b.pfad}`} end={b.pfad === ""}>{b.name}</NavLink>)}
      </nav>
      <Routes>
        {meine.map((b) => <Route key={b.pfad} path={b.pfad} element={b.el} />)}
        <Route path="*" element={<Navigate to={meine[0] ? `/ok/${meine[0].pfad}` : "/"} replace />} />
      </Routes>
    </>
  );
}
