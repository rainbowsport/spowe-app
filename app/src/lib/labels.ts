import type { Lang } from "./format";

type L = Record<string, [string, string]>;
const pick = (m: L, k: string | null | undefined, l: Lang) => (k && m[k] ? m[k][l === "en" ? 1 : 0] : k ?? "");

export const WELT: L = {
  move: ["Move", "Move"], explore: ["Explore", "Explore"], learn: ["Talks & Learn", "Talks & learn"],
  play: ["Play", "Play"], connect: ["Connect", "Connect"], recharge: ["Recharge", "Recharge"],
  taste: ["Taste", "Taste"], celebrate: ["Celebrate", "Celebrate"],
};
export const NIVEAU: L = {
  alle: ["Alle Niveaus", "All levels"], einsteiger: ["Einsteiger:innen", "Beginners"],
  mittel: ["Mittel", "Intermediate"], fortgeschritten: ["Fortgeschritten", "Advanced"],
};
export const KURSSPRACHE: L = { de: ["Deutsch", "German"], en: ["Englisch", "English"], bilingual: ["DE/EN", "DE/EN"] };
export const FORMAT: L = {
  lektion: ["Lektion", "Session"], schnupper: ["Schnuppern", "Taster"], talk: ["Talk", "Talk"],
  workshop: ["Workshop", "Workshop"], turnier: ["Turnier", "Tournament"], outdoor: ["Outdoor", "Outdoor"],
  free_play: ["Free Play", "Free play"], abend: ["Abendprogramm", "Evening"],
};
export const BUCHUNG: L = {
  gebucht: ["Gebucht", "Booked"], warteliste: ["Warteliste", "Waiting list"], angeboten: ["Platz frei – bestätigen", "Place free – confirm"],
  verfallen: ["Verfallen", "Expired"], storniert: ["Storniert", "Cancelled"], no_show: ["Nicht erschienen", "No-show"],
  anwesend: ["Anwesend", "Present"],
};
export const AUFGABE: L = {
  check_in: ["Check-in", "Check-in"], welcome: ["Welcome", "Welcome"], bar: ["Bar", "Bar"], games: ["Games", "Games"],
  material: ["Material", "Equipment"], aufbau: ["Aufbau", "Set-up"], abbau: ["Abbau", "Tear-down"],
  eingang: ["Eingang", "Door"], springer: ["Springer:in", "Floater"],
};
export const ROLLE: L = {
  gast: ["Gast", "Guest"], talent: ["Talent", "Talent"], professional_talent: ["Professional Talent", "Professional talent"],
  crew: ["Crew", "Crew"], extended_crew: ["Extended Crew", "Extended crew"], captain: ["Captain", "Captain"],
  hospitality: ["Hospitality", "Hospitality"], programme: ["Programme", "Programme"], finanzen: ["Finanzen", "Finance"],
  ok: ["OK", "Organising team"], admin: ["Admin", "Admin"],
};
export const ANGEBOT_STATUS: L = {
  vorgeschlagen: ["Eingereicht", "Submitted"], in_pruefung: ["In Prüfung", "Under review"], abgestimmt: ["Abgestimmt", "Agreed"],
  bestaetigt: ["Bestätigt", "Confirmed"], abgesagt: ["Abgesagt", "Cancelled"],
};
export const TERMIN_STATUS: L = {
  eingeplant: ["Eingeplant", "Planned"], veroeffentlicht: ["Veröffentlicht", "Published"], buchbar: ["Buchbar", "Bookable"],
  laufend: ["Läuft", "Running"], durchgefuehrt: ["Durchgeführt", "Done"], abgesagt: ["Abgesagt", "Cancelled"], ersetzt: ["Ersetzt", "Replaced"],
};

export const lbl = (m: L, k: string | null | undefined, l: Lang = "de") => pick(m, k, l);
export const optionen = (m: L, l: Lang = "de") => Object.keys(m).map((value) => ({ value, label: pick(m, value, l) }));
