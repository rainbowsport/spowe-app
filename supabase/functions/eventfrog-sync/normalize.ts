// Eventfrog-Transaktion → normalisiertes Ticket-JSON für ordne_ticket_zu(p_sync_lauf, p).
//
// Bekannt aus der Organizer API (GET /organizer/v1/events/{id}/tickettransactions):
//   Antwort { data: Transaction[], totalNumberOfResources }, Paging über page/perPage
//   Transaction { id?, type ('blocking' = Reservation, kein Verkauf), orderDate, customer { city, zip, country, … },
//                 tickets: [{ categoryId, cancelled, … }] }
// Noch NICHT bekannt: genaue Namen der Ticket-, Personen- und Formularfelder.
// Darum sucht pick() mehrere übliche Namen ab, und Formularantworten werden über den
// Fragetext erkannt (Tabelle eventfrog_feld_mapping). Der Modus ?modus=struktur der
// Function zeigt die echte Struktur ohne Personendaten; danach die Feldlisten unten schärfen.

export type Json = Record<string, unknown>;

export interface FeldMapping {
  frage_enthaelt: string;
  ziel: "zimmer_wunsch" | "ernaehrung" | "allergien" | "pronomen" | "anzeigename" | "interessen" | "anmerkung" | "land";
}

export interface NormTicket {
  ticket_nr: string;
  order_id: string | null;
  kategorie_id: string | null;
  storniert: boolean;
  preis: number | null;
  bezahlt_am: string | null;
  vorname: string | null;
  nachname: string | null;
  email: string | null;
  rabattcode: string | null;
  zimmer_wunsch?: string;
  ernaehrung?: string;
  allergien?: string;
  pronomen?: string;
  anzeigename?: string;
  interessen?: string[];
  anmerkung?: string;
  land?: string;
}

const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** Ersten vorhandenen, nicht leeren Wert aus mehreren möglichen Feldnamen holen (auch verschachtelt, «a.b»). */
export function pick(obj: unknown, keys: string[]): unknown {
  if (!isObj(obj)) return undefined;
  for (const k of keys) {
    let cur: unknown = obj;
    for (const part of k.split(".")) cur = isObj(cur) ? cur[part] : undefined;
    if (cur !== undefined && cur !== null && cur !== "") return cur;
  }
  return undefined;
}

const str = (v: unknown): string | null =>
  v === undefined || v === null ? null : typeof v === "string" ? (v.trim() || null) : String(v);

/** Mehrsprachige Werte ({de: …, en: …}) auf einen Text reduzieren */
function text(v: unknown): string | null {
  if (isObj(v)) return str(v.de ?? v.en ?? Object.values(v)[0]);
  if (Array.isArray(v)) {
    const first = v[0];
    if (isObj(first) && ("title" in first || "text" in first)) return str(first.title ?? first.text);
  }
  return str(v);
}

/** «vegan.» → «vegan», «Vegetarisch» → «vegetarisch», «unspezifisch.» → «unspezifisch» */
export function normErnaehrung(v: string | null): string | undefined {
  if (!v) return undefined;
  const s = v.toLowerCase().replace(/[.\s]+$/g, "").trim();
  if (s.startsWith("vegan")) return "vegan";
  if (s.startsWith("vegetar")) return "vegetarisch";
  if (s.startsWith("unspez") || s.startsWith("alles") || s.startsWith("normal")) return "unspezifisch";
  return undefined;
}

/**
 * Interessen: Mehrfachauswahl kann als Array oder als zusammengesetzter Text kommen.
 * Optionen enthalten selbst Kommas («Yoga, Pilates, Stretching»), darum NICHT am Komma
 * trennen, sondern bekannte Optionen im Text suchen.
 */
export function normInteressen(v: unknown, bekannteOptionen: string[]): string[] | undefined {
  if (v === undefined || v === null || v === "") return undefined;
  if (Array.isArray(v)) {
    const out = v.map((x) => text(x)).filter((x): x is string => !!x);
    return out.length ? out : undefined;
  }
  const s = text(v);
  if (!s) return undefined;
  const gefunden = bekannteOptionen
    .filter((o) => s.toLowerCase().includes(o.toLowerCase()))
    // längere Optionen zuerst, damit «Volleyball» nicht doppelt in «Beachvolleyball» zählt
    .sort((a, b) => b.length - a.length)
    .filter((o, i, arr) => !arr.slice(0, i).some((x) => x.toLowerCase().includes(o.toLowerCase())));
  return gefunden.length ? gefunden : [s];
}

/**
 * Formularantworten eines Tickets finden: Eventfrog liefert sie vermutlich als Liste von
 * {Frage, Antwort}-Objekten. Wir suchen jede Liste im Ticket, deren Elemente einen fragenähnlichen
 * und einen antwortähnlichen Schlüssel haben.
 */
