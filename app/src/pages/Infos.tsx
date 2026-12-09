import { useSearchParams } from "react-router-dom";
import { db, q, type Row } from "../lib/supabase";
import { useApp } from "../lib/session";
import { Absaetze, Fehler, Input, Laden, Leer, Page, Segment, useLaden } from "../components/ui";
import { useState } from "react";

type Tab = "faq" | "kontakt" | "awareness" | "anreise";

export default function Infos() {
  const { t, lang } = useApp();
  const [sp, setSp] = useSearchParams();
  const tab = (sp.get("tab") as Tab) || "faq";
  const [suche, setSuche] = useState("");
  const d = useLaden(async () => {
    const [faq, kontakte, texte, gruppen] = await Promise.all([
      q<Row[]>(db.from("info_faq").select("*").eq("aktiv", true).order("reihenfolge")),
      q<Row[]>(db.from("info_kontakt").select("*").eq("aktiv", true).order("reihenfolge")),
      q<Row[]>(db.from("info_text").select("*")),
      q<Row[]>(db.from("gruppenlink").select("*").order("reihenfolge")),
    ]);
    return { faq, kontakte, texte: Object.fromEntries(texte.map((x) => [x.code, x])), gruppen };
  });
  const L = (r: Row | undefined, k: string) => (r ? (lang === "en" && r[`${k}_en`] ? r[`${k}_en`] : r[`${k}_de`]) : "");
  const k = (g: string) => (d.daten?.kontakte ?? []).filter((x) => x.gruppe === g);

  const faq = (d.daten?.faq ?? []).filter((f) => !suche || `${L(f, "frage")} ${L(f, "antwort")}`.toLowerCase().includes(suche.toLowerCase()));

  return (
    <Page title={t("Infos", "Info")}>
      <Segment value={tab} onChange={(v) => setSp({ tab: v }, { replace: true })} options={[
        { value: "faq", label: "FAQ" }, { value: "kontakt", label: t("Kontakt", "Contact") },
        { value: "awareness", label: "Awareness" }, { value: "anreise", label: t("Anreise", "Travel") }]} />
      <Fehler text={d.fehler} retry={d.laden} />
      {!d.daten && !d.fehler && <Laden />}

      {d.daten && tab === "faq" && (
        <>
          <Input placeholder={t("Frage suchen …", "Search …")} value={suche} onChange={(e) => setSuche(e.target.value)} style={{ marginBottom: 12 }} />
          {faq.map((f) => (
            <details className="faq" key={f.id}><summary>{L(f, "frage")}</summary><div className="antwort"><Absaetze text={L(f, "antwort")} /></div></details>
          ))}
          {!faq.length && <Leer>{t("Nichts gefunden. Frag uns:", "Nothing found. Ask us:")} <a href="mailto:sportweekend@rainbowsport.ch">sportweekend@rainbowsport.ch</a></Leer>}
        </>
      )}

      {d.daten && tab === "kontakt" && (
        <div className="stack">
          {k("allgemein").map((x) => <Kontakt key={x.id} k={x} L={L} />)}
          {k("ok").length > 0 && <div className="section-title">{t("Das OK", "Organising team")}</div>}
          {k("ok").map((x) => <Kontakt key={x.id} k={x} L={L} />)}
          {d.daten.gruppen.length > 0 && <div className="section-title">{t("WhatsApp-Gruppen", "WhatsApp groups")}</div>}
          {d.daten.gruppen.map((g) => (
            <a key={g.id} className="card card-link row-between" href={g.url} target="_blank" rel="noreferrer">
              <b>{g.name}</b><span className="btn btn-soft btn-sm">{t("Beitreten", "Join")}</span>
            </a>
          ))}
        </div>
      )}

      {d.daten && tab === "awareness" && (
        <div className="stack">
          <div className="card">
            <h2>{L(d.daten.texte.awareness, "titel")}</h2>
            <div style={{ marginTop: 10 }}><Absaetze text={L(d.daten.texte.awareness, "text")} /></div>
          </div>
          {k("awareness").length > 0 && <div className="section-title">{t("Awareness-Team", "Awareness team")}</div>}
          {k("awareness").map((x) => <Kontakt key={x.id} k={x} L={L} />)}
          <div className="section-title">{t("Notfall", "Emergency")}</div>
          <div className="notruf">
            {k("notfall").map((x) => (
              <a key={x.id} href={`tel:${x.telefon}`}><b>{x.telefon}</b>{x.name}<br /><small>{L(x, "funktion")}</small></a>
            ))}
          </div>
          {d.daten.texte.notfall && <div className="card"><h3>{L(d.daten.texte.notfall, "titel")}</h3><div style={{ marginTop: 8 }}><Absaetze text={L(d.daten.texte.notfall, "text")} /></div></div>}
          {d.daten.texte.verhaltenskodex && (
            <details className="faq"><summary>{L(d.daten.texte.verhaltenskodex, "titel")}</summary>
              <div className="antwort"><Absaetze text={L(d.daten.texte.verhaltenskodex, "text")} /></div></details>
          )}
        </div>
      )}

      {d.daten && tab === "anreise" && d.daten.texte.anreise && (
        <div className="card">
          <h2>{L(d.daten.texte.anreise, "titel")}</h2>
          <div style={{ marginTop: 10 }}><Absaetze text={L(d.daten.texte.anreise, "text")} /></div>
          <div className="row" style={{ marginTop: 8 }}>
            <a className="btn btn-soft btn-sm" href="https://www.sbb.ch/de?stops=Filzbach" target="_blank" rel="noreferrer">SBB</a>
            <a className="btn btn-soft btn-sm" href="https://www.google.com/maps/search/?api=1&query=Sportzentrum+Kerenzerberg+Filzbach" target="_blank" rel="noreferrer">{t("Karte", "Map")}</a>
          </div>
        </div>
      )}
    </Page>
  );
}

function Kontakt({ k, L }: { k: Row; L: (r: Row, k: string) => string }) {
  const { t } = useApp();
  return (
    <div className="card kontakt">
      <div className="avatar avatar-sm">{k.name.slice(0, 1)}</div>
      <div style={{ flex: 1 }}>
        <b>{k.name}</b><br /><small>{L(k, "funktion")}</small>
        {L(k, "erreichbar") && <div style={{ fontSize: 14, marginTop: 4 }}>{L(k, "erreichbar")}</div>}
        {L(k, "erkennbar") && <div style={{ fontSize: 14 }}>{t("Erkennbar an:", "Look for:")} {L(k, "erkennbar")}</div>}
        <div className="kontakt-actions">
          {k.telefon && <a className="btn btn-primary btn-sm" href={`tel:${k.telefon.replace(/\s/g, "")}`}>{t("Anrufen", "Call")}</a>}
          {k.telefon && <a className="btn btn-ghost btn-sm" href={`sms:${k.telefon.replace(/\s/g, "")}`}>SMS</a>}
          {k.email && <a className="btn btn-ghost btn-sm" href={`mailto:${k.email}`}>{t("Mail", "Email")}</a>}
        </div>
      </div>
    </div>
  );
}
