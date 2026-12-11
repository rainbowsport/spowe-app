// Supabase Edge Function «eventfrog-sync»
//
// Holt alle Ticket-Transaktionen eines Events aus der Eventfrog Organizer API und übergibt
// jedes Ticket an die Datenbankfunktion ordne_ticket_zu(). Läuft alle 15 Minuten per Cron
// und kann vom OK manuell ausgelöst werden.
//
// Secrets (supabase secrets set …):
//   EVENTFROG_API_KEY    Key vom Typ «Organizer API: Read»
//   EVENTFROG_EVENT_ID   ID des verbundenen Events (aus ?modus=events)
//   SYNC_SECRET          langer Zufallswert; muss im Header x-sync-secret mitkommen
// SUPABASE_URL und SUPABASE_SERVICE_ROLE_KEY stellt Supabase automatisch bereit.
//
// Modi (Query-Parameter ?modus=…):
//   sync        (Standard) Tickets abgleichen
//   events      eigene Events mit ID und Titel auflisten → EVENTFROG_EVENT_ID finden
//   event       Stammdaten des verbundenen Events (Titel, Beginn, Ende, Ort), NICHT gespeichert
//   kategorien  Ticketkategorien mit ID und Titel → in ticket_kategorie_def.eventfrog_kategorie_id eintragen
//   struktur    Aufbau einer Transaktion OHNE Inhalte + gefundene Fragetexte → Feldnamen prüfen
//   probe       erste 3 Tickets normalisiert, aber NICHT gespeichert (Personendaten maskiert)

import { createClient } from "npm:@supabase/supabase-js@2";
import { fragetexte, normalisiere, struktur, type FeldMapping, type Json } from "./normalize.ts";
import { eventStammdaten } from "./event.ts";

const API = "https://api.eventfrog.net/organizer/v1";
const PER_PAGE = 1000;

const env = (k: string) => {
  const v = Deno.env.get(k);
  if (!v) throw new Error(`Secret ${k} fehlt`);
  return v;
};

