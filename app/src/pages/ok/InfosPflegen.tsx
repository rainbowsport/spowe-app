import { useState } from "react";
import { ROLLE, optionen } from "../../lib/labels";
import { tagZeit } from "../../lib/format";
import { Badge, Hinweis, Page, Segment } from "../../components/ui";
import Crud from "../../components/Crud";

const ROLLEN = optionen(ROLLE).filter((o) => o.value !== "admin");

export default function InfosPflegen() {
  const [tab, setTab] = useState("ankuendigung");
  return (
    <Page title="Infos pflegen" wide>
      <Segment value={tab} onChange={setTab} options={[
        { value: "ankuendigung", label: "Neuigkeiten" }, { value: "faq", label: "FAQ" }, { value: "kontakt", label: "Kontakte" },
        { value: "text", label: "Texte" }, { value: "gruppen", label: "WhatsApp" }]} />

      {tab === "ankuendigung" && <>
        <Hinweis>Erscheint auf dem Startscreen aller Teilnehmenden, solange sie gültig ist. Höhere Priorität steht oben.</Hinweis>
        <Crud table="ankuendigung" order="gueltig_ab" ascending={false} neu={{ prioritaet: 0, gueltig_ab: new Date().toISOString() }}
          felder={[
            { key: "titel_de", label: "Titel", pflicht: true }, { key: "text_de", label: "Text", typ: "textarea" },
            { key: "titel_en", label: "Titel Englisch" }, { key: "text_en", label: "Text Englisch", typ: "textarea" },
            { key: "gueltig_ab", label: "Sichtbar ab", typ: "datetime", pflicht: true }, { key: "gueltig_bis", label: "Sichtbar bis", typ: "datetime" },
            { key: "prioritaet", label: "Priorität", typ: "number" }]}
          zeile={(r) => <><b>{r.titel_de}</b><br /><small>{tagZeit(r.gueltig_ab)}{r.gueltig_bis ? ` – ${tagZeit(r.gueltig_bis)}` : ""}</small></>} />
      </>}

      {tab === "faq" && (
        <Crud table="info_faq" order="reihenfolge" neu={{ kategorie: "allgemein", aktiv: true, oeffentlich: false, reihenfolge: 100 }}
          felder={[
            { key: "frage_de", label: "Frage", pflicht: true }, { key: "antwort_de", label: "Antwort", typ: "textarea", pflicht: true },
            { key: "frage_en", label: "Frage Englisch" }, { key: "antwort_en", label: "Antwort Englisch", typ: "textarea" },
            { key: "kategorie", label: "Kategorie", typ: "select", pflicht: true, options: ["allgemein", "anreise", "zimmer", "programm", "essen", "app", "awareness"].map((x) => ({ value: x, label: x })) },
            { key: "reihenfolge", label: "Reihenfolge", typ: "number" },
            { key: "oeffentlich", label: "Auch ohne Login sichtbar", typ: "bool", hint: "Auf der Login-Seite" },
            { key: "aktiv", label: "Aktiv", typ: "bool" }]}
          zeile={(r) => <div className="row-between"><span><b>{r.frage_de}</b><br /><small>{r.kategorie}{r.frage_en ? "" : " · ohne Englisch"}</small></span>
            <span className="row">{r.oeffentlich && <Badge>öffentlich</Badge>}{!r.aktiv && <Badge tone="warn">inaktiv</Badge>}</span></div>} />
      )}

      {tab === "kontakt" && <>
        <Hinweis>OK- und Awareness-Kontakte sind als Platzhalter angelegt und inaktiv. Namen, Diensthandy und «erkennbar an» erfassen, dann aktivieren.
          Nur Nummern erfassen, die öffentlich sein dürfen.</Hinweis>
        <Crud table="info_kontakt" order="reihenfolge" neu={{ gruppe: "ok", aktiv: true, reihenfolge: 10 }}
          felder={[
            { key: "gruppe", label: "Gruppe", typ: "select", pflicht: true, options: [{ value: "allgemein", label: "Allgemein" }, { value: "ok", label: "OK" }, { value: "awareness", label: "Awareness" }, { value: "notfall", label: "Notfall" }] },
            { key: "name", label: "Name", pflicht: true }, { key: "funktion_de", label: "Funktion" }, { key: "funktion_en", label: "Funktion Englisch" },
            { key: "telefon", label: "Telefon (Diensthandy)" }, { key: "email", label: "E-Mail" },
            { key: "erreichbar_de", label: "Erreichbar", hint: "z. B. Fr 16–02, Sa 08–02 Uhr" }, { key: "erreichbar_en", label: "Erreichbar Englisch" },
            { key: "erkennbar_de", label: "Erkennbar an", hint: "z. B. lila Lanyard" }, { key: "erkennbar_en", label: "Erkennbar an (Englisch)" },
            { key: "nur_fuer_rollen", label: "Nur sichtbar für", typ: "multi", options: ROLLEN, hint: "Leer = für alle" },
            { key: "reihenfolge", label: "Reihenfolge", typ: "number" }, { key: "aktiv", label: "Aktiv", typ: "bool" }]}
          zeile={(r) => <div className="row-between"><span><b>{r.name}</b><br /><small>{r.gruppe} · {r.funktion_de}{r.telefon ? ` · ${r.telefon}` : ""}</small></span>
            {!r.aktiv && <Badge tone="warn">inaktiv</Badge>}</div>} />
      </>}

      {tab === "text" && (
        <Crud table="info_text" pk="code" order="code"
          felder={[
            { key: "code", label: "Bereich", typ: "select", pflicht: true, options: ["awareness", "verhaltenskodex", "notfall", "anreise"].map((x) => ({ value: x, label: x })) },
            { key: "titel_de", label: "Titel", pflicht: true }, { key: "text_de", label: "Text", typ: "textarea", pflicht: true },
            { key: "titel_en", label: "Titel Englisch" }, { key: "text_en", label: "Text Englisch", typ: "textarea" }]}
          zeile={(r) => <><b>{r.titel_de}</b><br /><small>{r.code}</small></>} />
      )}

      {tab === "gruppen" && <>
        <Hinweis>Einladungslinks der WhatsApp-Gruppen. Jede Person sieht nur die Gruppen ihrer Rollen (Infos → Kontakt).</Hinweis>
        <Crud table="gruppenlink" order="reihenfolge" neu={{ reihenfolge: 10, fuer_rollen: ["gast", "talent", "professional_talent", "extended_crew", "ok"] }}
          felder={[
            { key: "name", label: "Name", pflicht: true }, { key: "url", label: "Link", pflicht: true, hint: "https://chat.whatsapp.com/…" },
            { key: "fuer_rollen", label: "Sichtbar für", typ: "multi", options: ROLLEN, pflicht: true },
            { key: "reihenfolge", label: "Reihenfolge", typ: "number" }]}
          zeile={(r) => <><b>{r.name}</b><br /><small>{(r.fuer_rollen ?? []).join(", ")}</small></>} />
      </>}
    </Page>
  );
}
