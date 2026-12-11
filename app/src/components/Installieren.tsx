import { useEffect, useState } from "react";
import { useApp } from "../lib/session";
import { Btn } from "./ui";

// «App auf den Startbildschirm»: Android/Chrome/Edge zeigen den eingebauten Dialog (beforeinstallprompt),
// iPhone/iPad haben dafür keine Schnittstelle – dort erklären wir die zwei Handgriffe im Teilen-Menü.
// Bereits installiert (Standalone) oder ausgeblendet → nichts anzeigen.

interface InstallEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

// Das Ereignis kommt oft, bevor React läuft: deshalb früh abfangen (Import in main.tsx).
let gemerkt: InstallEvent | null = null;
const hoerer = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    gemerkt = e as InstallEvent;
    hoerer.forEach((f) => f());
  });
  window.addEventListener("appinstalled", () => {
    gemerkt = null;
    hoerer.forEach((f) => f());
  });
}

const SCHLUESSEL = "spowe-installieren-aus";
const PAUSE_TAGE = 14;

function ausgeblendet(): boolean {
  try {
    const bis = Number(localStorage.getItem(SCHLUESSEL) ?? 0);
    return bis > Date.now();
  } catch { return false; }
}
function ausblenden() {
  try { localStorage.setItem(SCHLUESSEL, String(Date.now() + PAUSE_TAGE * 864e5)); } catch { /* Speicher gesperrt */ }
}

export function istInstalliert(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function istIos(): boolean {
  const ua = navigator.userAgent;
  // iPadOS meldet sich als Mac, hat aber Touch
  return /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}

export default function Installieren() {
  const { t } = useApp();
  const [, neu] = useState(0);
  const [aus, setAus] = useState(ausgeblendet);
  const [iosHilfe, setIosHilfe] = useState(false);

  useEffect(() => {
    const f = () => neu((n) => n + 1);
    hoerer.add(f);
    return () => { hoerer.delete(f); };
  }, []);

  if (aus || istInstalliert()) return null;
  const ios = istIos();
  if (!gemerkt && !ios) return null;   // Browser ohne Installation (z. B. Firefox am Computer)

  async function installieren() {
    if (!gemerkt) return;
    const e = gemerkt;
    await e.prompt();
    const { outcome } = await e.userChoice;
    gemerkt = null;
    if (outcome === "dismissed") { ausblenden(); setAus(true); }
    neu((n) => n + 1);
  }

  return (
    <div className="card install" role="region" aria-label={t("App installieren", "Install the app")}>
      <div className="install-kopf">
        <img src="/icon-192.png" alt="" width={44} height={44} />
        <div>
          <b>{t("SPOWE als App auf dem Startbildschirm", "SPOWE as an app on your home screen")}</b>
          <small>{t("Ein Tipp öffnet Ticket, Programm und Infos – auch mit schwachem Netz in Filzbach.",
                    "One tap opens your ticket, programme and info – even with weak signal in Filzbach.")}</small>
        </div>
      </div>

      {!ios ? (
        <div className="row" style={{ marginTop: 12 }}>
          <Btn small onClick={installieren}>{t("Installieren", "Install")}</Btn>
          <button className="link" onClick={() => { ausblenden(); setAus(true); }}>{t("Später", "Later")}</button>
        </div>
      ) : iosHilfe ? (
        <ol className="install-schritte">
          <li>{t("Unten (iPad: oben) auf", "Tap")} <span className="install-symbol" aria-label={t("Teilen", "Share")}>
            <svg width="14" height="18" viewBox="0 0 14 18" aria-hidden="true"><path d="M7 1v11M3.5 4.5 7 1l3.5 3.5M2 8H1v9h12V8h-1"
              fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
            {t(" «Teilen» tippen.", " «Share» (bottom; iPad: top).")}</li>
          <li>{t("Nach unten scrollen und «Zum Home-Bildschirm» wählen.", "Scroll down and choose «Add to Home Screen».")}</li>
          <li>{t("Mit «Hinzufügen» bestätigen. Dann die App über das neue Symbol öffnen und dich dort einmal anmelden.",
                 "Confirm with «Add». Then open the app from the new icon and sign in there once.")}</li>
        </ol>
      ) : (
        <div className="row" style={{ marginTop: 12 }}>
          <Btn small onClick={() => setIosHilfe(true)}>{t("So geht’s", "Show me how")}</Btn>
          <button className="link" onClick={() => { ausblenden(); setAus(true); }}>{t("Später", "Later")}</button>
        </div>
      )}
    </div>
  );
}
