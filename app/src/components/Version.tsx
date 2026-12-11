import { useEffect, useState } from "react";
import { db } from "../lib/supabase";
import { useApp } from "../lib/session";

// Fusszeile: Copyright (Verein), Entwicklung (Ackle & Partner AG),
// App-Version (Commit beim Build) und Datenbank-Version (letzte Migration).
// Hilft bei Rückmeldungen und zeigt, ob Test und Live gleich weit sind.
const gebaut = new Date(__APP_GEBAUT__).toLocaleString("de-CH", {
  timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});

// 20261211080000 → 11.12.2026 08:00
function migration(v: string) {
  const m = v.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})/);
  return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}` : v;
}

export default function Version({ mitDb = true }: { mitDb?: boolean }) {
  const { t } = useApp();
  const [dbv, setDbv] = useState<string | null>(null);
  useEffect(() => {
    if (!mitDb) return;
    db.rpc("db_version").then(({ data }) => { if (typeof data === "string") setDbv(data); });
  }, [mitDb]);

  return (
    <footer className="fusszeile">
      <div>© {new Date().getFullYear()} Rainbow Sport Zürich</div>
      <div>{t("Entwickelt von", "Developed by")} <a href="https://ackle.ch" target="_blank" rel="noopener">Ackle &amp; Partner AG</a></div>
      <div className="version" title={`App gebaut ${gebaut}${dbv ? ` · Migration ${dbv}` : ""}`}>
        App {__APP_VERSION__} · {gebaut}{dbv && <> · DB {migration(dbv)}</>}
      </div>
    </footer>
  );
}
