import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { db, q, rpc, type Row } from "../lib/supabase";
import { useApp } from "../lib/session";
import { Badge, Btn, Chips, Fehler, Field, Hinweis, Input, Laden, Leer, Page, Select, Sheet, toast, useAktion, useLaden } from "../components/ui";

export async function fotoUrls(pfade: string[]): Promise<Record<string, string>> {
  const p = pfade.filter(Boolean);
  if (!p.length) return {};
  const { data } = await db.storage.from("social-fotos").createSignedUrls(p, 3600);
  return Object.fromEntries((data ?? []).filter((x) => x.signedUrl).map((x) => [x.path!, x.signedUrl as string]));
}

export default function Leute() {
  const { status, t, lang } = useApp();
  const ich = status!.person.id;
  const d = useLaden(async () => {
    const [profile, antworten, fragen, winker, gewunken] = await Promise.all([
      q<Row[]>(db.from("social_profil").select("*").order("geaendert_am", { ascending: false })),
      q<Row[]>(db.from("social_antwort").select("*")),
      q<Row[]>(db.from("social_frage").select("*").eq("aktiv", true).order("reihenfolge")),
      rpc<Row[]>("meine_winker"),
      q<Row[]>(db.from("social_winken").select("an_person_id").eq("von_person_id", ich)),
    ]);
    const urls = await fotoUrls(profile.map((p) => p.foto_pfad));
    return { profile, antworten, fragen, winker, gewunken: new Set(gewunken.map((g) => g.an_person_id as string)), urls };
  });
  const [suche, setSuche] = useState("");
  const [filter, setFilter] = useState<string[]>([]);
  const [offen, setOffen] = useState<Row | null>(null);

  const eigenes = d.daten?.profile.find((p) => p.person_id === ich);
  const sichtbar = !!eigenes?.sichtbar && !eigenes?.ausgeblendet;
  const winkerIds = new Set((d.daten?.winker ?? []).map((w) => w.person_id as string));
  const neueWinker = (d.daten?.winker ?? []).filter((w) => w.neu).length;

  const andere = useMemo(() => (d.daten?.profile ?? []).filter((p) => p.person_id !== ich && p.sichtbar)
    .filter((p) => !suche || [p.spitzname, p.verein, p.ort, p.bio, ...(p.sportarten ?? [])].join(" ").toLowerCase().includes(suche.toLowerCase()))
    .filter((p) => !filter.includes("neu") || p.erstmals_dabei)
    .filter((p) => !filter.includes("winker") || winkerIds.has(p.person_id)), [d.daten, suche, filter, ich, winkerIds]);

  async function gesehen() {
    if (!neueWinker) return;
    await db.from("social_winken").update({ gesehen_am: new Date().toISOString() }).eq("an_person_id", ich).is("gesehen_am", null);
  }

  return (
    <Page title={t("Wer ist dabei", "Who's coming")} actions={<Link to="/leute/profil" className="btn btn-soft btn-sm">{t("Mein Profil", "My profile")}</Link>}>
      {!sichtbar && (
        <div className="card card-dark" style={{ marginBottom: 14 }}>
          <h3>{eigenes?.ausgeblendet ? t("Dein Profil ist ausgeblendet", "Your profile is hidden") : t("Zeig dich, wenn du magst", "Show yourself, if you like")}</h3>
          <p style={{ marginTop: 6, fontSize: 14 }}>{eigenes?.ausgeblendet
            ? t("Das OK hat dein Profil ausgeblendet. Melde dich bei sportweekend@rainbowsport.ch.", "The organisers have hidden your profile. Contact sportweekend@rainbowsport.ch.")
            : t("Freiwillig und nur für Personen mit Ticket sichtbar. Winken kannst du, sobald dein Profil sichtbar ist.",
                "Optional and only visible to people with a ticket. You can wave once your profile is visible.")}</p>
          {!eigenes?.ausgeblendet && <Link to="/leute/profil" className="btn btn-primary btn-sm">{t("Profil erstellen", "Create profile")}</Link>}
        </div>
      )}
      {neueWinker > 0 && (
        <Hinweis tone="ok">
          👋 {neueWinker === 1 ? t("Jemand hat dir gewunken!", "Someone waved at you!") : `${neueWinker} ${t("Personen haben dir gewunken!", "people waved at you!")}`}{" "}
          <button className="link" onClick={() => { setFilter(["winker"]); gesehen(); }}>{t("Anzeigen", "Show")}</button>
        </Hinweis>
      )}
      <Input placeholder={t("Suchen: Name, Verein, Sportart …", "Search: name, club, sport …")} value={suche} onChange={(e) => setSuche(e.target.value)} />
      <div style={{ margin: "10px 0 14px" }}>
        <Chips multi value={filter} onChange={setFilter} options={[
          { value: "neu", label: t("Zum ersten Mal dabei", "First time") },
          { value: "winker", label: t("Haben mir gewunken", "Waved at me") }]} />
      </div>
      <Fehler text={d.fehler} retry={d.laden} />
      {d.laedt && !d.daten && <Laden />}
      <div className="people">
        {andere.map((p) => (
          <div key={p.person_id} className="card card-link person-card" onClick={() => setOffen(p)}>
            <div className="avatar">{d.daten!.urls[p.foto_pfad] ? <img src={d.daten!.urls[p.foto_pfad]} alt="" loading="lazy" /> : (p.spitzname ?? "?").slice(0, 1)}</div>
            <div className="person-body">
              <div className="row-between">
                <h3>{p.spitzname ?? "–"}</h3>
                {d.daten!.gewunken.has(p.person_id) && <span className="wave" title={t("Gewunken", "Waved")}>👋</span>}
              </div>
              <small>{[p.pronomen, p.ort].filter(Boolean).join(" · ")}</small>
              {winkerIds.has(p.person_id) && <div><Badge tone="accent">{t("hat dir gewunken", "waved at you")}</Badge></div>}
            </div>
          </div>
        ))}
      </div>
      {d.daten && !andere.length && <Leer>{suche || filter.length ? t("Niemand gefunden.", "Nobody found.") : t("Noch keine sichtbaren Profile.", "No visible profiles yet.")}</Leer>}

      {offen && d.daten && (
        <ProfilSheet p={offen} url={d.daten.urls[offen.foto_pfad]} fragen={d.daten.fragen}
          antworten={d.daten.antworten.filter((x) => x.person_id === offen.person_id)}
          gewunken={d.daten.gewunken.has(offen.person_id)} ichSichtbar={sichtbar}
          onClose={() => setOffen(null)} onChange={d.laden} lang={lang} />
      )}
    </Page>
  );
}

