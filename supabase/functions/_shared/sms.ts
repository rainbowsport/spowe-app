// SMS-Vorlagen DE/EN (Ziel: eine SMS = 160 Zeichen) und Nummern-Normalisierung für eCall.

export type Sprache = "de" | "en";

export interface SmsDaten {
  vorname?: string;
  titel?: string;
  start?: string;
  frist?: string;
  raum?: string;
  aufgabe?: string;
  ort?: string;
  text?: string;   // Rundmeldung: Text des OK
}

const TZ = "Europe/Zurich";
const zeit = (iso?: string) =>
  iso ? new Date(iso).toLocaleTimeString("de-CH", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }) : "";
const tagZeit = (iso: string | undefined, sp: Sprache) =>
  iso ? new Date(iso).toLocaleString(sp === "de" ? "de-CH" : "en-GB",
    { timeZone: TZ, weekday: "short", hour: "2-digit", minute: "2-digit" }) : "";

const AUFGABE: Record<string, [string, string]> = {
  check_in: ["Check-in", "check-in"], welcome: ["Welcome Desk", "welcome desk"], bar: ["Bar", "bar"],
  games: ["Games", "games"], material: ["Material", "equipment"], aufbau: ["Aufbau", "set-up"],
  abbau: ["Abbau", "take-down"], eingang: ["Eingang", "entrance"], springer: ["Springer:in", "floater"],
};

/** Nur GSM-7-Zeichen in Vorlagen (keine «», …, –), sonst wird jede SMS zur teuren Unicode-SMS.
 *  Kürzt nur, wenn die Vorlage mit einem langen Titel über eine SMS hinausginge. */
const kurz = (s: string | undefined, max = 32) => !s ? "" : s.length > max ? s.slice(0, max - 3) + "..." : s;

export function baueSms(vorlage: string, sp: Sprache, d: SmsDaten, link: string): string {
  const de = sp === "de";
  const t = kurz(d.titel);
  switch (vorlage) {
    case "platz_frei":
      return de
        ? `SPOWE: Platz frei in "${t}" (${tagZeit(d.start, sp)}). Bitte bis ${zeit(d.frist)} annehmen: ${link}`
        : `SPOWE: A place opened in "${t}" (${tagZeit(d.start, sp)}). Accept by ${zeit(d.frist)}: ${link}`;
    case "termin_geaendert":
      return de
        ? `SPOWE: "${t}" neu ${tagZeit(d.start, sp)}${d.raum ? `, ${kurz(d.raum, 24)}` : ""}. Details: ${link}`
        : `SPOWE: "${t}" now ${tagZeit(d.start, sp)}${d.raum ? `, ${kurz(d.raum, 24)}` : ""}. Details: ${link}`;
    case "termin_abgesagt":
      return de
        ? `SPOWE: "${t}" (${tagZeit(d.start, sp)}) fällt leider aus. Freie Alternativen: ${link}`
        : `SPOWE: "${t}" (${tagZeit(d.start, sp)}) is cancelled. Other sessions: ${link}`;
    case "schicht_erinnerung": {
      const a = AUFGABE[d.aufgabe ?? ""]?.[de ? 0 : 1] ?? d.aufgabe ?? "";
      return de
        ? `SPOWE Crew: Deine Schicht ${a} beginnt um ${zeit(d.start)}${d.ort ? ` (${kurz(d.ort, 24)})` : ""}. Danke!`
        : `SPOWE crew: Your ${a} shift starts at ${zeit(d.start)}${d.ort ? ` (${kurz(d.ort, 24)})` : ""}. Thank you!`;
    }
    case "rundmeldung":
    default:
      return d.text?.startsWith("SPOWE") ? d.text : `SPOWE: ${d.text ?? ""}`;
  }
}

/**
 * Nummer in das von eCall erwartete Format 00<Ländervorwahl><Nummer> bringen.
 * «079 123 45 67» → 0041791234567 · «+49 151 …» → 0049151… · «0041 79 …» bleibt.
 * Gibt null zurück, wenn die Nummer offensichtlich ungültig ist.
 */
export function normNummer(roh: string): string | null {
  let n = roh.replace(/[\s\-\/().]/g, "");
  if (n.startsWith("+")) n = "00" + n.slice(1);
  else if (/^0[1-9]/.test(n)) n = "0041" + n.slice(1);          // Schweizer Inlandnummer
  if (!/^00[1-9]\d{6,14}$/.test(n)) return null;
  return n;
}

/** Anzahl SMS-Teile (GSM-7: 160 / 153; mit Zeichen ausserhalb GSM-7, z. B. Emojis: 70 / 67) */
export function smsTeile(text: string): number {
  const gsm = /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\\[~\]|€]*$/.test(text);
  const [eins, mehr] = gsm ? [160, 153] : [70, 67];
  return text.length <= eins ? 1 : Math.ceil(text.length / mehr);
}
