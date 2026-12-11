import { Link } from "react-router-dom";
import { db, q, type Row } from "../lib/supabase";
import { useApp, STAFF, TALENT } from "../lib/session";
import { chf, datum, name, tagZeit, von_bis, tag } from "../lib/format";
import { Absaetze, Badge, Card, Page, Stripe, useLaden } from "../components/ui";
import QrCode from "../components/QrCode";
import Installieren from "../components/Installieren";
import { useEvent, zeitraumKurz } from "../lib/event";

export default function Home() {
  const { status, t, lang, hat } = useApp();
  const ev = useEvent();
  const s = status!;
  const teilnahme = s.tickets.find((x) => x.art === "teilnahme");
  const zusaetze = s.tickets.filter((x) => x.art === "zusatz");

  const daten = useLaden(async () => {
    const [buchungen, ankuendigungen] = await Promise.all([
      q<Row[]>(db.from("buchung")
        .select("id, status, angeboten_bis, warteliste_pos, termin:termin_id(id, start, ende, status, angebot:angebot_id(titel_de, titel_en), ressource:ressource_id(name))")
        .in("status", ["gebucht", "angeboten", "warteliste"])),
      q<Row[]>(db.from("ankuendigung").select("*").order("prioritaet", { ascending: false }).order("gueltig_ab", { ascending: false }).limit(5)),
    ]);
    return { buchungen, ankuendigungen };
  });

  const angeboten = daten.daten?.buchungen.filter((b) => b.status === "angeboten") ?? [];
  const naechste = (daten.daten?.buchungen ?? [])
    .filter((b) => b.status === "gebucht" && b.termin && new Date(b.termin.ende) > new Date())
    .sort((a, b) => a.termin.start.localeCompare(b.termin.start)).slice(0, 3);

  const titel = (a: Row) => (lang === "en" && a?.titel_en ? a.titel_en : a?.titel_de);
  const precheckinFertig = !!s.pre_checkin_am;
  const eingecheckt = s.checkin === "eingecheckt";

  return (
    <Page>
      <div className="hero">
        <Stripe />
        <small style={{ color: "#B9B4C8" }}>{ev.titel} · {zeitraumKurz(ev)}</small>
        <h1 style={{ marginTop: 4 }}>{t("Hallo", "Hi")} {name(s.person)}</h1>
        {teilnahme ? (
          <div className="row" style={{ marginTop: 14, alignItems: "flex-end", flexWrap: "nowrap" }}>
            <div className="hero-text">
              <div style={{ fontWeight: 600 }}>{teilnahme.kategorie}</div>
              {teilnahme.mit_uebernachtung && (
                <small>{lang === "en" ? teilnahme.zimmer_kategorie_en : teilnahme.zimmer_kategorie}</small>
              )}
              {!teilnahme.mit_uebernachtung && <small>{t("Tagesticket", "Day ticket")} · {tag(teilnahme.gueltig_von, lang)}</small>}
              {zusaetze.map((z) => <div key={z.nr}><small>+ {z.kategorie}</small></div>)}
              <div style={{ marginTop: 10 }}>
                {eingecheckt ? <Badge tone="ok">{t("Eingecheckt", "Checked in")}</Badge>
                  : s.fehlt.length === 0 ? <Badge tone="ok">Fast Lane ✓</Badge>
                  : <Badge tone="warn">{t("Noch nicht bereit für die Fast Lane", "Not ready for fast lane yet")}</Badge>}
              </div>
              <small style={{ display: "block", marginTop: 8 }}>{t("Ticket", "Ticket")} {teilnahme.nr}</small>
            </div>
            <QrCode text={teilnahme.nr} label={t("Check-in-Code", "Check-in code")} />
          </div>
        ) : (
          <p style={{ marginTop: 10 }}>{t("Kein gültiges Teilnahmeticket gefunden.", "No valid ticket found.")}</p>
        )}
      </div>

      <Installieren />

      {angeboten.map((b) => (
        <Card key={b.id} className="card-accent" to="/meine-buchungen">
          <b>{t("Ein Platz ist für dich frei!", "A place is free for you!")}</b>
          <div>{titel(b.termin?.angebot)} · {tagZeit(b.termin?.start, lang)}</div>
          <small style={{ color: "#E1DCFF" }}>{t("Bestätigen bis", "Confirm by")} {tagZeit(b.angeboten_bis, lang)} ›</small>
        </Card>
      )).map((el, i) => <div key={i} style={{ marginTop: 12 }}>{el}</div>)}

      {!eingecheckt && (
        <>
          <div className="section-title">{t("Bereit machen", "Get ready")}</div>
          <div className="card">
            <Link to="/onboarding" className={`check${s.onboarding_fertig ? " done" : ""}`}>
              <span className="check-ico">{s.onboarding_fertig ? "✓" : "1"}</span>
              <span className="check-text">{t("Namensschild", "Name badge")}
                <small>{s.onboarding_fertig ? `${name(s.person)}${s.person.pronomen ? ` · ${s.person.pronomen}` : ""}`
                  : t("Name und Pronomen fürs Badge", "Name and pronouns for your badge")}</small></span>
              <span className="check-arrow">›</span>
            </Link>
            <Link to="/pre-check-in" className={`check${precheckinFertig ? " done" : ""}`}>
              <span className="check-ico">{precheckinFertig ? "✓" : "2"}</span>
              <span className="check-text">Pre-Check-in
                <small>{precheckinFertig ? t("Erledigt – du kannst es jederzeit anpassen", "Done – you can update it any time")
                  : s.precheckin_frist ? `${t("Bitte bis", "Please by")} ${datum(s.precheckin_frist, lang)}` : t("Anreise, Essen, Einwilligungen", "Travel, food, consents")}</small></span>
              <span className="check-arrow">›</span>
            </Link>
            <Link to="/programm" className={`check${naechste.length ? " done" : ""}`}>
              <span className="check-ico">{naechste.length ? "✓" : "3"}</span>
              <span className="check-text">{t("Lektionen buchen", "Book sessions")}
                <small>{t("Sobald die Buchung offen ist", "As soon as booking opens")}</small></span>
              <span className="check-arrow">›</span>
            </Link>
          </div>
          {s.naechte.length > 0 && (
            <p className="muted" style={{ fontSize: 13, margin: "10px 4px 0" }}>
              {t("Dein Zimmer erfährst du beim Check-in, zusammen mit deinem Schlüssel.",
                 "You'll learn your room at check-in, together with your key.")}
            </p>
          )}
        </>
      )}

      {!!daten.daten?.ankuendigungen.length && <div className="section-title">{t("Neuigkeiten", "News")}</div>}
      <div className="stack">
        {daten.daten?.ankuendigungen.map((a) => (
          <div className="card" key={a.id}>
            <h3>{lang === "en" && a.titel_en ? a.titel_en : a.titel_de}</h3>
            <div style={{ marginTop: 6, color: "var(--ink-2)" }}><Absaetze text={lang === "en" && a.text_en ? a.text_en : a.text_de} /></div>
          </div>
        ))}
      </div>

      <div className="row-between">
        <div className="section-title">{t("Als Nächstes", "Up next")}</div>
        <Link to="/meine-buchungen" style={{ fontSize: 14, marginTop: 14 }}>{t("Alle", "All")} ›</Link>
      </div>
      <div className="stack">
        {naechste.length === 0 && <div className="card muted">{t("Noch nichts gebucht.", "Nothing booked yet.")}</div>}
        {naechste.map((b) => (
          <div className="card termin" key={b.id}>
            <div className="termin-zeit">{tag(b.termin.start, lang)}<small>{von_bis(b.termin.start, b.termin.ende, lang)}</small></div>
            <div><b>{titel(b.termin.angebot)}</b><br /><small>{b.termin.ressource?.name}</small>
              {b.termin.status === "abgesagt" && <div><Badge tone="err">{t("Abgesagt", "Cancelled")}</Badge></div>}</div>
          </div>
        ))}
      </div>

      {(hat(...TALENT) || hat(...STAFF) || s.credit_chf !== 0) && <div className="section-title">{t("Dein Einsatz", "Your role")}</div>}
      <div className="grid2">
        {hat(...TALENT, "programme") && <Card to="/talent"><h3>Talent</h3><small>{t("Angebote und Einsätze", "Sessions and schedule")}</small></Card>}
        {hat(...STAFF) && <Card to="/crew"><h3>Crew</h3><small>{t("Schichten und Credits", "Shifts and credits")}</small></Card>}
        {hat("crew", "captain", "hospitality", "ok") && <Card to="/team/checkin"><h3>Check-in</h3><small>{t("Scanner am Desk", "Desk scanner")}</small></Card>}
        {(hat("finanzen") || s.bereiche.includes("bar")) && <Card to="/team/bar"><h3>Bar</h3><small>{t("Credits einlösen", "Redeem credits")}</small></Card>}
        {hat("ok", "hospitality", "programme", "captain", "finanzen") && <Card to="/ok" className="card-dark"><h3>OK</h3><small>{t("Übersicht und Planung", "Overview and planning")}</small></Card>}
        {s.credit_chf !== 0 && <Card to="/crew"><h3>{chf(s.credit_chf)}</h3><small>{t("Crew-Credits", "Crew credits")}</small></Card>}
      </div>
    </Page>
  );
}
