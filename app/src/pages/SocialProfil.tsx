import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { db, q, type Row } from "../lib/supabase";
import { useApp } from "../lib/session";
import { Btn, Chips, Fehler, Field, Hinweis, Input, Laden, Page, Textarea, Toggle, toast, useAktion, useLaden } from "../components/ui";
import { fotoUrls } from "./Leute";

/** Bild verkleinern und neu codieren: entfernt EXIF-Daten inkl. GPS-Standort */
async function bildBereinigen(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const max = 1080;
  const f = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * f); c.height = Math.round(bmp.height * f);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Bild konnte nicht verarbeitet werden"))), "image/jpeg", 0.85));
}

const SPRACHEN = ["Deutsch", "English", "Français", "Italiano", "Español", "Português", "Nederlands"];

export default function SocialProfil() {
  const { status, t, lang, neuLaden } = useApp();
  const ich = status!.person.id;
  const nav = useNavigate();
  const d = useLaden(async () => {
    const [profil, antworten, fragen] = await Promise.all([
      q<Row | null>(db.from("social_profil").select("*").eq("person_id", ich).maybeSingle()),
      q<Row[]>(db.from("social_antwort").select("*").eq("person_id", ich)),
      q<Row[]>(db.from("social_frage").select("*").eq("aktiv", true).order("reihenfolge")),
    ]);
    const urls = profil?.foto_pfad ? await fotoUrls([profil.foto_pfad]) : {};
    return { profil, antworten, fragen, fotoUrl: profil?.foto_pfad ? urls[profil.foto_pfad] : undefined };
  });

  const [f, setF] = useState<Row>({});
  const [antw, setAntw] = useState<Record<string, string>>({});
  const [foto, setFoto] = useState<{ blob: Blob; url: string } | null>(null);
  const [fotoWeg, setFotoWeg] = useState(false);
  const a = useAktion();

  useEffect(() => {
    if (!d.daten) return;
    const p = d.daten.profil;
    setF(p ?? { sichtbar: false, spitzname: status!.person.anzeigename ?? status!.person.vorname, pronomen: status!.person.pronomen,
                sportarten: [], sprachen: [], behalten: false });
    setAntw(Object.fromEntries(d.daten.antworten.map((x) => [x.frage_code, x.antwort])));
  }, [d.daten, status]);

  const set = (k: string, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const gewaehlt = Object.keys(antw);

  async function fotoWaehlen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]; if (!file) return;
    try {
      const blob = await bildBereinigen(file);
      setFoto({ blob, url: URL.createObjectURL(blob) }); setFotoWeg(false);
    } catch (err) { a.setFehler((err as Error).message); }
  }

  async function speichern() {
    const ok = await a.los(async () => {
      let foto_pfad = fotoWeg ? null : f.foto_pfad ?? null;
      const alt = d.daten?.profil?.foto_pfad as string | undefined;
      if (foto) {
        foto_pfad = `${ich}/${Date.now()}.jpg`;
        const { error } = await db.storage.from("social-fotos").upload(foto_pfad, foto.blob, { contentType: "image/jpeg" });
        if (error) throw error;
      }
      const leer = (v: unknown) => (typeof v === "string" ? v.trim() || null : v);
      const { error } = await db.from("social_profil").upsert({
        person_id: ich, sichtbar: !!f.sichtbar, spitzname: leer(f.spitzname), pronomen: leer(f.pronomen), foto_pfad,
        verein: leer(f.verein), ort: leer(f.ort), sportarten: f.sportarten ?? [], erstmals_dabei: f.erstmals_dabei ?? null,
        instagram: leer((f.instagram ?? "").replace(/^@/, "")), telegram: leer((f.telegram ?? "").replace(/^@/, "")),
        whatsapp: leer(f.whatsapp), bio: leer(f.bio), sprachen: f.sprachen ?? [], behalten: !!f.behalten,
      });
      if (error) throw error;
      if (alt && alt !== foto_pfad) await db.storage.from("social-fotos").remove([alt]);

      const del = await db.from("social_antwort").delete().eq("person_id", ich);
      if (del.error) throw del.error;
      const rows = Object.entries(antw).filter(([, v]) => v.trim()).map(([frage_code, antwort]) => ({ person_id: ich, frage_code, antwort: antwort.trim() }));
      if (rows.length) { const r = await db.from("social_antwort").insert(rows); if (r.error) throw r.error; }
    });
    if (ok) { await neuLaden(); toast(t("Gespeichert", "Saved")); nav("/leute"); }
  }

  async function loeschen() {
    if (!confirm(t("Profil, Foto und Winken wirklich löschen?", "Really delete profile, photo and waves?"))) return;
    const ok = await a.los(async () => {
      if (d.daten?.profil?.foto_pfad) await db.storage.from("social-fotos").remove([d.daten.profil.foto_pfad]);
      const r = await db.from("social_profil").delete().eq("person_id", ich);
      if (r.error) throw r.error;
    });
    if (ok) { await neuLaden(); toast(t("Profil gelöscht", "Profile deleted")); nav("/leute"); }
  }

  if (!d.daten) return <Page title={t("Mein Profil", "My profile")} back="/leute">{d.fehler ? <Fehler text={d.fehler} /> : <Laden />}</Page>;
  const bild = fotoWeg ? undefined : foto?.url ?? d.daten.fotoUrl;

  return (
    <Page title={t("Mein Profil", "My profile")} back="/leute">
      <div className="card">
        <Toggle checked={!!f.sichtbar} onChange={(v) => set("sichtbar", v)} label={t("Profil sichtbar", "Profile visible")}
          hint={f.sichtbar ? t("Personen mit Ticket sehen dein Profil.", "People with a ticket can see your profile.")
                           : t("Niemand sieht dein Profil. Du kannst es in Ruhe vorbereiten.", "Nobody can see your profile. Prepare it in peace.")} />
      </div>
      {d.daten.profil?.ausgeblendet && <Hinweis tone="warn">{t("Das OK hat dein Profil ausgeblendet.", "The organisers have hidden your profile.")}</Hinweis>}
      <p className="muted" style={{ fontSize: 13, margin: "10px 4px" }}>{t("Alles ist freiwillig. Leere Felder werden nicht angezeigt. Deine Ticketdaten und deine SMS-Nummer erscheinen hier nie.",
        "Everything is optional. Empty fields are not shown. Your ticket data and SMS number never appear here.")}</p>

      <div className="section-title">{t("Foto", "Photo")}</div>
      <div className="card row" style={{ flexWrap: "nowrap" }}>
        <div className="avatar avatar-sm" style={{ width: 72, height: 72 }}>{bild ? <img src={bild} alt="" /> : (f.spitzname ?? "?").slice(0, 1)}</div>
        <div className="stack" style={{ flex: 1, gap: 6 }}>
          <label className="btn btn-soft btn-sm">{t("Foto wählen", "Choose photo")}<input type="file" accept="image/*" hidden onChange={fotoWaehlen} /></label>
          {bild && <button className="link" style={{ fontSize: 13 }} onClick={() => { setFoto(null); setFotoWeg(true); }}>{t("Foto entfernen", "Remove photo")}</button>}
          <small>{t("Standortdaten im Bild entfernen wir automatisch.", "We remove location data from the image automatically.")}</small>
        </div>
      </div>

      <div className="section-title">{t("Über dich", "About you")}</div>
      <div className="card">
        <Field label={t("Name", "Name")}><Input value={f.spitzname ?? ""} maxLength={40} onChange={(e) => set("spitzname", e.target.value)} /></Field>
        <Field label={t("Pronomen", "Pronouns")}><Input value={f.pronomen ?? ""} maxLength={30} onChange={(e) => set("pronomen", e.target.value)} /></Field>
        <div className="grid2">
          <Field label={t("Verein", "Club")}><Input value={f.verein ?? ""} maxLength={80} onChange={(e) => set("verein", e.target.value)} /></Field>
          <Field label={t("Wohnort", "Hometown")}><Input value={f.ort ?? ""} maxLength={60} onChange={(e) => set("ort", e.target.value)} /></Field>
        </div>
        <Field label={t("Meine Sportarten", "My sports")} hint={t("Mit Komma trennen", "Separate with commas")}>
          <Input value={(f.sportarten ?? []).join(", ")} onChange={(e) => set("sportarten", e.target.value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 8))} />
        </Field>
        <Field label={t("Sprachen", "Languages")}><Chips multi value={f.sprachen ?? []} onChange={(v) => set("sprachen", v)} options={SPRACHEN.map((x) => ({ value: x, label: x }))} /></Field>
        <Field label={t("Kurz über mich", "Short bio")} hint={`${(f.bio ?? "").length}/160`}><Textarea value={f.bio ?? ""} maxLength={160} onChange={(e) => set("bio", e.target.value)} /></Field>
        <Toggle checked={!!f.erstmals_dabei} onChange={(v) => set("erstmals_dabei", v)} label={t("Ich bin zum ersten Mal dabei", "It's my first time")} />
      </div>

      <div className="section-title">{t("Unnötiges Wissen (max. 3)", "Useless facts (max. 3)")}</div>
      <div className="card">
        {d.daten.fragen.map((fr) => {
          const an = fr.code in antw;
          return (
            <div key={fr.code} style={{ marginBottom: 10 }}>
              <button type="button" className={`chip${an ? " on" : ""}`} disabled={!an && gewaehlt.length >= 3}
                onClick={() => setAntw((x) => { const n = { ...x }; if (an) delete n[fr.code]; else n[fr.code] = ""; return n; })}>
                {lang === "en" ? fr.text_en : fr.text_de}</button>
              {an && <Input style={{ marginTop: 6 }} value={antw[fr.code]} maxLength={140} onChange={(e) => setAntw((x) => ({ ...x, [fr.code]: e.target.value }))} />}
            </div>
          );
        })}
      </div>

      <div className="section-title">{t("Kontakt (freiwillig)", "Contact (optional)")}</div>
      <div className="card">
        <Field label="Instagram"><Input value={f.instagram ?? ""} placeholder="benutzername" onChange={(e) => set("instagram", e.target.value)} /></Field>
        <Field label="Telegram"><Input value={f.telegram ?? ""} placeholder="benutzername" onChange={(e) => set("telegram", e.target.value)} /></Field>
        <Field label="WhatsApp" hint={t("Achtung: Alle mit Ticket sehen diese Nummer. Sie ist unabhängig von deiner SMS-Nummer.",
                                        "Note: everyone with a ticket can see this number. It is separate from your SMS number.")}>
          <Input type="tel" value={f.whatsapp ?? ""} placeholder="+41 79 …" onChange={(e) => set("whatsapp", e.target.value)} />
        </Field>
      </div>

      <div className="card" style={{ marginTop: 14 }}>
        <Toggle checked={!!f.behalten} onChange={(v) => set("behalten", v)} label={t("Profil fürs nächste Jahr behalten", "Keep profile for next year")}
          hint={t("Sonst löschen wir es 30 Tage nach dem Weekend.", "Otherwise we delete it 30 days after the weekend.")} />
      </div>

      <div style={{ margin: "20px 0" }} className="stack">
        <Fehler text={a.fehler} />
        <Btn block onClick={speichern} disabled={a.laeuft}>{a.laeuft ? "…" : t("Speichern", "Save")}</Btn>
        {d.daten.profil && <Btn block variant="danger" onClick={loeschen} disabled={a.laeuft}>{t("Profil löschen", "Delete profile")}</Btn>}
      </div>
    </Page>
  );
}
