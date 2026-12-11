import { lazy, Suspense } from "react";
import { Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { useApp, STAFF, TALENT } from "./lib/session";
import { Btn, Laden, Page, Stripe, ToastHost, Hinweis } from "./components/ui";
import Login from "./pages/Login";
import Anmelden from "./pages/Anmelden";
import Home from "./pages/Home";
import Onboarding from "./pages/Onboarding";
import PreCheckin from "./pages/PreCheckin";
import Programm from "./pages/Programm";
import MeineBuchungen from "./pages/MeineBuchungen";
import Leute from "./pages/Leute";
import SocialProfil from "./pages/SocialProfil";
import Infos from "./pages/Infos";
import Ich from "./pages/Ich";
import Feedback from "./pages/Feedback";
// Team-Bereiche erst bei Bedarf laden: Teilnehmende laden so nur ihren Teil der App
const TalentPortal = lazy(() => import("./pages/talent/TalentPortal"));
const AngebotEditor = lazy(() => import("./pages/talent/AngebotEditor"));
const MeinEinsatz = lazy(() => import("./pages/talent/MeinEinsatz"));
const Crew = lazy(() => import("./pages/crew/Crew"));
const CheckinDesk = lazy(() => import("./pages/crew/CheckinDesk"));
const Bar = lazy(() => import("./pages/crew/Bar"));
const OkBereich = lazy(() => import("./pages/ok/OkBereich"));

const Ico = {
  home: <path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  prog: <><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  leute: <><circle cx="9" cy="9" r="3.2" /><circle cx="17" cy="10" r="2.5" /><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5M15 15.2c2.6-.5 5 .9 5.8 3.8" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 7.6v.2" /></>,
  ich: <><circle cx="12" cy="8.5" r="3.8" /><path d="M4.5 20c1-3.8 4-5.8 7.5-5.8s6.5 2 7.5 5.8" /></>,
};
const Icon = ({ k }: { k: keyof typeof Ico }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{Ico[k]}</svg>
);

function TabBar() {
  const { t } = useApp();
  return (
    <div className="tabbar">
      <nav>
        <NavLink to="/" end><Icon k="home" />{t("Start", "Home")}</NavLink>
        <NavLink to="/programm"><Icon k="prog" />{t("Programm", "Programme")}</NavLink>
        <NavLink to="/leute"><Icon k="leute" />{t("Leute", "People")}</NavLink>
        <NavLink to="/infos"><Icon k="info" />{t("Infos", "Info")}</NavLink>
        <NavLink to="/ich"><Icon k="ich" />{t("Ich", "Me")}</NavLink>
      </nav>
    </div>
  );
}

function KeinProfil() {
  const { session, abmelden, t } = useApp();
  return (
    <div className="login">
      <Stripe />
      <h1 style={{ margin: "20px 0 10px" }}>{t("Kein Ticket gefunden", "No ticket found")}</h1>
      <p>{t(`Zur Adresse ${session?.user.email} finden wir (noch) kein Ticket.`,
             `We can't find a ticket for ${session?.user.email} (yet).`)}</p>
      <p className="muted">{t("Neue Tickets erscheinen etwa 15 Minuten nach dem Kauf. Hat jemand anderes dein Ticket gekauft, melde dich bei sportweekend@rainbowsport.ch.",
                              "New tickets appear about 15 minutes after purchase. If someone else bought your ticket, contact sportweekend@rainbowsport.ch.")}</p>
      <Btn variant="ghost" onClick={abmelden}>{t("Mit anderer Adresse anmelden", "Use a different address")}</Btn>
    </div>
  );
}

function Geschuetzt({ rollen, children }: { rollen: typeof STAFF; children: JSX.Element }) {
  const { hat, t } = useApp();
  if (!hat(...rollen)) return <Page title={t("Kein Zugriff", "No access")} back="/"><Hinweis tone="warn">{t("Dieser Bereich ist nur für das Team.", "This area is for the team only.")}</Hinweis></Page>;
  return children;
}

export default function App() {
  const { session, status, laedt, fehler } = useApp();
  const loc = useLocation();

  if (laedt) return <Laden />;
  if (loc.pathname === "/anmelden") return <><Anmelden /><ToastHost /></>;   // Login-Link aus der Mail einlösen
  if (!session) {
    if (loc.pathname !== "/login") return <Navigate to={`/login?weiter=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
    return <><Login /><ToastHost /></>;
  }
  if (loc.pathname === "/login") {
    const weiter = new URLSearchParams(loc.search).get("weiter");
    return <Navigate to={weiter && weiter.startsWith("/") ? weiter : "/"} replace />;
  }
  if (!status) return fehler ? <Page title="Fehler"><Hinweis tone="warn">{fehler}</Hinweis></Page> : <KeinProfil />;

  const staff = loc.pathname.startsWith("/ok") || loc.pathname.startsWith("/team");
  return (
    <div className={`app${staff ? " staff" : ""}`}>
      <Suspense fallback={<Laden />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="/pre-check-in" element={<PreCheckin />} />
        <Route path="/programm" element={<Programm />} />
        <Route path="/meine-buchungen" element={<MeineBuchungen />} />
        <Route path="/leute" element={<Leute />} />
        <Route path="/leute/profil" element={<SocialProfil />} />
        <Route path="/infos" element={<Infos />} />
        <Route path="/ich" element={<Ich />} />
        <Route path="/feedback" element={<Feedback />} />
        <Route path="/talent" element={<Geschuetzt rollen={[...TALENT, "programme"]}><TalentPortal /></Geschuetzt>} />
        <Route path="/talent/angebot/:id" element={<Geschuetzt rollen={[...TALENT, "programme"]}><AngebotEditor /></Geschuetzt>} />
        <Route path="/talent/einsatz/:id" element={<Geschuetzt rollen={[...TALENT, "programme"]}><MeinEinsatz /></Geschuetzt>} />
        <Route path="/crew" element={<Geschuetzt rollen={STAFF}><Crew /></Geschuetzt>} />
        <Route path="/team/checkin" element={<Geschuetzt rollen={["crew", "captain", "hospitality", "ok"]}><CheckinDesk /></Geschuetzt>} />
        <Route path="/team/bar" element={<Geschuetzt rollen={["crew", "captain", "finanzen"]}><Bar /></Geschuetzt>} />
        <Route path="/ok/*" element={<Geschuetzt rollen={["ok", "hospitality", "programme", "captain", "finanzen"]}><OkBereich /></Geschuetzt>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
      {!loc.pathname.startsWith("/ok") && <TabBar />}
      <ToastHost />
    </div>
  );
}