async function efGet(path: string, params: Record<string, string | number> = {}): Promise<Json> {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  for (let versuch = 1; versuch <= 3; versuch++) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${env("EVENTFROG_API_KEY")}`, Accept: "application/json" },
    });
    if (res.status === 429) {                       // Abfragelimit: kurz warten und nochmals
      await new Promise((r) => setTimeout(r, 2500 * versuch));
      continue;
    }
    if (!res.ok) throw new Error(`Eventfrog ${res.status} auf ${path}: ${(await res.text()).slice(0, 300)}`);
    return await res.json();
  }
  throw new Error(`Eventfrog: Abfragelimit auf ${path} auch nach 3 Versuchen`);
}

async function efAlle(path: string): Promise<Json[]> {
  const alle: Json[] = [];
  for (let page = 1; page < 100; page++) {
    const r = await efGet(path, { page, perPage: PER_PAGE });
    const daten = (r.data ?? r.events ?? []) as Json[];
    alle.push(...daten);
    const total = Number(r.totalNumberOfResources ?? alle.length);
    if (alle.length >= total || daten.length === 0) break;
  }
  return alle;
}

const titel = (o: Json) => {
  const li = o.localizedInfo as Json[] | undefined;
  return (li?.[0]?.title ?? (o.title as Json | undefined)?.de ?? o.title ?? o.name ?? "") as string;
};

const maske = (s: string | null) => (s ? s[0] + "•••" : s);

const antwort = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });

Deno.serve(async (req) => {
  // Zugriffsschutz: Cron und manueller Aufruf schicken das gemeinsame Secret mit
  if (req.headers.get("x-sync-secret") !== env("SYNC_SECRET")) return antwort({ fehler: "Nicht berechtigt" }, 401);

  const modus = new URL(req.url).searchParams.get("modus") ?? "sync";
  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

  try {
    if (modus === "events") {
      const events = await efAlle("/events");
      return antwort(events.map((e) => ({ id: e.id, titel: titel(e), beginn: e.beginDate ?? e.begin })));
    }

    const eventId = env("EVENTFROG_EVENT_ID");

    // Stammdaten des Events (Titel, Beginn, Ende, Ort) – werden in unserer DB gespeichert,
    // die App fragt Eventfrog nie live ab
    const ladeEvent = async () => {
      const r = await efGet(`/events/${eventId}`);
      const e = (r.data ?? r.event ?? r) as Json;
      return { roh_felder: Object.keys(e), stamm: eventStammdaten(e, titel) };
    };
    if (modus === "event") return antwort(await ladeEvent());

    if (modus === "kategorien") {
      const kat = await efAlle(`/events/${eventId}/ticketcategories`);
      return antwort(kat.map((k) => ({ eventfrog_kategorie_id: String(k.id), titel: titel(k) })));
    }

    const transaktionen = (await efAlle(`/events/${eventId}/tickettransactions`))
      .filter((t) => t.type !== "blocking");          // Reservationen/Sperren sind keine Verkäufe

    if (modus === "struktur") {
      const mitTickets = transaktionen.find((t) => Array.isArray(t.tickets) && (t.tickets as Json[]).length);
      return antwort({
        anzahl_transaktionen: transaktionen.length,
        transaktion_ohne_inhalte: mitTickets ? struktur(mitTickets) : null,
        gefundene_fragetexte: mitTickets ? fragetexte((mitTickets.tickets as Json[])[0]) : [],
      });
    }

    // Konfiguration aus der Datenbank
    const [{ data: mapping, error: e1 }, { data: optionen, error: e2 }, { data: kategorien, error: e3 }] =
      await Promise.all([
        db.from("eventfrog_feld_mapping").select("frage_enthaelt, ziel"),
        db.from("eventfrog_interesse_option").select("option_text"),
        db.from("ticket_kategorie_def").select("eventfrog_kategorie_id, art"),
      ]);
    if (e1 || e2 || e3) throw new Error((e1 ?? e2 ?? e3)!.message);
    const opt = (optionen ?? []).map((o) => o.option_text as string);
    const art = new Map((kategorien ?? []).map((k) => [String(k.eventfrog_kategorie_id), k.art as string]));

    // Alle Tickets normalisieren; Teilnahmen vor Zusätzen, damit Zusätze ihre Bestellung finden
    const tickets = transaktionen
      .flatMap((tx) => ((tx.tickets as Json[]) ?? []).map((t) => normalisiere(tx, t, mapping as FeldMapping[], opt)))
      .filter((t): t is NonNullable<typeof t> => t !== null)
      .sort((a, b) => (art.get(a.kategorie_id ?? "") === "zusatz" ? 1 : 0) - (art.get(b.kategorie_id ?? "") === "zusatz" ? 1 : 0));

    if (modus === "probe") {
      return antwort(tickets.slice(0, 3).map((t) => ({
        ...t, vorname: maske(t.vorname), nachname: maske(t.nachname), email: maske(t.email),
        allergien: t.allergien ? "(vorhanden)" : undefined, anmerkung: t.anmerkung ? "(vorhanden)" : undefined,
      })));
    }

    // Sync
    const { data: lauf, error: el } = await db.from("sync_lauf").insert({ quelle: "api" }).select("id").single();
    if (el) throw new Error(el.message);

    const zaehler: Record<string, number> = { neu: 0, aktualisiert: 0, storniert: 0, klaerung: 0 };
    const fehler: string[] = [];

    try {
      const { stamm } = await ladeEvent();
      const { error } = await db.rpc("event_stammdaten_setzen", { p: stamm });
      if (error) fehler.push(`Event-Stammdaten: ${error.message}`);
    } catch (e) {
      fehler.push(`Event-Stammdaten: ${(e as Error).message}`);   // Tickets trotzdem abgleichen
    }
    for (const t of tickets) {
      const { data, error } = await db.rpc("ordne_ticket_zu", { p_sync_lauf: lauf.id, p: t });
      if (error) fehler.push(`${t.ticket_nr}: ${error.message}`);
      else zaehler[data as string] = (zaehler[data as string] ?? 0) + 1;
    }

    await db.rpc("schliesse_sync_lauf", {
      p_lauf: lauf.id, p_neu: zaehler.neu, p_geaendert: zaehler.aktualisiert, p_storniert: zaehler.storniert,
      p_fehler: fehler.length ? fehler.slice(0, 50).join("\n") : null,
    });

    return antwort({ sync_lauf: lauf.id, tickets: tickets.length, ...zaehler, fehler: fehler.length });
  } catch (e) {
    return antwort({ fehler: (e as Error).message }, 500);
  }
});
