import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { db, q, type Row } from "../lib/supabase";
import { useApp, STAFF } from "../lib/session";
import { LAENDER, lokalZuIso, isoZuLokal, tagSchluessel, telefonPruefen, telefonTeilen, telefonZusammen, zeit, tag } from "../lib/format";
import { Btn, Chips, Fehler, Field, Hinweis, Input, Laden, Page, Select, Textarea, Toggle, toast, useAktion, useLaden } from "../components/ui";

type Ja = boolean | null;

export default function PreCheckin() {
  const { status, t, lang, neuLaden, hat } = useApp();
  const s = status!;
  const nav = useNavigate();
  const teilnahme = s.tickets.find((x) => x.art === "teilnahme");

  const geladen = useLaden(async () => {
    const id = s.person.id;
    const [log, sens, crew, sportarten, interessen] = await Promise.all([
      q<Row | null>(db.from("profil_logistik").select("*").eq("person_id", id).maybeSingle()),
      q<Row | null>(db.from("profil_sensibel").select("*").eq("person_id", id).maybeSingle()),
      q<Row | null>(db.from("crew_bereitschaft").select("*").eq("person_id", id).maybeSingle()),
      q<Row[]>(db.from("sportart").select("id, name_de, name_en, ist_rsz_gruppe").eq("ist_rsz_gruppe", true).order("name_de")),
      q<Row[]>(db.from("interesse_sportgruppe").select("sportart_id").eq("person_id", id)),
    ]);
    return { log, sens, crew, sportarten, interessen: interessen.map((x) => x.sportart_id as string) };
  });

  const tel0 = telefonTeilen(s.person.telefon);
  const [vorwahl, setVorwahl] = useState(tel0.vorwahl);
  const [nummer, setNummer] = useState(tel0.nummer);
  const [anreise, setAnreise] = useState<string | null>(null);
  const [ankunft, setAnkunft] = useState("");
  const [abreise, setAbreise] = useState("");
  const [velo, setVelo] = useState(false);
  const [parkplatz, setParkplatz] = useState(false);
  const [ernaehrung, setErnaehrung] = useState<string>("alles");
  const [allergien, setAllergien] = useState("");
  const [unterstuetzung, setUnterstuetzung] = useState("");
  const [foto, setFoto] = useState<Ja>(s.einwilligungen.foto ?? null);
  const [community, setCommunity] = useState<Ja>(s.einwilligungen.community ?? null);
  const [probe, setProbe] = useState<boolean>(s.einwilligungen.probetraining_kontakt ?? false);
  const [sms, setSms] = useState<boolean>(s.sms_an);
  const [crew, setCrew] = useState<string | null>(null);
  const [aufgaben, setAufgaben] = useState<string[]>([]);
  const [zeitbudget, setZeitbudget] = useState<string | null>(null);
  const [interessen, setInteressen] = useState<string[]>([]);
  const a = useAktion();

  useEffect(() => {
    const d = geladen.daten; if (!d) return;
    setAnreise(d.log?.anreise_art ?? null);
    setAnkunft(isoZuLokal(d.log?.ankunft_ca));
    setAbreise(isoZuLokal(d.log?.abreise_ca));
    setVelo(!!d.log?.velo_lagerung); setParkplatz(!!d.log?.parkplatz);
    setErnaehrung(d.sens?.ernaehrung ?? "alles");
    setAllergien(d.sens?.allergien ?? ""); setUnterstuetzung(d.sens?.unterstuetzungsbedarf ?? "");
    setCrew(d.crew?.antwort ?? null); setAufgaben(d.crew?.aufgaben_praeferenz ?? []);
    setZeitbudget(d.crew?.zeitbudget_min ? String(d.crew.zeitbudget_min) : null);
    setInteressen(d.interessen);
  }, [geladen.daten]);

  // Auswahl Ankunft/Abreise im Halbstundentakt innerhalb des Ticketfensters
  const zeiten = useMemo(() => {
    if (!teilnahme) return { an: [], ab: [] as string[] };
    const von = new Date(teilnahme.gueltig_von).getTime() - 4 * 3600e3;
    const bis = new Date(teilnahme.gueltig_bis).getTime() + 2 * 3600e3;
    const alle: string[] = [];
    for (let x = von; x <= bis; x += 1800e3) {
      const h = Number(zeit(new Date(x).toISOString()).slice(0, 2));
      if (h >= 7 && h <= 23) alle.push(isoZuLokal(new Date(x).toISOString()));
    }
    const ersterTag = tagSchluessel(teilnahme.gueltig_von);
    const letzterTag = tagSchluessel(teilnahme.gueltig_bis);
    const mehrtaegig = ersterTag !== letzterTag;
    return {
      an: alle.filter((l) => !mehrtaegig || l.startsWith(ersterTag)),
      ab: alle.filter((l) => !mehrtaegig || l.startsWith(letzterTag)),
    };
  }, [teilnahme]);

  const telFehler = telefonPruefen(vorwahl, nummer);
  const istGast = !hat(...STAFF, "talent", "professional_talent");
  const fertig = foto !== null && community !== null && !!anreise && !telFehler;

  async function speichern() {
    const id = s.person.id;
    const ok = await a.los(async () => {
      const ergebnisse = await Promise.all([
        db.from("person").update({ telefon: telefonZusammen(vorwahl, nummer) }).eq("id", id),
        db.from("profil_logistik").upsert({
          person_id: id, anreise_art: anreise, ankunft_ca: lokalZuIso(ankunft), abreise_ca: lokalZuIso(abreise),
          velo_lagerung: velo, parkplatz,
          pre_checkin_abgeschlossen_am: fertig ? (geladen.daten?.log?.pre_checkin_abgeschlossen_am ?? new Date().toISOString()) : null,
        }),
        db.from("profil_sensibel").upsert({
          person_id: id, ernaehrung, allergien: allergien.trim() || null, unterstuetzungsbedarf: unterstuetzung.trim() || null,
        }),
      ]);
      for (const r of ergebnisse) if (r.error) throw r.error;

      // Einwilligungen: nur Änderungen als neue Zeile
      const neu: { art: string; erteilt: boolean }[] = [];
      const pruefe = (art: string, wert: Ja, bisher: boolean | undefined) => {
        if (wert !== null && wert !== bisher) neu.push({ art, erteilt: wert });
      };
      pruefe("foto", foto, s.einwilligungen.foto);
      pruefe("community", community, s.einwilligungen.community);
      pruefe("probetraining_kontakt", probe, s.einwilligungen.probetraining_kontakt ?? false);
      if (sms !== s.sms_an) neu.push({ art: "sms", erteilt: sms });
      if (neu.length) {
        const { error } = await db.from("einwilligung").insert(neu.map((n) => ({ ...n, person_id: id })));
        if (error) throw error;
      }

      if (crew) {
        const { error } = await db.from("crew_bereitschaft").upsert({
          person_id: id, antwort: crew, aufgaben_praeferenz: crew === "nein" ? [] : aufgaben,
          zeitbudget_min: crew === "nein" || !zeitbudget ? null : Number(zeitbudget),
        });
        if (error) throw error;
      }

      const bisher = geladen.daten?.interessen ?? [];
      const weg = bisher.filter((x) => !interessen.includes(x));
      const dazu = interessen.filter((x) => !bisher.includes(x));
      if (weg.length) {
        const { error } = await db.from("interesse_sportgruppe").delete().eq("person_id", id).in("sportart_id", weg);
        if (error) throw error;
      }
      if (dazu.length) {
        const { error } = await db.from("interesse_sportgruppe").insert(dazu.map((sportart_id) => ({ person_id: id, sportart_id })));
        if (error) throw error;
      }
    });
    if (ok) {
      await neuLaden();
      toast(fertig ? t("Pre-Check-in erledigt", "Pre-check-in done") : t("Zwischengespeichert", "Saved"));
      if (fertig) nav("/");
    }
  }

  if (geladen.laedt && !geladen.daten) return <Page title="Pre-Check-in" back="/"><Laden /></Page>;
  const sp = (x: Row) => (lang === "en" ? x.name_en : x.name_de);

  return (
    <Page title="Pre-Check-in" back="/">
      <Hinweis>{t("Ein paar Minuten jetzt – und am Freitag nimmst du die Fast Lane: QR-Code zeigen, Schlüssel holen, fertig.",
                  "A few minutes now – and on Friday you take the fast lane: show your QR code, get your key, done.")}</Hinweis>

      <div className="section-title">{t("Erreichbarkeit am Weekend", "Contact during the weekend")}</div>
      <div className="card">
        <Field label={t("Handynummer", "Mobile number")}
               hint={t("Nur für dringende SMS am Weekend (z. B. ein frei gewordener Platz). Sie erscheint nirgends in der App.",
                       "Only for urgent texts during the weekend (e.g. a free place). It isn't shown anywhere in the app.")}>
          <div className="tel">
            <Select value={vorwahl} onChange={(e) => setVorwahl(e.target.value)} aria-label={t("Land", "Country")}>
              {LAENDER.map((l) => <option key={l.code} value={l.vorwahl}>{l.code} +{l.vorwahl}</option>)}
            </Select>
            <Input type="tel" inputMode="tel" autoComplete="tel-national" value={nummer} placeholder={vorwahl === "41" ? "079 123 45 67" : ""}
                   onChange={(e) => setNummer(e.target.value)} />
          </div>
        </Field>
        {telFehler && <Hinweis tone="warn">{telFehler}</Hinweis>}
        <Toggle checked={sms} onChange={setSms} label={t("SMS am Weekend erhalten", "Receive texts during the weekend")}
                hint={t("Notfallmeldungen des OK kommen immer.", "Emergency messages from the organisers always come through.")} />
      </div>

      <div className="section-title">{t("Anreise", "Travel")}</div>
      <div className="card">
        <Field label={t("Wie reist du an?", "How are you travelling?")}>
          <Chips value={anreise} onChange={setAnreise} options={[
            { value: "oev", label: t("ÖV", "Public transport") }, { value: "auto", label: t("Auto", "Car") },
            { value: "fahrgemeinschaft", label: t("Fahrgemeinschaft", "Car share") }, { value: "velo", label: t("Velo", "Bike") },
            { value: "andere", label: t("Anders", "Other") }]} />
        </Field>
        {(anreise === "auto" || anreise === "fahrgemeinschaft") && <Toggle checked={parkplatz} onChange={setParkplatz} label={t("Ich brauche einen Parkplatz", "I need a parking space")} />}
        {anreise === "velo" && <Toggle checked={velo} onChange={setVelo} label={t("Ich brauche einen Veloplatz", "I need bike storage")} />}
        <div className="grid2" style={{ marginTop: 12 }}>
          <Field label={t("Ankunft ca.", "Arrival approx.")}>
            <Select value={ankunft} onChange={(e) => setAnkunft(e.target.value)}>
              <option value="">–</option>
              {zeiten.an.map((l) => <option key={l} value={l}>{tag(lokalZuIso(l), lang)} {l.slice(11)}</option>)}
            </Select>
          </Field>
          <Field label={t("Abreise ca.", "Departure approx.")}>
            <Select value={abreise} onChange={(e) => setAbreise(e.target.value)}>
              <option value="">–</option>
              {zeiten.ab.map((l) => <option key={l} value={l}>{tag(lokalZuIso(l), lang)} {l.slice(11)}</option>)}
            </Select>
          </Field>
        </div>
      </div>

      <div className="section-title">{t("Essen und Bedürfnisse", "Food and needs")}</div>
      <div className="card">
        <Field label={t("Ernährung", "Diet")}>
          <Chips value={ernaehrung} onChange={(v) => setErnaehrung(v ?? "alles")} options={[
            { value: "alles", label: t("Alles", "Everything") }, { value: "vegetarisch", label: t("Vegetarisch", "Vegetarian") },
            { value: "vegan", label: "Vegan" }]} />
        </Field>
        <Field label={t("Allergien, Unverträglichkeiten", "Allergies, intolerances")}>
          <Textarea value={allergien} maxLength={300} onChange={(e) => setAllergien(e.target.value)} placeholder={t("z. B. Nüsse, Laktose", "e.g. nuts, lactose")} />
        </Field>
        <Field label={t("Brauchst du Unterstützung?", "Do you need any support?")}
               hint={t("z. B. barrierefreier Zugang, Ruhezimmer. Freiwillig.", "e.g. step-free access, a quiet room. Optional.")}>
          <Textarea value={unterstuetzung} maxLength={500} onChange={(e) => setUnterstuetzung(e.target.value)} />
        </Field>
        <small>{t("Diese Angaben sehen nur das Hospitality-Team und die Küche. Wir löschen sie nach dem Weekend.",
                   "Only the hospitality team and the kitchen see this. We delete it after the weekend.")}</small>
      </div>

      <div className="section-title">{t("Einwilligungen", "Consents")}</div>
      <div className="card">
        <Field label={t("Fotos und Videos", "Photos and videos")}
               hint={t("Dürfen wir Fotos, auf denen du gut erkennbar bist, auf Website und Social Media zeigen?",
                       "May we show photos in which you are clearly recognisable on our website and social media?")}>
          <Chips value={foto === null ? null : foto ? "ja" : "nein"} onChange={(v) => setFoto(v === null ? null : v === "ja")}
                 options={[{ value: "ja", label: t("Ja", "Yes") }, { value: "nein", label: t("Lieber nicht", "Rather not") }]} />
        </Field>
        <Field label={t("Nach dem Weekend", "After the weekend")}
               hint={t("Möchtest du eine Dankesmail mit Infos zu Trainings und Mitgliedschaft bei Rainbow Sport Zürich?",
                       "Would you like a thank-you email with information on training and membership at Rainbow Sport Zürich?")}>
          <Chips value={community === null ? null : community ? "ja" : "nein"} onChange={(v) => setCommunity(v === null ? null : v === "ja")}
                 options={[{ value: "ja", label: t("Ja, gerne", "Yes, please") }, { value: "nein", label: t("Nein danke", "No thanks") }]} />
        </Field>
        <Toggle checked={probe} onChange={setProbe} label={t("Sportgruppen dürfen mich für ein Probetraining kontaktieren", "Sports groups may contact me about a trial session")} />
        {!!geladen.daten?.sportarten.length && (
          <Field label={t("Welche Gruppen interessieren dich?", "Which groups interest you?")}>
            <Chips multi value={interessen} onChange={setInteressen} options={geladen.daten.sportarten.map((x) => ({ value: x.id, label: sp(x) }))} />
          </Field>
        )}
      </div>

      {istGast && (
        <>
          <div className="section-title">SPOWE Crew</div>
          <div className="card">
            <p className="muted" style={{ fontSize: 14 }}>{t("Hilfst du für 30–90 Minuten mit? Als Dank gibt es Credits für Getränke und Snacks.",
              "Can you help out for 30–90 minutes? As a thank-you you get credits for drinks and snacks.")}</p>
            <Chips value={crew} onChange={setCrew} options={[{ value: "ja", label: t("Ja", "Yes") }, { value: "vielleicht", label: t("Vielleicht", "Maybe") }, { value: "nein", label: t("Nein", "No") }]} />
            {crew && crew !== "nein" && (
              <div style={{ marginTop: 14 }}>
                <Field label={t("Am liebsten", "I'd prefer")}>
                  <Chips multi value={aufgaben} onChange={setAufgaben} options={[
                    { value: "check_in", label: "Check-in" }, { value: "welcome", label: "Welcome" }, { value: "bar", label: "Bar" },
                    { value: "games", label: "Games" }, { value: "material", label: "Material" }, { value: "aufbau", label: t("Aufbau", "Set-up") },
                    { value: "abbau", label: t("Abbau", "Tear-down") }, { value: "eingang", label: t("Eingang", "Door") }, { value: "springer", label: t("Springer:in", "Floater") }]} />
                </Field>
                <Field label={t("Wie viel Zeit?", "How much time?")}>
                  <Chips value={zeitbudget} onChange={setZeitbudget} options={[{ value: "30", label: "30 min" }, { value: "60", label: "60 min" }, { value: "90", label: "90 min" }, { value: "120", label: "120 min" }]} />
                </Field>
              </div>
            )}
          </div>
        </>
      )}

      <div style={{ margin: "22px 0 8px" }}>
        {!fertig && <Hinweis tone="warn">{t("Für die Fast Lane fehlen noch: Anreise und beide Einwilligungen.", "Still missing for the fast lane: travel and both consents.")}</Hinweis>}
        <Fehler text={a.fehler} />
        <Btn block onClick={speichern} disabled={a.laeuft || !!telFehler}>
          {fertig ? t("Pre-Check-in abschliessen", "Complete pre-check-in") : t("Zwischenspeichern", "Save for now")}
        </Btn>
      </div>
    </Page>
  );
}
