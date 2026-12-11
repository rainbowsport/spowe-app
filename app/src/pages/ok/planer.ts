// Automatischer Stundenplan-Vorschlag («Software-gestützte Anordnung»)
//
// Verteilt alle bestätigten/abgestimmten Angebote mit offenen Wiederholungen auf freie Räume.
// Harte Regeln: Raum frei (inkl. Aufbau und 10 Min. Wechselzeit), Öffnungszeit, Talent verfügbar
// und nicht doppelt, keine Essenszeiten/Sperren, Kapazität des Raums.
// Weiche Regeln: Raumwunsch, Wiederholungen auf verschiedene Tage, gleiche Erlebniswelt nicht parallel.
// Das Ergebnis ist nur ein Vorschlag; das Programme-Team übernimmt einzelne oder alle Termine.

import type { Row } from "../../lib/supabase";
import { lokalZuIso } from "../../lib/format";
import { EVENT_STANDARD, eventTage, uhrzeit, type EventDaten } from "../../lib/event";

export interface Vorschlag { angebot: Row; start: string; ende: string; ressource: Row; grund: string }

const MIN = 60e3;
const WECHSEL = 10 * MIN;

// Standard-Öffnungszeiten (wie im Konzept), falls für einen Raum keine erfasst sind – aus Beginn/Ende des Events:
// erster Tag ab Beginn + 30 Min. bis 22:00, mittlere Tage 08:00–22:00, letzter Tag 08:00 bis Ende.
// Hallenbad: erster Tag 19:00–21:00, sonst bis 21:00.
export function standardOeffnung(ev: EventDaten, bad = false): { von: string; bis: string }[] {
  const tage = eventTage(ev);
  const start = new Date(Date.parse(ev.beginn) + 30 * MIN).toISOString();
  const abend = bad ? "21:00" : "22:00";
  return tage.map((t, i) => {
    const erster = i === 0, letzter = i === tage.length - 1;
    let von = erster ? uhrzeit(start) : "08:00";
    if (erster && bad && von < "19:00") von = "19:00";
    let bis = letzter ? uhrzeit(ev.ende) : abend;
    if (letzter && !erster && bis > abend) bis = abend;
    return { von: `${t}T${von}`, bis: `${t}T${bis}` };
  }).filter((o) => o.von < o.bis);
}

const WUNSCH: [RegExp, string][] = [
  [/theorie|seminar|vortrag|talk|raum\b/i, "theorie"], [/bad|schwimm|pool|wasser/i, "bad"],
  [/kletter/i, "kletterwand"], [/outdoor|draussen|wiese|platz|aussen/i, "outdoor"], [/halle|turn|matte/i, "halle"],
];

function passendeTypen(a: Row): string[] {
  const text = `${a.raumwunsch ?? ""} ${a.titel_de ?? ""}`;
  const treffer = WUNSCH.filter(([re]) => re.test(text)).map(([, typ]) => typ);
  if (treffer.length) return treffer;
  if (a.format === "talk" || a.erlebniswelt === "learn") return ["theorie"];
  if (a.format === "outdoor" || a.erlebniswelt === "explore") return ["outdoor", "halle"];
  return ["halle"];
}

type Band = [number, number];
const ueberlappt = (a: Band, b: Band) => a[0] < b[1] && b[0] < a[1];

