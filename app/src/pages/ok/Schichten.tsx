import { db, q, type Row } from "../../lib/supabase";
import { tag, von_bis } from "../../lib/format";
import { AUFGABE, lbl, optionen } from "../../lib/labels";
import { Badge, Hinweis, Page, useLaden } from "../../components/ui";
import Crud from "../../components/Crud";
import { useEvent } from "../../lib/event";

export default function Schichten() {
  const ev = useEvent();
  const zweiStundenVorher = new Date(Date.parse(ev.beginn) - 2 * 3600e3).toISOString();
  const d = useLaden(async () => {
    const [ressourcen, captains, belegung, bereitschaft] = await Promise.all([
      q<Row[]>(db.from("ressource").select("id, name").order("name")),
      q<Row[]>(db.from("rolle_zuordnung").select("person:person_id(id, vorname, nachname)").in("rolle", ["captain", "ok"])).catch(() => [] as Row[]),
      q<Row[]>(db.from("schicht_belegung").select("*")),
      q<Row[]>(db.from("crew_bereitschaft").select("antwort")).catch(() => [] as Row[]),
    ]);
    const cap = new Map(captains.map((c) => c.person).filter(Boolean).map((p: Row) => [p.id, p]));
    return { ressourcen, captains: [...cap.values()], belegung: new Map(belegung.map((b) => [b.schicht_id, Number(b.belegt)])), bereitschaft };
  });
  const ja = d.daten?.bereitschaft.filter((b) => b.antwort === "ja").length ?? 0;
  const vielleicht = d.daten?.bereitschaft.filter((b) => b.antwort === "vielleicht").length ?? 0;

  return (
    <Page title="Crew-Schichten" wide>
      <Hinweis>Aus dem Pre-Check-in: {ja} Personen helfen sicher mit, {vielleicht} vielleicht. Offene Schichten sehen alle mit Crew-Rolle unter «Crew» und buchen sie selbst.
        Captains bestätigen den Einsatz; dann gibt es die Credits automatisch.</Hinweis>
      {d.daten && (
        <Crud table="schicht" order="start" neu={{ aufgabe: "check_in", benoetigt: 4, start: zweiStundenVorher, ende: ev.beginn }}
          felder={[
            { key: "aufgabe", label: "Aufgabe", typ: "select", pflicht: true, options: optionen(AUFGABE) },
            { key: "start", label: "Beginn", typ: "datetime", pflicht: true }, { key: "ende", label: "Ende", typ: "datetime", pflicht: true },
            { key: "benoetigt", label: "Benötigte Personen", typ: "number", pflicht: true },
            { key: "ort_ressource_id", label: "Ort", typ: "select", options: d.daten.ressourcen.map((r) => ({ value: r.id, label: r.name })) },
            { key: "captain_id", label: "Captain", typ: "select", options: d.daten.captains.map((p) => ({ value: p.id, label: `${p.vorname} ${p.nachname}` })) },
            { key: "briefing_text", label: "Briefing", typ: "textarea", hint: "Sieht die Crew in der App" }]}
          zeile={(s) => {
            const b = d.daten!.belegung.get(s.id) ?? 0;
            return <div className="row-between"><span><b>{lbl(AUFGABE, s.aufgabe)}</b><br /><small>{tag(s.start)} {von_bis(s.start, s.ende)}</small></span>
              <Badge tone={b >= s.benoetigt ? "ok" : "warn"}>{b}/{s.benoetigt}</Badge></div>;
          }} />
      )}
    </Page>
  );
}