export function formularAntworten(ticket: Json): { frage: string; antwort: unknown }[] {
  const FRAGE = ["question", "label", "title", "name", "fieldName", "personalizationField", "field"];
  const ANTWORT = ["answer", "value", "values", "answers", "selectedOptions", "text"];
  const out: { frage: string; antwort: unknown }[] = [];

  const besuche = (v: unknown, tiefe: number) => {
    if (tiefe > 4) return;
    if (Array.isArray(v)) {
      for (const el of v) {
        if (isObj(el)) {
          const f = text(pick(el, FRAGE.flatMap((k) => [k, `${k}.de`, `${k}.title`])));
          const aKey = ANTWORT.find((k) => k in el);
          if (f && aKey) out.push({ frage: f, antwort: el[aKey] });
          else besuche(el, tiefe + 1);
        }
      }
    } else if (isObj(v)) {
      for (const val of Object.values(v)) besuche(val, tiefe + 1);
    }
  };
  besuche(ticket, 0);
  return out;
}

export function normalisiere(
  tx: Json,
  ticket: Json,
  mapping: FeldMapping[],
  bekannteOptionen: string[],
): NormTicket | null {
  const nr = str(pick(ticket, ["id", "ticketId", "ticketNumber", "code", "barcode", "uuid"]));
  if (!nr) return null;

  const person = pick(ticket, ["personalization", "personalisation", "holder", "attendee", "participant", "owner"]);
  const kunde = pick(tx, ["customer", "buyer"]);

  const t: NormTicket = {
    ticket_nr: nr,
    order_id: str(pick(tx, ["id", "transactionId", "orderId", "orderNumber"])),
    kategorie_id: str(pick(ticket, ["categoryId", "ticketCategoryId", "category.id"])),
    storniert: Boolean(pick(ticket, ["cancelled", "canceled"]) ?? pick(tx, ["cancelled", "canceled"]) ?? false),
    preis: (() => {
      const p = pick(ticket, ["price", "amount", "price.amount", "totalPrice"]);
      const n = typeof p === "number" ? p : p ? Number(p) : NaN;
      return Number.isFinite(n) ? n : null;
    })(),
    bezahlt_am: str(pick(tx, ["orderDate", "paymentDate", "createdAt", "date"])),
    // Personalisierung pro Ticket hat Vorrang vor dem Käufer der Bestellung
    vorname: str(pick(ticket, ["firstName", "firstname", "forename"]) ?? pick(person, ["firstName", "firstname"])
      ?? pick(kunde, ["firstName", "firstname"])),
    nachname: str(pick(ticket, ["lastName", "lastname", "surname"]) ?? pick(person, ["lastName", "lastname"])
      ?? pick(kunde, ["lastName", "lastname"])),
    email: str(pick(ticket, ["email", "eMail", "mail"]) ?? pick(person, ["email", "eMail"]) ?? pick(kunde, ["email", "eMail"])),
    rabattcode: str(pick(ticket, ["discountCode", "voucherCode", "promoCode", "discount.code", "voucher.code"])
      ?? pick(tx, ["discountCode", "voucherCode", "promoCode", "discount.code", "voucher.code"])),
  };

  // Land (nur das Land, keine Adresse)
  const land = str(pick(person, ["country"]) ?? pick(kunde, ["country"]));
  if (land) t.land = land.slice(0, 2).toUpperCase();

  for (const { frage, antwort } of formularAntworten(ticket)) {
    const m = mapping.find((x) => frage.toLowerCase().includes(x.frage_enthaelt.toLowerCase()));
    if (!m) continue;
    switch (m.ziel) {
      case "ernaehrung": {
        const e = normErnaehrung(text(Array.isArray(antwort) ? antwort[0] : antwort));
        if (e) t.ernaehrung = e;
        break;
      }
      case "interessen": {
        const i = normInteressen(antwort, bekannteOptionen);
        if (i) t.interessen = i;
        break;
      }
      case "land": {
        const l = text(antwort);
        if (l) t.land = l.slice(0, 2).toUpperCase();
        break;
      }
      default: {
        const v = Array.isArray(antwort) ? antwort.map(text).filter(Boolean).join(", ") : text(antwort);
        if (v) t[m.ziel] = v;
      }
    }
  }
  return t;
}

/** Struktur einer Antwort ohne Inhalte: jeder Wert wird durch seinen Typ ersetzt (für ?modus=struktur). */
export function struktur(v: unknown, tiefe = 0): unknown {
  if (tiefe > 6) return "…";
  if (Array.isArray(v)) return v.length ? [struktur(v[0], tiefe + 1), `(${v.length} Einträge)`] : [];
  if (isObj(v)) {
    const out: Json = {};
    for (const [k, val] of Object.entries(v)) out[k] = struktur(val, tiefe + 1);
    return out;
  }
  if (typeof v === "string") return v.length ? "string" : "string (leer)";
  return v === null ? "null" : typeof v;
}

/** Fragetexte zeigen (keine Antworten) – damit das Mapping gepflegt werden kann */
export function fragetexte(ticket: Json): string[] {
  return formularAntworten(ticket).map((a) => a.frage);
}