export function planeVorschlag({ angebote, termine, ressourcen, oeffnungen, verfuegbarkeit, mahlzeiten, ev = EVENT_STANDARD }:
  { angebote: Row[]; termine: Row[]; ressourcen: Row[]; oeffnungen: Row[]; verfuegbarkeit: Row[]; mahlzeiten: Row[]; ev?: EventDaten }): Vorschlag[] {
  const aktiv = termine.filter((t) => !["abgesagt", "ersetzt"].includes(t.status));

  // Belegung pro Raum und pro Talent
  const raum = new Map<string, Band[]>();
  const talent = new Map<string, Band[]>();
  const welt = new Map<string, Band[]>();
  const sperren: Band[] = mahlzeiten.map((m) => [Date.parse(m.start), Date.parse(m.ende)]);
  const merke = (m: Map<string, Band[]>, k: string, b: Band) => m.set(k, [...(m.get(k) ?? []), b]);

  for (const t of aktiv) {
    const b: Band = [Date.parse(t.start), Date.parse(t.ende)];
    if (t.typ === "sperre" && !t.ressource_id) sperren.push(b);
    if (t.ressource_id) merke(raum, t.ressource_id, [b[0] - (t.angebot?.aufbau_min ?? 0) * MIN, b[1] + WECHSEL]);
    for (const tt of t.termin_talent ?? []) merke(talent, tt.person_id, b);
    if (t.angebot?.erlebniswelt) merke(welt, t.angebot.erlebniswelt, b);
  }

  const offenFuer = (r: Row): Band[] => {
    const eigene = oeffnungen.filter((o) => o.ressource_id === r.id).map((o) => [Date.parse(o.von), Date.parse(o.bis)] as Band);
    if (eigene.length) return eigene;
    return standardOeffnung(ev, r.typ === "bad").map((o) => [Date.parse(lokalZuIso(o.von)!), Date.parse(lokalZuIso(o.bis)!)] as Band);
  };

  const geplant = new Map<string, number>();
  for (const t of aktiv) if (t.angebot_id) geplant.set(t.angebot_id, (geplant.get(t.angebot_id) ?? 0) + 1);

  // Schwierigste zuerst: viele Wiederholungen, eingeschränkte Verfügbarkeit, spezielle Räume
  const kandidaten = angebote
    .filter((a) => ["bestaetigt", "abgestimmt"].includes(a.status))
    .map((a) => ({ a, offen: (a.wiederholungen_gewuenscht ?? 1) - (geplant.get(a.id) ?? 0) }))
    .filter((x) => x.offen > 0)
    .sort((x, y) => {
      const vx = verfuegbarkeit.filter((v) => v.person_id === x.a.eingereicht_von).length ? 0 : 1;
      const vy = verfuegbarkeit.filter((v) => v.person_id === y.a.eingereicht_von).length ? 0 : 1;
      return vx - vy || y.offen - x.offen || (y.a.dauer_min ?? 50) - (x.a.dauer_min ?? 50);
    });

  const vorschlaege: Vorschlag[] = [];
  const tagVon = (ms: number) => new Date(ms).toISOString().slice(0, 10);

  for (const { a, offen } of kandidaten) {
    const typen = passendeTypen(a);
    const raeume = ressourcen
      .filter((r) => typen.includes(r.typ) && (!a.max_tn || !r.kapazitaet_personen || r.kapazitaet_personen >= a.max_tn))
      .sort((x, y) => typen.indexOf(x.typ) - typen.indexOf(y.typ));
    const dauer = (a.dauer_min ?? 50) * MIN;
    const aufbau = (a.aufbau_min ?? 0) * MIN;
    const tal = a.eingereicht_von as string | null;
    const verf = verfuegbarkeit.filter((v) => v.person_id === tal).map((v) => [Date.parse(v.von), Date.parse(v.bis)] as Band);
    const benutzteTage = new Set(vorschlaege.filter((v) => v.angebot.id === a.id).map((v) => tagVon(Date.parse(v.start))));

    for (let i = 0; i < offen; i++) {
      let bester: { r: Row; s: number; punkte: number } | null = null;
      for (const r of raeume) {
        for (const [ov, ob] of offenFuer(r)) {
          const viertel = 15 * MIN;
          for (let s = Math.ceil((ov + aufbau) / viertel) * viertel; s + dauer <= ob; s += viertel) {
            const band: Band = [s, s + dauer];
            if (sperren.some((x) => ueberlappt(x, band))) continue;
            if ((raum.get(r.id) ?? []).some((x) => ueberlappt(x, [s - aufbau, s + dauer + WECHSEL]))) continue;
            if (tal && (talent.get(tal) ?? []).some((x) => ueberlappt(x, [s - 15 * MIN, s + dauer + 15 * MIN]))) continue;
            if (verf.length && !verf.some(([v, b]) => v <= s && b >= s + dauer)) continue;
            // Punkte: anderer Tag als frühere Wiederholung, keine parallele gleiche Erlebniswelt, volle halbe Stunde
            let punkte = 0;
            if (benutzteTage.has(tagVon(s))) punkte -= 50;
            punkte -= (welt.get(a.erlebniswelt) ?? []).filter((x) => ueberlappt(x, band)).length * 15;
            if (new Date(s).getUTCMinutes() % 30 === 0) punkte += 3;
            punkte -= typen.indexOf(r.typ) * 5;
            punkte -= (s - ov) / (6 * 3600e3);   // eher früh im Zeitfenster, Räume kompakt füllen
            if (!bester || punkte > bester.punkte) bester = { r, s, punkte };
          }
        }
      }
      if (!bester) break;
      const band: Band = [bester.s, bester.s + dauer];
      merke(raum, bester.r.id, [bester.s - aufbau, band[1] + WECHSEL]);
      if (tal) merke(talent, tal, band);
      merke(welt, a.erlebniswelt, band);
      benutzteTage.add(tagVon(bester.s));
      vorschlaege.push({
        angebot: a, ressource: bester.r, start: new Date(band[0]).toISOString(), ende: new Date(band[1]).toISOString(),
        grund: `${bester.r.typ}${a.raumwunsch ? ` (Wunsch: ${a.raumwunsch})` : ""}`,
      });
    }
  }
  return vorschlaege.sort((x, y) => x.start.localeCompare(y.start));
}
