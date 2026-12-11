import { useState } from "react";
import { db, q, type Row } from "../../lib/supabase";
import { useApp } from "../../lib/session";
import { tagZeit } from "../../lib/format";
import { useEvent, useEventNeuLaden, zeitraumKurz, uhrzeit } from "../../lib/event";
import { ROLLE, optionen } from "../../lib/labels";
import { Badge, Btn, Hinweis, Page, Segment, toast, useAktion, useLaden } from "../../components/ui";
import { rpc } from "../../lib/supabase";
import Crud from "../../components/Crud";

export default function Einstellungen() {
  const { hat } = useApp();
  const ev = useEvent();
  const evNeu = useEventNeuLaden();
  const a = useAktion();
  async function tageAnlegen() {
    let r: Record<string, number> = {};
    if (await a.los(async () => { r = await rpc("event_tage_anlegen"); })) {
      toast(`${r.naechte_neu} Nächte und ${r.mahlzeiten_neu} Mahlzeiten neu angelegt`);
      if (r.naechte_ausserhalb || r.mahlzeiten_ausserhalb)
        alert(`Achtung: ${r.naechte_ausserhalb} Nächte und ${r.mahlzeiten_ausserhalb} Mahlzeiten liegen ausserhalb des Events (z. B. vom Vorjahr). Bitte prüfen und bei Bedarf löschen.`);
    }
  }
  const tabs = [
    hat("ok") && { value: "app", label: "App" },
    hat("programme") && { value: "phasen", label: "Buchungsphasen" },
    hat("programme") && { value: "raeume", label: "Räume" },
    hat("programme") && { value: "oeffnung", label: "Öffnungszeiten" },
    hat("programme") && { value: "sportarten", label: "Sportarten" },
    hat("ok") && { value: "kategorien", label: "Ticketkategorien" },
    hat("hospitality") && { value: "items", label: "Check-in-Material" },
    hat("ok") && { value: "fragen", label: "Profil-Fragen" },
  ].filter(Boolean) as { value: string; label: string }[];
  const [tab, setTab] = useState(tabs[0]?.value ?? "app");
  const hilf = useLaden(async () => {
    const [ressourcen, termine, optionen_] = await Promise.all([
      q<Row[]>(db.from("ressource").select("id, name").order("name")),
      q<Row[]>(db.from("termin").select("id, start, angebot:angebot_id(titel_de)").eq("typ", "programm").order("start")).catch(() => [] as Row[]),
      q<Row[]>(db.from("mahlzeit_option").select("id, name_de, mahlzeit:mahlzeit_id(tag, art)")),
    ]);
    return { ressourcen, termine, optionen: optionen_ };
  });

  return (
    <Page title="Einstellungen" wide>
      <Segment value={tab} onChange={setTab} options={tabs} />

      {tab === "app" && <>
        <div className="card" style={{ marginBottom: 12 }}>
          <div className="row-between">
            <div>
              <h3>{ev.titel}</h3>
              <div>{zeitraumKurz(ev)} · {uhrzeit(ev.beginn)} bis {uhrzeit(ev.ende)}</div>
              <small>{ev.ort}</small>
            </div>
            <Badge tone={ev.aus_eventfrog ? "ok" : "warn"}>{ev.aus_eventfrog ? "aus Eventfrog" : "von Hand"}</Badge>
          </div>
          <small style={{ display: "block", marginTop: 8 }}>
            {ev.aus_eventfrog
              ? <>Der Sync übernimmt Titel, Beginn, Ende und Ort alle 15 Minuten aus dem verbundenen Eventfrog-Event{ev.aktualisiert ? ` (zuletzt ${tagZeit(ev.aktualisiert)})` : " (noch nie)"}.
                  Von Hand pflegen: unten «event_aus_eventfrog» auf «nein» setzen und die Werte «event_…» ändern.</>
              : <>Werte unten unter «event_…» ändern. Für den Abgleich mit Eventfrog «event_aus_eventfrog» auf «ja» setzen.</>}
          </small>
          <div className="row" style={{ marginTop: 10 }}>
            <Btn small variant="soft" onClick={tageAnlegen} disabled={a.laeuft}>Nächte und Mahlzeiten anlegen</Btn>
            <Btn small variant="ghost" onClick={evNeu}>Neu laden</Btn>
          </div>
          <small style={{ display: "block", marginTop: 6 }} className="muted">
            Legt für jeden Tag zwischen Beginn und Ende fehlende Nächte und Mahlzeiten an (Frühstück 06:45, Mittag 12:15, Abend 18:15; danach anpassbar). Bestehendes bleibt.
          </small>
        </div>
        <Hinweis>Fristen und Schalter. Zeiten mit Zeitzone eingeben, z. B. {new Date(ev.beginn).toISOString().slice(0, 10)} 12:00+02.</Hinweis>
        <Crud table="app_einstellung" pk="schluessel" order="schluessel"
          felder={[{ key: "schluessel", label: "Schlüssel", pflicht: true }, { key: "wert", label: "Wert", pflicht: true }, { key: "bemerkung", label: "Bemerkung", typ: "textarea" }]}
          zeile={(r) => <div className="row-between"><span><b>{r.schluessel}</b><br /><small>{r.bemerkung}</small></span><Badge tone="accent">{r.wert}</Badge></div>} />
      </>}

      {tab === "phasen" && <>
        <Hinweis>Zum Beispiel: «erstbuchung» mit max. 3 Buchungen pro Person, danach «frei» ohne Limit, am Weekend «live» mit kurzer Nachrückfrist.
          Beim Start einer Phase gehen automatisch Mails an alle mit Ticket.</Hinweis>
        <Crud table="buchungsphase" order="von" neu={{ aktiv: true, nachrueck_frist: "02:00:00" }}
          felder={[
            { key: "name", label: "Name", pflicht: true, hint: "erstbuchung, frei, live" },
            { key: "von", label: "Von", typ: "datetime", pflicht: true }, { key: "bis", label: "Bis", typ: "datetime", pflicht: true },
            { key: "max_buchungen_pro_person", label: "Max. Buchungen pro Person", typ: "number", hint: "Leer = unbegrenzt" },
            { key: "nachrueck_frist", label: "Frist zum Annehmen eines frei gewordenen Platzes", hint: "z. B. 02:00:00 oder 00:20:00" },
            { key: "aktiv", label: "Aktiv", typ: "bool" }]}
          zeile={(r) => <div className="row-between"><span><b>{r.name}</b><br /><small>{tagZeit(r.von)} – {tagZeit(r.bis)} · Frist {r.nachrueck_frist}</small></span>
            <Badge>{r.max_buchungen_pro_person ? `max. ${r.max_buchungen_pro_person}` : "unbegrenzt"}</Badge></div>} />
      </>}

      {tab === "raeume" && (
        <Crud table="ressource" order="name" neu={{ typ: "halle" }}
          felder={[
            { key: "name", label: "Name", pflicht: true },
            { key: "typ", label: "Typ", typ: "select", pflicht: true, options: ["halle", "theorie", "kletterwand", "bad", "outdoor", "restaurant", "party"].map((x) => ({ value: x, label: x })) },
            { key: "kapazitaet_personen", label: "Kapazität Personen", typ: "number" }, { key: "boden", label: "Boden" },
            { key: "laerm", label: "Laute Angebote ok", typ: "bool" }, { key: "barrierefrei", label: "Barrierefrei", typ: "bool" },
            { key: "teil_von_id", label: "Teil von (kombinierte Halle)", typ: "select", options: (hilf.daten?.ressourcen ?? []).map((r) => ({ value: r.id, label: r.name })) }]}
          zeile={(r) => <div className="row-between"><b>{r.name}</b><small>{r.typ}{r.kapazitaet_personen ? ` · ${r.kapazitaet_personen} P.` : ""}</small></div>} />
      )}

      {tab === "oeffnung" && <>
        <Hinweis>Ohne Eintrag gelten die Zeiten aus dem Konzept: Hallen Fr 16:30–22, Sa 08–22, So 08–16 Uhr; Hallenbad Fr 19–21, Sa 08–21, So 08–16 Uhr.</Hinweis>
        <Crud table="ressource_oeffnung" order="von" select="*, ressource:ressource_id(name)"
          felder={[
            { key: "ressource_id", label: "Raum", typ: "select", pflicht: true, options: (hilf.daten?.ressourcen ?? []).map((r) => ({ value: r.id, label: r.name })) },
            { key: "von", label: "Von", typ: "datetime", pflicht: true }, { key: "bis", label: "Bis", typ: "datetime", pflicht: true }]}
          zeile={(r) => <><b>{r.ressource?.name}</b> <small>{tagZeit(r.von)} – {tagZeit(r.bis)}</small></>} />
      </>}

      {tab === "sportarten" && (
        <Crud table="sportart" order="name_de" neu={{ status: "bewaehrt", ist_rsz_gruppe: true }}
          felder={[
            { key: "name_de", label: "Name", pflicht: true }, { key: "name_en", label: "Name Englisch", pflicht: true },
            { key: "ist_rsz_gruppe", label: "Gruppe von Rainbow Sport Zürich", typ: "bool", hint: "Erscheint im Pre-Check-in als Interesse" },
            { key: "status", label: "Status", typ: "select", options: [{ value: "bewaehrt", label: "bewährt" }, { value: "neu", label: "neu" }, { value: "potenziell", label: "potenziell" }] }]}
          zeile={(r) => <div className="row-between"><b>{r.name_de}</b><small>{r.ist_rsz_gruppe ? "RSZ-Gruppe" : ""} {r.status}</small></div>} />
      )}

      {tab === "kategorien" && <>
        <Hinweis>Jede Ticketkategorie in Eventfrog braucht hier eine Zeile mit ihrer Eventfrog-ID (Sync mit ?modus=kategorien zeigt sie an).
          Neue Kategorien (z. B. Essens-Upgrade) als «zusatz» mit Mahlzeit-Option anlegen.</Hinweis>
        <Crud table="ticket_kategorie_def" order="name" neu={{ art: "zusatz", mit_uebernachtung: false, aktiv: true, gueltig_von: ev.beginn, gueltig_bis: ev.ende }}
          felder={[
            { key: "name", label: "Name", pflicht: true }, { key: "eventfrog_kategorie_id", label: "Eventfrog-ID" },
            { key: "art", label: "Art", typ: "select", pflicht: true, options: [{ value: "teilnahme", label: "Teilnahme" }, { value: "zusatz", label: "Zusatz" }] },
            { key: "rolle", label: "Rolle (nur Teilnahme)", typ: "select", options: optionen(ROLLE).filter((o) => o.value !== "admin") },
            { key: "mit_uebernachtung", label: "Mit Übernachtung", typ: "bool" },
            { key: "zimmer_kategorie", label: "Zimmerkategorie", typ: "select", options: ["standard", "comfort", "hotel", "einzel"].map((x) => ({ value: x, label: x })) },
            { key: "zimmer_exklusiv", label: "Zimmer allein", typ: "bool" },
            { key: "termin_id", label: "Zusatz bucht Termin (z. B. BLS-Kurs)", typ: "select", options: (hilf.daten?.termine ?? []).map((t) => ({ value: t.id, label: `${tagZeit(t.start)} ${t.angebot?.titel_de ?? ""}` })) },
            { key: "mahlzeit_option_id", label: "Zusatz wählt Mahlzeit-Option (Upgrade)", typ: "select", options: (hilf.daten?.optionen ?? []).map((o) => ({ value: o.id, label: `${o.mahlzeit?.tag} ${o.mahlzeit?.art}: ${o.name_de}` })) },
            { key: "gueltig_von", label: "Gültig von", typ: "datetime", pflicht: true }, { key: "gueltig_bis", label: "Gültig bis", typ: "datetime", pflicht: true },
            { key: "aktiv", label: "Aktiv", typ: "bool" }]}
          zeile={(r) => <div className="row-between"><span><b>{r.name}</b><br /><small>{r.art}{r.rolle ? ` · ${r.rolle}` : ""}{r.zimmer_kategorie ? ` · ${r.zimmer_kategorie}` : ""}</small></span>
            {r.eventfrog_kategorie_id ? <Badge tone="ok">ID {r.eventfrog_kategorie_id}</Badge> : <Badge tone="warn">ohne Eventfrog-ID</Badge>}</div>} />
      </>}

      {tab === "items" && (
        <Crud table="checkin_item" pk="code" order="name"
          felder={[{ key: "code", label: "Code", pflicht: true, hint: "z. B. schluessel, badge, welcome_kit, crew_shirt" }, { key: "name", label: "Name", pflicht: true },
            { key: "gilt_fuer_rolle", label: "Nur für Rolle", typ: "select", options: optionen(ROLLE).filter((o) => o.value !== "admin") }]}
          zeile={(r) => <div className="row-between"><b>{r.name}</b><small>{r.gilt_fuer_rolle ?? "alle"}</small></div>} />
      )}

      {tab === "fragen" && (
        <Crud table="social_frage" pk="code" order="reihenfolge" neu={{ aktiv: true, reihenfolge: 100 }}
          felder={[{ key: "code", label: "Code", pflicht: true }, { key: "text_de", label: "Frage", pflicht: true }, { key: "text_en", label: "Frage Englisch", pflicht: true },
            { key: "reihenfolge", label: "Reihenfolge", typ: "number" }, { key: "aktiv", label: "Aktiv", typ: "bool" }]}
          zeile={(r) => <div className="row-between"><b>{r.text_de}</b>{!r.aktiv && <Badge tone="warn">inaktiv</Badge>}</div>} />
      )}
    </Page>
  );
}