function ProfilSheet({ p, url, fragen, antworten, gewunken, ichSichtbar, onClose, onChange, lang }:
  { p: Row; url?: string; fragen: Row[]; antworten: Row[]; gewunken: boolean; ichSichtbar: boolean;
    onClose: () => void; onChange: () => void; lang: string }) {
  const { t } = useApp();
  const a = useAktion();
  const [melden, setMelden] = useState(false);
  const [grund, setGrund] = useState("");
  const [detail, setDetail] = useState("");
  const wa = p.whatsapp ? p.whatsapp.replace(/[^\d]/g, "").replace(/^00/, "") : null;

  return (
    <Sheet offen onClose={onClose} title={p.spitzname}>
      <div className="avatar" style={{ borderRadius: 16, maxHeight: 320 }}>{url ? <img src={url} alt="" /> : (p.spitzname ?? "?").slice(0, 1)}</div>
      <div style={{ marginTop: 14 }}>
        {p.pronomen && <Badge>{p.pronomen}</Badge>} {p.erstmals_dabei && <Badge tone="accent">{t("Zum ersten Mal dabei", "First time")}</Badge>}
      </div>
      <dl className="kv" style={{ marginTop: 12 }}>
        {p.verein && <><dt>{t("Verein", "Club")}</dt><dd>{p.verein}</dd></>}
        {p.ort && <><dt>{t("Aus", "From")}</dt><dd>{p.ort}</dd></>}
        {!!p.sportarten?.length && <><dt>{t("Sport", "Sports")}</dt><dd>{p.sportarten.join(", ")}</dd></>}
        {!!p.sprachen?.length && <><dt>{t("Sprachen", "Languages")}</dt><dd>{p.sprachen.join(", ")}</dd></>}
      </dl>
      {p.bio && <p style={{ marginTop: 12 }}>{p.bio}</p>}
      {antworten.map((x) => {
        const f = fragen.find((y) => y.code === x.frage_code);
        return <div key={x.frage_code} className="card card-flat" style={{ marginTop: 8 }}>
          <small>{lang === "en" ? f?.text_en : f?.text_de}</small><div style={{ fontWeight: 600 }}>{x.antwort}</div></div>;
      })}
      <div className="row" style={{ marginTop: 14 }}>
        {p.instagram && <a className="btn btn-ghost btn-sm" href={`https://instagram.com/${p.instagram}`} target="_blank" rel="noreferrer">Instagram</a>}
        {p.telegram && <a className="btn btn-ghost btn-sm" href={`https://t.me/${p.telegram}`} target="_blank" rel="noreferrer">Telegram</a>}
        {wa && <a className="btn btn-ghost btn-sm" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer">WhatsApp</a>}
      </div>
      <Fehler text={a.fehler} />
      <div className="stack" style={{ marginTop: 16 }}>
        {!ichSichtbar ? <Hinweis>{t("Schalte dein eigenes Profil sichtbar, um zu winken.", "Make your own profile visible to wave.")}</Hinweis>
          : gewunken
            ? <Btn variant="ghost" disabled={a.laeuft} onClick={async () => { if (await a.los(() => rpc("winken_zuruecknehmen", { p_an: p.person_id }))) onChange(); }}>👋 {t("Gewunken – zurücknehmen", "Waved – undo")}</Btn>
            : <Btn disabled={a.laeuft} onClick={async () => { if (await a.los(() => rpc("winke", { p_an: p.person_id }))) { toast(t("Gewunken!", "Waved!")); onChange(); } }}>👋 {t("Winken", "Wave")}</Btn>}
        {!melden ? <button className="link" style={{ fontSize: 13, color: "var(--ink-3)" }} onClick={() => setMelden(true)}>{t("Profil melden", "Report profile")}</button> : (
          <div className="card card-flat">
            <Field label={t("Warum meldest du dieses Profil?", "Why are you reporting this profile?")}>
              <Select value={grund} onChange={(e) => setGrund(e.target.value)}>
                <option value="">–</option>
                <option value="Foto">{t("Unpassendes Foto", "Inappropriate photo")}</option>
                <option value="Text">{t("Unpassender Text", "Inappropriate text")}</option>
                <option value="Belästigung">{t("Belästigung", "Harassment")}</option>
                <option value="Fake">{t("Falsches Profil", "Fake profile")}</option>
                <option value="Anderes">{t("Anderes", "Other")}</option>
              </Select>
            </Field>
            <Field label={t("Details (freiwillig)", "Details (optional)")}><Input value={detail} maxLength={400} onChange={(e) => setDetail(e.target.value)} /></Field>
            <Btn variant="danger" small disabled={!grund || a.laeuft} onClick={async () => {
              if (await a.los(() => rpc("melde_profil", { p_person: p.person_id, p_grund: detail ? `${grund}: ${detail}` : grund }))) {
                toast(t("Danke, das OK schaut es sich an.", "Thanks, the organisers will look into it.")); onClose();
              }
            }}>{t("Melden", "Report")}</Btn>
            <p className="muted" style={{ fontSize: 12, marginTop: 8 }}>{t("Bei Belästigung wende dich auch direkt ans Awareness-Team (Infos → Awareness).", "For harassment, please also contact the awareness team directly (Info → Awareness).")}</p>
          </div>
        )}
      </div>
    </Sheet>
  );
}
