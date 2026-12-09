-- =====================================================================
-- SPOWE 2027 – Eventfrog-Sync: Konfiguration
-- Ergänzt 20261208120000_initial_schema.sql
-- =====================================================================

-- Welche Frage im Eventfrog-Formular wohin gehört.
-- Erkannt wird über einen Textteil der Frage (ohne Gross-/Kleinschreibung),
-- weil sich Fragen-IDs von Event zu Event ändern können.
create table eventfrog_feld_mapping (
  id          uuid primary key default gen_random_uuid(),
  frage_enthaelt text not null unique,           -- z. B. 'ins Zimmer'
  ziel        text not null check (ziel in ('zimmer_wunsch', 'ernaehrung', 'allergien', 'pronomen',
                                             'anzeigename', 'interessen', 'anmerkung', 'land')),
  bemerkung   text
);

alter table eventfrog_feld_mapping enable row level security;
create policy ef_mapping_read on eventfrog_feld_mapping for select to authenticated
  using (hat_rolle(array['ok']::rolle[]));
create policy ef_mapping_write on eventfrog_feld_mapping for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));

-- Fragen aus dem Formular 2026 (Screenshots vom 08.12.2026); für 2027 anpassen
insert into eventfrog_feld_mapping (frage_enthaelt, ziel, bemerkung) values
  ('ins Zimmer',            'zimmer_wunsch', '«Mit dieser Person / diesen Personen möchte ich ins Zimmer …»'),
  ('Verpflegung',           'ernaehrung',    '«Verpflegung und Ernährung: Ich möchte mein Essen gerne: vegan / vegetarisch / unspezifisch»'),
  ('Unverträglichkeiten',   'allergien',     '«Ich habe folgende Unverträglichkeiten …»'),
  ('Sportart',              'interessen',    '«Für diese Sportart(en) interessiere ich mich»'),
  ('Weitere Anmerkungen',   'anmerkung',     '«Weitere Anmerkungen, die ich hinzufügen möchte»'),
  ('Pronomen',              'pronomen',      'neu 2027'),
  ('Namensschild',          'anzeigename',   'neu 2027: «Name auf dem Namensschild»');

-- Interessen-Optionen 2026 (Sportarten-Zuordnung pflegt das Programme-Ressort in interesse_option_sportart)
create table eventfrog_interesse_option (
  option_text text primary key
);
alter table eventfrog_interesse_option enable row level security;
create policy ef_option_read on eventfrog_interesse_option for select to authenticated using (true);
create policy ef_option_write on eventfrog_interesse_option for all to authenticated
  using (hat_rolle(array['programme', 'ok']::rolle[])) with check (hat_rolle(array['programme', 'ok']::rolle[]));

insert into eventfrog_interesse_option (option_text) values
  ('Schwimmen'), ('Klettern'), ('Yoga, Pilates, Stretching'), ('Kampfsport, Selbstverteidigung'),
  ('GroupFitness, Dance, Superkondi'), ('Volleyball');
-- weitere Optionen aus dem Formular 2026 ergänzen (Screenshot war abgeschnitten)

-- Sync-Lauf abschliessen (Zähler setzen) – nur service_role
create or replace function schliesse_sync_lauf(p_lauf uuid, p_neu int, p_geaendert int, p_storniert int, p_fehler text)
returns void language sql security definer set search_path = public as $$
  update sync_lauf set beendet_am = now(), neu = p_neu, geaendert = p_geaendert,
                       storniert = p_storniert, fehler = p_fehler
   where id = p_lauf
$$;

revoke execute on function schliesse_sync_lauf(uuid, int, int, int, text) from public, anon, authenticated;
grant execute on function schliesse_sync_lauf(uuid, int, int, int, text) to service_role;
