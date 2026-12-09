import { useEffect, useState } from "react";
import { db, q, rpc, type Row } from "../../lib/supabase";
import { useApp } from "../../lib/session";
import { chf, tagZeit } from "../../lib/format";
import { AUFGABE, optionen } from "../../lib/labels";
import { Btn, Fehler, Field, Hinweis, Page, Select, Textarea, Toggle, toast, useAktion, useLaden } from "../../components/ui";

// GSM-7: Zeichen ausserhalb machen aus 160 nur 70 Zeichen pro SMS-Teil
const GSM = /^[A-Za-z0-9 @£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/;

export default function Rundmeldung() {
  const { hat } = useApp();
  const [text, setText] = useState("");
  const [zielgruppe, setZielgruppe] = useState("alle");
  const [ziel, setZiel] = useState("");
  const [notfall, setNotfall] = useState(false);
  const [vorschau, setVorschau] = useState<Row | null>(null);
  const a = useAktion();
  const termine = useLaden(() => q<Row[]>(db.from("termin").select("id, start, angebot:angebot_id(titel_de)").eq("typ", "programm").in("status", ["buchbar", "laufend", "veroeffentlicht"]).order("start")));
  const einst = useLaden(() => q<Row[]>(db.from("app_einstellung").select("*").like("schluessel", "sms_%")));
  const e = Object.fromEntries((einst.daten ?? []).map((x) => [x.schluessel, x.wert]));

  const unsicher = text && !GSM.test(text);
  useEffect(() => { setVorschau(null); }, [text, zielgruppe, ziel, notfall]);

  async function pruefen() {
    await a.los(async () => {
      const r = await rpc<Row[]>("rundmeldung_vorschau", { p_text: text, p_zielgruppe: zielgruppe, p_ziel: ziel || null, p_notfall: notfall });
      setVorschau(r[0]);
    });
  }
  async function senden() {
    if (!confirm(`SMS an ${vorschau!.mit_sms} Personen senden? Das lässt sich nicht zurücknehmen.`)) return;
    if (await a.los(async () => {
      const n = await rpc<number>("sende_rundmeldung", { p_text: text, p_zielgruppe: zielgruppe, p_ziel: ziel || null, p_notfall: notfall });
      toast(`${n} SMS in der Warteschlange`);
    })) { setText(""); setVorschau(null); }
  }

  return (
    <Page title="SMS-Rundmeldung">
      <Hinweis tone={e.sms_aktiv === "true" ? "info" : "warn"}>
        SMS {e.sms_aktiv === "true" ? "aktiv" : "ausgeschaltet"} · Zeitfenster {e.sms_fenster_von ? tagZeit(e.sms_fenster_von) : "–"} bis {e.sms_fenster_bis ? tagZeit(e.sms_fenster_bis) : "–"}.
        Ausserhalb gehen nur Notfallmeldungen raus. Für alles andere: Mail oder Ankündigung in der App.
      </Hinweis>
      <div className="card">
        <Field label="An">
          <Select value={zielgruppe} onChange={(e) => { setZielgruppe(e.target.value); setZiel(""); }}>
            <option value="alle">Alle Teilnehmenden</option>
            <option value="termin">Alle Gebuchten eines Termins</option>
            <option value="crew">Crew einer Aufgabe (heute)</option>
          </Select>
        </Field>
        {zielgruppe === "termin" && <Field label="Termin"><Select value={ziel} onChange={(e) => setZiel(e.target.value)}><option value="">–</option>
          {termine.daten?.map((t) => <option key={t.id} value={t.id}>{tagZeit(t.start)} · {t.angebot?.titel_de}</option>)}</Select></Field>}
        {zielgruppe === "crew" && <Field label="Aufgabe"><Select value={ziel} onChange={(e) => setZiel(e.target.value)}><option value="">–</option>
          {optionen(AUFGABE).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select></Field>}
        <Field label="Text" hint={`${text.length}/459 Zeichen · ${text.length <= 160 ? 1 : Math.ceil(text.length / 153)} SMS-Teil(e)`}>
          <Textarea value={text} maxLength={459} onChange={(e) => setText(e.target.value)} placeholder="SPOWE: Yoga 14:00 findet in Halle 3 statt statt Halle 2." />
        </Field>
        {unsicher && <Hinweis tone="warn">Der Text enthält Sonderzeichen (z. B. « » – … oder Emojis). Dann passen nur 70 Zeichen in eine SMS und die Kosten steigen. Besser normale Anführungszeichen und Bindestriche verwenden.</Hinweis>}
        {hat("ok") && <Toggle checked={notfall} onChange={setNotfall} label="Notfall" hint="Geht auch an Personen, die SMS ausgeschaltet haben, und ausserhalb des Zeitfensters." />}
        <Fehler text={a.fehler} />
        {vorschau && (
          <Hinweis tone="ok">{vorschau.personen} Personen, davon {vorschau.mit_sms} per SMS erreichbar · {vorschau.sms_total} SMS-Teile · ca. {chf(vorschau.kosten_chf_ca)}</Hinweis>
        )}
        <div className="row">
          <Btn variant="ghost" onClick={pruefen} disabled={a.laeuft || !text.trim() || (zielgruppe !== "alle" && !ziel)}>Vorschau</Btn>
          <Btn variant={notfall ? "danger" : "primary"} onClick={senden} disabled={a.laeuft || !vorschau || !vorschau.mit_sms}>Senden</Btn>
        </div>
      </div>
    </Page>
  );
}
