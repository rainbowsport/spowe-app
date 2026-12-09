-- =====================================================================
-- SPOWE Filzbach 2027 – Event-App
-- Initiales Schema für Supabase (PostgreSQL 15+)
-- Stand: 08.12.2026 · Grundlage: Datenmodell Event-App (Claude Docs)
--
-- Inhalt
--   0  Extensions
--   1  Enums
--   2  Stammdaten: Verein, Sportart, Person, Ticket, Rollen, Profile
--   3  Zimmer
--   4  Programm: Ressourcen, Angebote, Termine, Talents, Material
--   5  Sportbuchung und Warteliste
--   6  Check-in
--   7  Crew, Schichten, Credits
--   8  Gastronomie
--   9  Community (Stufe 3) und Ankündigungen
--  10  Sync und Audit
--  11  Hilfsfunktionen (Login → Person, Rollen)
--  12  Geschäftslogik: Buchen, Stornieren, Nachrücken, Schichten, Credits, Check-in
--  13  Views: Konflikte, Belegung, Fast Lane, Saldo, Küchenexport
--  14  Trigger: geaendert_am, Audit, Credit-Gutschrift
--  15  Row Level Security
--  16  Cron-Jobs
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0  Extensions
-- ---------------------------------------------------------------------
create extension if not exists btree_gist with schema extensions;   -- Exclusion Constraints (Raumkonflikte)
create extension if not exists pg_cron with schema pg_catalog;      -- abgelaufene Wartelisten-Angebote
create extension if not exists pg_trgm with schema extensions;      -- Namensähnlichkeit für Zimmerwünsche
create extension if not exists unaccent with schema extensions;     -- «Müller» = «Mueller» = «Muller»

-- ---------------------------------------------------------------------
-- 1  Enums
-- ---------------------------------------------------------------------
create type sprache            as enum ('de', 'en');
create type ticket_art         as enum ('teilnahme', 'zusatz');
create type ticket_status    as enum ('gueltig', 'storniert', 'uebertragen');
create type rolle              as enum ('gast', 'talent', 'professional_talent', 'crew', 'extended_crew', 'captain',
                                        'hospitality', 'programme', 'finanzen', 'ok', 'admin');
create type einwilligung_art   as enum ('foto', 'community', 'probetraining_kontakt', 'buddy', 'sichtbar_meet_the_clubs', 'sms');
create type ernaehrung         as enum ('alles', 'vegetarisch', 'vegan');
create type anreise_art        as enum ('oev', 'auto', 'velo', 'fahrgemeinschaft', 'andere');

create type zimmer_reserviert  as enum ('frei', 'ok', 'talent', 'crew');
create type sharing_praeferenz as enum ('egal', 'nur_bekannte', 'gemischt_ok', 'gleiche_identitaet');
create type belegung_status    as enum ('vorgeschlagen', 'bestaetigt');
create type belegung_quelle    as enum ('algorithmus', 'manuell');

create type erlebniswelt       as enum ('move', 'explore', 'learn', 'play', 'connect', 'recharge', 'taste', 'celebrate');
create type angebot_format     as enum ('lektion', 'schnupper', 'talk', 'workshop', 'turnier', 'outdoor', 'free_play', 'abend');
create type niveau             as enum ('alle', 'einsteiger', 'mittel', 'fortgeschritten');
create type kurssprache        as enum ('de', 'en', 'bilingual');
create type angebot_status     as enum ('vorgeschlagen', 'in_pruefung', 'abgestimmt', 'bestaetigt', 'abgesagt');
create type termin_typ         as enum ('programm', 'sperre');
create type termin_status      as enum ('eingeplant', 'veroeffentlicht', 'buchbar', 'laufend', 'durchgefuehrt', 'abgesagt', 'ersetzt');
create type talent_rolle       as enum ('lead', 'co', 'assistenz');
create type sportart_status    as enum ('bewaehrt', 'neu', 'potenziell');

create type buchung_status     as enum ('gebucht', 'warteliste', 'angeboten', 'verfallen', 'storniert', 'no_show', 'anwesend');

create type checkin_status     as enum ('offen', 'eingecheckt', 'help_desk', 'ausgecheckt');
create type checkin_lane       as enum ('fast', 'help', 'talent_crew');

create type crew_antwort       as enum ('ja', 'vielleicht', 'nein');
create type crew_aufgabe       as enum ('check_in', 'welcome', 'bar', 'games', 'material', 'aufbau', 'abbau', 'eingang', 'springer');
create type einteilung_status  as enum ('gebucht', 'bestaetigt', 'erschienen', 'nicht_erschienen', 'getauscht', 'storniert');
create type credit_quelle      as enum ('schicht', 'einloesung_bar', 'auszahlung', 'spende', 'korrektur');

create type mahlzeit_art       as enum ('fruehstueck', 'mittag', 'abend');
create type wahl_status        as enum ('gebucht', 'storniert');

-- ---------------------------------------------------------------------
-- 2  Stammdaten
-- ---------------------------------------------------------------------
create table verein (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null,
  stadt              text,
  land               char(2),                       -- ISO 3166-1 alpha-2
  logo_url           text,
  website            text,
  sportarten         text,
  mitglieder_ca      int,
  kontakt_person_id  uuid,                          -- FK unten, nach person
  profil_freigegeben boolean not null default false,
  erstellt_am        timestamptz not null default now(),
  geaendert_am       timestamptz not null default now()
);

create table sportart (
  id             uuid primary key default gen_random_uuid(),
  name_de        text not null,
  name_en        text not null,
  ist_rsz_gruppe boolean not null default false,
  status         sportart_status not null default 'bewaehrt'
);

create table person (
  id               uuid primary key default gen_random_uuid(),
  auth_user_id     uuid unique references auth.users (id) on delete set null,  -- Magic-Link-Login
  vorname          text not null,
  nachname         text not null,
  anzeigename      text,
  email            text not null,
  telefon          text,
  sprache          sprache not null default 'de',
  pronomen         text,
  herkunftsland    char(2),
  verein_id        uuid references verein (id) on delete set null,
  ist_mitglied_rsz boolean,
  erstmals_dabei   boolean,
  rabattcode       text unique,                     -- persönlicher Eventfrog-Code (Talents, OK, Extended Crew)
  erstellt_am      timestamptz not null default now(),
  geaendert_am     timestamptz not null default now()
);
create unique index person_email_uq on person (lower(email));

alter table verein
  add constraint verein_kontakt_fk foreign key (kontakt_person_id) references person (id) on delete set null;

-- Nächte des Weekends: datum = Anreisetag der Nacht (2027-09-24 = Freitag auf Samstag)
create table nacht (
  datum       date primary key,
  bezeichnung text not null
);

-- Physische Zimmerkategorien des SZK (Standard 3er, Comfort 2er, Hotel 2er, Einzel)
create table zimmer_kategorie (
  code    text primary key,                          -- 'standard', 'comfort', 'hotel', 'einzel'
  name_de text not null,
  name_en text,
  betten  int not null check (betten > 0),
  bad     text not null check (bad in ('im_zimmer', 'flur'))
);

-- Jede Eventfrog-Ticketkategorie wird hier auf ihre Wirkung in der App abgebildet.
-- Neue Kategorie in Eventfrog → eine Zeile hier, kein Code.
--   art 'teilnahme': das eigentliche Ticket (eines pro Person)
--   art 'zusatz':    BLS-Kurs, Essens-Upgrade … (beliebig viele, hängen an der Person)
create table ticket_kategorie_def (
  id                     uuid primary key default gen_random_uuid(),
  eventfrog_kategorie_id text unique,
  name                   text not null unique,
  art                    ticket_art not null default 'teilnahme',
  rolle                  rolle,                      -- nur bei Teilnahme; Zusätze ändern keine Rolle
  mit_uebernachtung      boolean not null default true,
  zimmer_kategorie       text references zimmer_kategorie (code),   -- gebuchte Zimmerkategorie
  zimmer_exklusiv        boolean not null default false,            -- Zimmer allein (z. B. Hotel als Einzelzimmer)
  termin_id              uuid,                       -- Zusatz mit Termin (BLS-Kurs) → automatische Buchung; FK unten
  mahlzeit_option_id     uuid,                       -- Zusatz Essens-Upgrade → automatische Mahlzeitwahl; FK unten
  gueltig_von            timestamptz not null,       -- Zeitfenster für Sportbuchung und Check-in
  gueltig_bis            timestamptz not null,
  aktiv                  boolean not null default true,
  check (gueltig_bis > gueltig_von),
  check (art = 'zusatz' or rolle is not null),
  check (not mit_uebernachtung or art = 'zusatz' or zimmer_kategorie is not null)
);

create table ticket_kategorie_nacht (
  kategorie_id uuid not null references ticket_kategorie_def (id) on delete cascade,
  nacht        date not null references nacht (datum) on delete cascade,
  primary key (kategorie_id, nacht)
);

-- Spiegel aus Eventfrog: wird nur vom Sync (service_role) oder vom OK geschrieben
create table ticket (
  id                  uuid primary key default gen_random_uuid(),
  eventfrog_ticket_nr text not null unique,          -- bei App-Tickets (z. B. Professional Talent): 'APP-…'
  eventfrog_order_id  text,
  person_id           uuid references person (id) on delete set null,
  kategorie_id        uuid not null references ticket_kategorie_def (id),
  status              ticket_status not null default 'gueltig',
  preis_chf           numeric(8,2),
  rabattcode          text,                          -- im Kauf verwendeter Code, Schlüssel für die Zuordnung
  bezahlt_am          timestamptz,
  anmerkung           text,                          -- «Weitere Anmerkungen» aus dem Formular, nur Hospitality
  formular            jsonb,                         -- zuletzt übernommene, normalisierte Formularangaben (ohne Adresse)
  letzter_sync        timestamptz not null default now()
);
create index ticket_person_idx on ticket (person_id);

-- Abweichender Aufenthalt, z. B. Talent nur Freitag auf Samstag
create table aufenthalt_abweichung (
  person_id    uuid not null references person (id) on delete cascade,
  nacht        date not null references nacht (datum) on delete cascade,
  uebernachtet boolean not null,
  bemerkung    text,
  primary key (person_id, nacht)
);

create table rolle_zuordnung (
  id         uuid primary key default gen_random_uuid(),
  person_id  uuid not null references person (id) on delete cascade,
  rolle      rolle not null,
  bereich    text,                                  -- z. B. 'bar', 'welcome', 'check_in'
  gueltig_ab timestamptz not null default now(),
  unique nulls not distinct (person_id, rolle, bereich)
);

create table profil_logistik (
  person_id                    uuid primary key references person (id) on delete cascade,
  anreise_art                  anreise_art,
  ankunft_ca                   timestamptz,
  abreise_ca                   timestamptz,
  velo_lagerung                boolean not null default false,
  parkplatz                    boolean not null default false,
  pre_checkin_abgeschlossen_am timestamptz,
  geaendert_am                 timestamptz not null default now()
);

-- Sensible Angaben: eigene Tabelle, eigene Rechte, kurze Löschfrist
create table profil_sensibel (
  person_id             uuid primary key references person (id) on delete cascade,
  ernaehrung            ernaehrung not null default 'alles',
  allergien             text,
  unterstuetzungsbedarf text,
  geaendert_am          timestamptz not null default now()
);

-- Jede Änderung = neue Zeile; gültig ist die jüngste pro Art
create table einwilligung (
  id        uuid primary key default gen_random_uuid(),
  person_id uuid not null references person (id) on delete cascade,
  art       einwilligung_art not null,
  erteilt   boolean not null,
  zeitpunkt timestamptz not null default now()
);
create index einwilligung_person_art_idx on einwilligung (person_id, art, zeitpunkt desc);

create table interesse_sportgruppe (
  person_id   uuid not null references person (id) on delete cascade,
  sportart_id uuid not null references sportart (id) on delete cascade,
  primary key (person_id, sportart_id)
);

-- Interessen aus dem Eventfrog-Formular: Optionen wie «Yoga, Pilates, Stretching» (Rohwerte)
create table interesse_eventfrog (
  person_id   uuid not null references person (id) on delete cascade,
  option_text text not null,
  primary key (person_id, option_text)
);

-- Zuordnung jeder Eventfrog-Option zu einer oder mehreren Sportarten
create table interesse_option_sportart (
  option_text text not null,
  sportart_id uuid not null references sportart (id) on delete cascade,
  primary key (option_text, sportart_id)
);

-- ---------------------------------------------------------------------
-- 3  Zimmer
-- ---------------------------------------------------------------------
create table zimmer (
  id              uuid primary key default gen_random_uuid(),
  nummer          text not null unique,             -- nie öffentlich anzeigen
  gebaeude        text,
  stock           text,
  kategorie       text not null references zimmer_kategorie (code),
  betten          int not null check (betten > 0),
  barrierefrei    boolean not null default false,
  ruhig           boolean not null default false,
  reserviert_fuer zimmer_reserviert not null default 'frei',
  bemerkung       text
);

create table zimmer_wunsch (
  person_id               uuid primary key references person (id) on delete cascade,
  wunsch_freitext         text,                     -- aus dem Eventfrog-Formular, z. B. «Muster Hans, Lea Beispiel»
  sharing_praeferenz      sharing_praeferenz not null default 'egal',
  einzelzimmer_gewuenscht boolean not null default false,
  ruhebeduerfnis          boolean not null default false,
  barrierefrei_noetig     boolean not null default false,
  geaendert_am            timestamptz not null default now()
);

-- Aus dem Freitext erkannte Wunschpersonen. Die Funktion schlage_zimmer_matches_vor()
-- erzeugt Vorschläge per Namensähnlichkeit; Hospitality bestätigt oder verwirft.
create table zimmer_wunsch_match (
  person_id        uuid not null references person (id) on delete cascade,
  wunsch_person_id uuid not null references person (id) on delete cascade,
  erkannter_name   text,                            -- Teil des Freitexts, der gepasst hat
  aehnlichkeit     real,
  status           text not null default 'vorschlag' check (status in ('vorschlag', 'bestaetigt', 'verworfen')),
  geaendert_am     timestamptz not null default now(),
  primary key (person_id, wunsch_person_id),
  check (person_id <> wunsch_person_id)
);

-- Belegung pro Nacht: eine Person hat pro Nacht höchstens ein Bett
create table zimmer_belegung (
  id                       uuid primary key default gen_random_uuid(),
  zimmer_id                uuid not null references zimmer (id) on delete cascade,
  person_id                uuid not null references person (id) on delete cascade,
  nacht                    date not null references nacht (datum) on delete cascade,
  bett_nr                  int,
  status                   belegung_status not null default 'vorgeschlagen',
  quelle                   belegung_quelle not null default 'manuell',
  kategorie_abweichung_ok  boolean not null default false,   -- bewusstes Upgrade/Downgrade durch Hospitality
  bestaetigt_von           uuid references person (id),
  bestaetigt_am            timestamptz,
  unique (person_id, nacht),
  unique (zimmer_id, nacht, bett_nr)
);

-- Schlüssel pro Person, nicht pro Nacht
create table zimmer_schluessel (
  person_id      uuid primary key references person (id) on delete cascade,
  zimmer_id      uuid not null references zimmer (id) on delete cascade,
  schluessel_nr  text,
  ausgegeben_am  timestamptz,
  zurueck_am     timestamptz
);

-- Prüft pro Nacht: Betten, gebuchte Zimmerkategorie und «Zimmer allein»
-- (Trigger, weil eine Check-Constraint keine anderen Zeilen sieht)
create or replace function pruefe_zimmer_belegung() returns trigger
language plpgsql as $$
declare
  v_zimmer     zimmer;
  v_belegt     int;
  v_kat        text;
  v_exklusiv   boolean;
begin
  select * into v_zimmer from zimmer where id = new.zimmer_id for update;

  select count(*) into v_belegt from zimmer_belegung
   where zimmer_id = new.zimmer_id and nacht = new.nacht and id <> new.id;
  if v_belegt + 1 > v_zimmer.betten then
    raise exception 'Zimmer % ist in der Nacht % voll (% Betten)', v_zimmer.nummer, new.nacht, v_zimmer.betten;
  end if;

  -- gebuchte Kategorie der Person (aus dem Teilnahmeticket)
  select k.zimmer_kategorie, k.zimmer_exklusiv into v_kat, v_exklusiv
    from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
   where t.person_id = new.person_id and t.status = 'gueltig' and k.art = 'teilnahme'
   limit 1;

  if v_kat is not null and v_kat <> v_zimmer.kategorie and not new.kategorie_abweichung_ok then
    raise exception 'Zimmer % ist Kategorie «%», gebucht ist «%» (für ein bewusstes Upgrade kategorie_abweichung_ok setzen)',
      v_zimmer.nummer, v_zimmer.kategorie, v_kat;
  end if;

  -- «Zimmer allein»: niemand sonst in dieser Nacht, und niemand kommt zu einer exklusiven Person dazu
  if coalesce(v_exklusiv, false) and v_belegt > 0 then
    raise exception 'Zimmer % ist gebucht als Einzelzimmer, aber in der Nacht % schon belegt', v_zimmer.nummer, new.nacht;
  end if;
  if exists (select 1 from zimmer_belegung zb
               join ticket t on t.person_id = zb.person_id and t.status = 'gueltig'
               join ticket_kategorie_def k on k.id = t.kategorie_id and k.art = 'teilnahme' and k.zimmer_exklusiv
              where zb.zimmer_id = new.zimmer_id and zb.nacht = new.nacht and zb.id <> new.id) then
    raise exception 'Zimmer % ist in der Nacht % als Einzelzimmer vergeben', v_zimmer.nummer, new.nacht;
  end if;
  return new;
end $$;

create trigger zimmer_belegung_pruefen
  before insert or update of zimmer_id, nacht, kategorie_abweichung_ok on zimmer_belegung
  for each row execute function pruefe_zimmer_belegung();

-- ---------------------------------------------------------------------
-- 4  Programm
-- ---------------------------------------------------------------------
create table ressource (
  id                  uuid primary key default gen_random_uuid(),
  name                text not null unique,          -- Halle 1–9, Kletterwand, Theorieraum 1–4, Hallenbad, Outdoor …
  typ                 text not null,                 -- halle, kletterwand, theorie, bad, outdoor, restaurant
  kapazitaet_personen int,
  boden               text,
  laerm               boolean not null default false,
  barrierefrei        boolean not null default false,
  teil_von_id         uuid references ressource (id) on delete set null  -- kombinierte Hallen
);

create table ressource_oeffnung (
  id           uuid primary key default gen_random_uuid(),
  ressource_id uuid not null references ressource (id) on delete cascade,
  von          timestamptz not null,
  bis          timestamptz not null,
  check (bis > von)
);

create table angebot (
  id                    uuid primary key default gen_random_uuid(),
  titel_de              text not null,
  titel_en              text,
  beschreibung_de       text,
  beschreibung_en       text,
  erlebniswelt          erlebniswelt not null,
  sportart_id           uuid references sportart (id) on delete set null,
  format                angebot_format not null default 'lektion',
  niveau                niveau not null default 'alle',
  kurssprache           kurssprache not null default 'de',
  dauer_min             int not null default 50 check (dauer_min > 0),
  min_tn                int,
  max_tn                int,
  buchungspflichtig     boolean not null default true,
  sicherheitskritisch   boolean not null default false,  -- kein automatisches Nachrücken
  wetter_alternative_id uuid references angebot (id) on delete set null,
  wetter_alternative_text text,                     -- Vorschlag des Talents in Worten
  wiederholungen_gewuenscht int not null default 1 check (wiederholungen_gewuenscht between 1 and 10),
  raumwunsch            text,
  material_bedarf       text,
  aufbau_min            int not null default 0,
  sicherheit_hinweis    text,
  status                angebot_status not null default 'vorgeschlagen',
  eingereicht_von       uuid references person (id) on delete set null,   -- Talent, das das Angebot erfasst hat
  verantwortlich_id     uuid references person (id) on delete set null,
  erstellt_am           timestamptz not null default now(),
  geaendert_am          timestamptz not null default now(),
  check (max_tn is null or min_tn is null or max_tn >= min_tn)
);

create table termin (
  id                     uuid primary key default gen_random_uuid(),
  typ                    termin_typ not null default 'programm',
  angebot_id             uuid references angebot (id) on delete restrict,
  bezeichnung            text,                       -- für Sperren: «Mittagessen», «Partyaufbau»
  start                  timestamptz not null,
  ende                   timestamptz not null,
  wechsel_bis            timestamptz not null,       -- ende + 10 Min., per Trigger gesetzt
  ressource_id           uuid references ressource (id) on delete restrict,
  kapazitaet             int check (kapazitaet is null or kapazitaet >= 0),
  status                 termin_status not null default 'eingeplant',
  ersatz_fuer_termin_id  uuid references termin (id) on delete set null,
  buchbar_ab             timestamptz,
  erstellt_am            timestamptz not null default now(),
  geaendert_am           timestamptz not null default now(),
  check (ende > start),
  check ((typ = 'programm' and angebot_id is not null) or (typ = 'sperre' and angebot_id is null)),
  -- Regel 1 + 5: kein Raum doppelt, 10 Min. Wechselzeit (abgesagte/ersetzte zählen nicht)
  constraint termin_raum_konflikt exclude using gist (
    ressource_id with =,
    tstzrange(start, wechsel_bis) with &&
  ) where (ressource_id is not null and status not in ('abgesagt', 'ersetzt'))
);

-- Wechselzeit als eigene Spalte: timestamptz + interval ist nicht IMMUTABLE und
-- darf deshalb nicht direkt in der Exclusion Constraint stehen
create or replace function setze_wechselzeit() returns trigger
language plpgsql as $$
begin new.wechsel_bis := new.ende + interval '10 minutes'; return new; end $$;

create trigger termin_wechselzeit
  before insert or update of ende on termin
  for each row execute function setze_wechselzeit();
create index termin_angebot_idx on termin (angebot_id);
create index termin_zeit_idx on termin using gist (tstzrange(start, ende));

create table termin_talent (
  termin_id          uuid not null references termin (id) on delete cascade,
  person_id          uuid not null references person (id) on delete cascade,
  rolle              talent_rolle not null default 'lead',
  bestaetigt_am      timestamptz,
  rueckbestaetigt_am timestamptz,
  primary key (termin_id, person_id)
);

-- Profil des Talents (eine Zeile pro Talent): Qualifikation und Wunschkonditionen.
-- Honorare und Bankdaten liegen NICHT hier.
create table talent_profil (
  person_id          uuid primary key references person (id) on delete cascade,
  qualifikation      text,
  kurzbio_de         text,
  kurzbio_en         text,
  wunsch_konditionen text,
  forms_antwort_id   text,                            -- Herkunft aus Microsoft Forms (Phase 1)
  eingeladen_am      timestamptz,
  eingeladen_von     uuid references person (id),
  geaendert_am       timestamptz not null default now()
);

create table talent_verfuegbarkeit (
  id        uuid primary key default gen_random_uuid(),
  person_id uuid not null references person (id) on delete cascade,
  von       timestamptz not null,
  bis       timestamptz not null,
  check (bis > von)
);

create table material (
  id      uuid primary key default gen_random_uuid(),
  name    text not null unique,
  bestand int not null default 0 check (bestand >= 0)
);

create table termin_material (
  termin_id   uuid not null references termin (id) on delete cascade,
  material_id uuid not null references material (id) on delete cascade,
  menge       int not null check (menge > 0),
  primary key (termin_id, material_id)
);

-- ---------------------------------------------------------------------
-- 5  Sportbuchung und Warteliste
-- ---------------------------------------------------------------------
create table buchungsphase (
  id                       uuid primary key default gen_random_uuid(),
  name                     text not null unique,       -- 'erstbuchung', 'frei', 'live'
  von                      timestamptz not null,
  bis                      timestamptz not null,
  max_buchungen_pro_person int,                        -- null = unbegrenzt
  nachrueck_frist          interval not null default interval '2 hours',
  aktiv                    boolean not null default true,
  check (bis > von)
);

create table buchung (
  id             uuid primary key default gen_random_uuid(),
  termin_id      uuid not null references termin (id) on delete cascade,
  person_id      uuid not null references person (id) on delete cascade,
  status         buchung_status not null,
  warteliste_pos int,
  angeboten_bis  timestamptz,
  phase          text,
  erstellt_am    timestamptz not null default now(),
  geaendert_am   timestamptz not null default now(),
  unique (termin_id, person_id),
  check ((status = 'warteliste') = (warteliste_pos is not null)),
  check ((status = 'angeboten') = (angeboten_bis is not null))
);
create index buchung_person_idx on buchung (person_id, status);
create index buchung_termin_idx on buchung (termin_id, status, warteliste_pos);

-- Favoriten bei der Anmeldung (Nachfrageindikator, keine Reservation)
create table interesse (
  person_id  uuid not null references person (id) on delete cascade,
  angebot_id uuid not null references angebot (id) on delete cascade,
  rang       int not null check (rang between 1 and 5),
  primary key (person_id, angebot_id),
  unique (person_id, rang)
);

-- ---------------------------------------------------------------------
-- 6  Check-in
-- ---------------------------------------------------------------------
create table checkin (
  person_id      uuid primary key references person (id) on delete cascade,
  status         checkin_status not null default 'offen',
  lane           checkin_lane,
  eingecheckt_am timestamptz,
  von_person_id  uuid references person (id),
  ausgecheckt_am timestamptz,
  offene_punkte  text,
  geaendert_am   timestamptz not null default now()
);

create table checkin_item (
  code            text primary key,                  -- 'schluessel', 'badge', 'welcome_kit', 'crew_shirt', 'lanyard'
  name            text not null,
  gilt_fuer_rolle rolle                              -- null = alle
);

create table checkin_item_ausgabe (
  person_id      uuid not null references person (id) on delete cascade,
  item_code      text not null references checkin_item (code) on delete cascade,
  ausgegeben_am  timestamptz not null default now(),
  von_person_id  uuid references person (id),
  primary key (person_id, item_code)
);

-- ---------------------------------------------------------------------
-- 7  Crew, Schichten, Credits
-- ---------------------------------------------------------------------
create table crew_bereitschaft (
  person_id           uuid primary key references person (id) on delete cascade,
  antwort             crew_antwort not null,
  aufgaben_praeferenz crew_aufgabe[] not null default '{}',
  zeitbudget_min      int,
  geaendert_am        timestamptz not null default now()
);

create table schicht (
  id               uuid primary key default gen_random_uuid(),
  aufgabe          crew_aufgabe not null,
  ort_ressource_id uuid references ressource (id) on delete set null,
  start            timestamptz not null,
  ende             timestamptz not null,
  benoetigt        int not null check (benoetigt > 0),
  captain_id       uuid references person (id) on delete set null,
  briefing_text    text,
  check (ende > start)
);

create table schicht_einteilung (
  id                uuid primary key default gen_random_uuid(),
  schicht_id        uuid not null references schicht (id) on delete cascade,
  person_id         uuid not null references person (id) on delete cascade,
  status            einteilung_status not null default 'gebucht',
  bestaetigt_von    uuid references person (id),
  bestaetigt_am     timestamptz,
  effektive_minuten int check (effektive_minuten is null or effektive_minuten >= 0),
  unique (schicht_id, person_id)
);

-- Vorschlag S. 8: bis 30 Min. CHF 5, bis 60 CHF 10, bis 90 CHF 15, bis 120 CHF 20 (OK-Entscheid)
create table credit_regel (
  bis_minuten int primary key check (bis_minuten > 0),
  betrag_chf  numeric(8,2) not null check (betrag_chf >= 0)
);

-- Kontobuchungen: nie ändern, nur neue Zeilen (Korrektur = Gegenbuchung)
create table credit_buchung (
  id                    uuid primary key default gen_random_uuid(),
  person_id             uuid not null references person (id) on delete restrict,
  betrag_chf            numeric(8,2) not null check (betrag_chf <> 0),
  quelle                credit_quelle not null,
  schicht_einteilung_id uuid unique references schicht_einteilung (id) on delete restrict,  -- ein Einsatz, eine Gutschrift
  bemerkung             text,
  erfasst_von           uuid references person (id),
  erfasst_am            timestamptz not null default now()
);
create index credit_buchung_person_idx on credit_buchung (person_id);

-- ---------------------------------------------------------------------
-- 8  Gastronomie
-- ---------------------------------------------------------------------
create table mahlzeit (
  id           uuid primary key default gen_random_uuid(),
  tag          date not null,
  art          mahlzeit_art not null,
  standard_ort text not null default 'Restaurant Panorama',
  start        timestamptz not null,
  ende         timestamptz not null,
  unique (tag, art)
);

-- Welche Mahlzeiten eine Ticketkategorie enthält (Wochenende = alle, Tagesticket = einzelne)
create table ticket_kategorie_mahlzeit (
  kategorie_id uuid not null references ticket_kategorie_def (id) on delete cascade,
  mahlzeit_id  uuid not null references mahlzeit (id) on delete cascade,
  primary key (kategorie_id, mahlzeit_id)
);

create table mahlzeit_option (
  id           uuid primary key default gen_random_uuid(),
  mahlzeit_id  uuid not null references mahlzeit (id) on delete cascade,
  name_de      text not null,
  name_en      text,
  ort          text,
  kontingent   int check (kontingent is null or kontingent >= 0),
  aufpreis_chf numeric(8,2) not null default 0,
  buchbar_bis  timestamptz
);

alter table ticket_kategorie_def
  add constraint kat_termin_fk  foreign key (termin_id) references termin (id) on delete set null,
  add constraint kat_option_fk  foreign key (mahlzeit_option_id) references mahlzeit_option (id) on delete set null;

create table mahlzeit_wahl (
  person_id   uuid not null references person (id) on delete cascade,
  mahlzeit_id uuid not null references mahlzeit (id) on delete cascade,
  option_id   uuid references mahlzeit_option (id) on delete set null,  -- null = Standard
  status      wahl_status not null default 'gebucht',
  gebucht_am  timestamptz not null default now(),
  primary key (person_id, mahlzeit_id)                                   -- keine Doppelverpflegung
);

-- ---------------------------------------------------------------------
-- 9  Community (Stufe 3) und Ankündigungen (Stufe 1)
-- ---------------------------------------------------------------------
create table ankuendigung (
  id          uuid primary key default gen_random_uuid(),
  titel_de    text not null,
  titel_en    text,
  text_de     text,
  text_en     text,
  gueltig_ab  timestamptz not null default now(),
  gueltig_bis timestamptz,
  prioritaet  int not null default 0,
  erstellt_von uuid references person (id)
);

create table buddy_paar (
  buddy_person_id uuid not null references person (id) on delete cascade,
  neu_person_id   uuid not null references person (id) on delete cascade,
  status          text not null default 'vorgeschlagen' check (status in ('vorgeschlagen', 'bestaetigt', 'beendet')),
  primary key (buddy_person_id, neu_person_id)
);

create table feedback (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid references person (id) on delete set null,   -- null = anonym
  termin_id   uuid references termin (id) on delete set null,
  bereich     text,
  bewertung   int check (bewertung between 1 and 5),
  text        text,
  erstellt_am timestamptz not null default now()
);

create table passport_aufgabe (
  code    text primary key,
  name_de text not null,
  name_en text
);

create table passport_erledigt (
  person_id   uuid not null references person (id) on delete cascade,
  code        text not null references passport_aufgabe (code) on delete cascade,
  erledigt_am timestamptz not null default now(),
  primary key (person_id, code)
);

create table fundsache (
  id           uuid primary key default gen_random_uuid(),
  beschreibung text not null,
  fundort      text,
  foto_url     text,
  status       text not null default 'gefunden' check (status in ('gefunden', 'abgeholt')),
  erfasst_am   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 10  Sync und Audit
-- ---------------------------------------------------------------------
create table sync_lauf (
  id          uuid primary key default gen_random_uuid(),
  gestartet_am timestamptz not null default now(),
  beendet_am  timestamptz,
  quelle      text not null check (quelle in ('api', 'csv')),
  neu         int not null default 0,
  geaendert   int not null default 0,
  storniert   int not null default 0,
  fehler      text
);

-- Fälle, die der Sync nicht selbst entscheidet (E-Mail doppelt, Ticket ohne Person …)
create table sync_klaerung (
  id                  uuid primary key default gen_random_uuid(),
  sync_lauf_id        uuid references sync_lauf (id) on delete cascade,
  eventfrog_ticket_nr text,
  problem             text not null,
  erledigt_am         timestamptz,
  erledigt_von        uuid references person (id)
);

create table audit_log (
  id          bigint generated always as identity primary key,
  tabelle     text not null,
  datensatz_id text,
  aktion      text not null,
  alt         jsonb,
  neu         jsonb,
  person_id   uuid,
  zeitpunkt   timestamptz not null default now()
);
create index audit_log_tabelle_idx on audit_log (tabelle, datensatz_id);

-- ---------------------------------------------------------------------
-- 11  Hilfsfunktionen
-- ---------------------------------------------------------------------
create or replace function current_person_id() returns uuid
language sql stable security definer set search_path = public as $$
  select id from person where auth_user_id = auth.uid()
$$;

create or replace function hat_rolle(p_rollen rolle[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from rolle_zuordnung
     where person_id = current_person_id()
       and rolle = any (p_rollen || array['admin']::rolle[])
  )
$$;

create or replace function hat_rolle_bereich(p_rolle rolle, p_bereich text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from rolle_zuordnung
     where person_id = current_person_id()
       and ((rolle = p_rolle and bereich = p_bereich) or rolle in ('ok', 'admin'))
  )
$$;

-- Login mit Magic Link: verknüpft den Auth-User mit der Person aus dem Eventfrog-Import
create or replace function verknuepfe_login() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update person set auth_user_id = new.id
   where lower(email) = lower(new.email) and auth_user_id is null;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function verknuepfe_login();

-- Ist die Person zu dieser Zeit schon belegt (Sport, Schicht, Talent-Einsatz)?
create or replace function person_belegt(p_person uuid, p_von timestamptz, p_bis timestamptz,
                                         p_ausser_termin uuid default null, p_ausser_schicht uuid default null)
returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select 'Sportbuchung: ' || coalesce(a.titel_de, t.bezeichnung)
       from buchung b join termin t on t.id = b.termin_id left join angebot a on a.id = t.angebot_id
      where b.person_id = p_person and b.status in ('gebucht', 'angeboten')
        and t.id is distinct from p_ausser_termin
        and tstzrange(t.start, t.ende) && tstzrange(p_von, p_bis)
      limit 1),
    (select 'Crew-Schicht: ' || s.aufgabe::text
       from schicht_einteilung e join schicht s on s.id = e.schicht_id
      where e.person_id = p_person and e.status in ('gebucht', 'bestaetigt')
        and s.id is distinct from p_ausser_schicht
        and tstzrange(s.start, s.ende) && tstzrange(p_von, p_bis)
      limit 1),
    (select 'Talent-Einsatz: ' || a.titel_de
       from termin_talent tt join termin t on t.id = tt.termin_id join angebot a on a.id = t.angebot_id
      where tt.person_id = p_person and t.status not in ('abgesagt', 'ersetzt')
        and t.id is distinct from p_ausser_termin
        and tstzrange(t.start, t.ende) && tstzrange(p_von, p_bis)
      limit 1)
  )
$$;

-- ---------------------------------------------------------------------
-- 12  Geschäftslogik
--     Schreibzugriffe auf buchung, schicht_einteilung und credit_buchung
--     laufen ausschliesslich über diese Funktionen (RLS erlaubt keine
--     direkten Inserts/Updates durch Gäste).
-- ---------------------------------------------------------------------

-- Nächste Person(en) der Warteliste anbieten, solange Plätze frei sind
create or replace function naechste_anbieten(p_termin uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_termin  termin;
  v_kap     int;
  v_belegt  int;
  v_frist   interval;
  v_next    uuid;
  v_anzahl  int := 0;
begin
  select * into v_termin from termin where id = p_termin for update;
  if (select sicherheitskritisch from angebot where id = v_termin.angebot_id) then
    return 0;                                   -- Programme Captain gibt manuell frei
  end if;
  v_kap := coalesce(v_termin.kapazitaet, (select max_tn from angebot where id = v_termin.angebot_id));
  if v_kap is null then return 0; end if;

  select coalesce((select nachrueck_frist from buchungsphase
                    where aktiv and now() >= von and now() < bis order by von desc limit 1),
                  interval '2 hours')
    into v_frist;

  loop
    select count(*) into v_belegt from buchung
     where termin_id = p_termin and status in ('gebucht', 'angeboten');
    exit when v_belegt >= v_kap;

    select id into v_next from buchung
     where termin_id = p_termin and status = 'warteliste'
     order by warteliste_pos limit 1;
    exit when v_next is null;

    update buchung
       set status = 'angeboten', warteliste_pos = null,
           angeboten_bis = least(now() + v_frist, v_termin.start),
           geaendert_am = now()
     where id = v_next;
    v_anzahl := v_anzahl + 1;
    v_next := null;
  end loop;
  return v_anzahl;    -- E-Mail/Push: Database Webhook auf buchung.status = 'angeboten'
end $$;

-- Termin buchen (oder auf die Warteliste)
create or replace function buche_termin(p_termin uuid) returns buchung
language plpgsql security definer set search_path = public as $$
declare
  v_person   uuid := current_person_id();
  v_termin   termin;
  v_angebot  angebot;
  v_phase    buchungsphase;
  v_kap      int;
  v_belegt   int;
  v_anzahl   int;
  v_konflikt text;
  v_status   buchung_status;
  v_pos      int;
  v_result   buchung;
begin
  if v_person is null then
    raise exception 'Kein Profil zu diesem Login gefunden';
  end if;
  if not exists (select 1 from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
                  where t.person_id = v_person and t.status = 'gueltig' and k.art = 'teilnahme') then
    raise exception 'Kein gültiges Ticket';
  end if;

  -- Zeilensperre: gleichzeitige Buchungen auf denselben Termin laufen nacheinander
  select * into v_termin from termin where id = p_termin for update;
  if not found then raise exception 'Termin nicht gefunden'; end if;
  if v_termin.status <> 'buchbar' then raise exception 'Termin ist nicht buchbar'; end if;

  -- Tagesgäste: nur Termine im Zeitfenster ihres Tickets
  if not exists (select 1 from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
                  where t.person_id = v_person and t.status = 'gueltig' and k.art = 'teilnahme'
                    and v_termin.start >= k.gueltig_von and v_termin.ende <= k.gueltig_bis) then
    raise exception 'Dieser Termin liegt ausserhalb deines Tickets';
  end if;
  if v_termin.buchbar_ab is not null and now() < v_termin.buchbar_ab then
    raise exception 'Buchung ab % möglich', v_termin.buchbar_ab;
  end if;
  select * into v_angebot from angebot where id = v_termin.angebot_id;
  if not v_angebot.buchungspflichtig then raise exception 'Für dieses Angebot ist keine Buchung nötig'; end if;

  select * into v_phase from buchungsphase
   where aktiv and now() >= von and now() < bis order by von desc limit 1;
  if not found then raise exception 'Zurzeit ist keine Buchungsphase offen'; end if;

  if exists (select 1 from buchung where termin_id = p_termin and person_id = v_person
              and status in ('gebucht', 'warteliste', 'angeboten')) then
    raise exception 'Du bist für diesen Termin schon angemeldet';
  end if;

  if v_phase.max_buchungen_pro_person is not null then
    select count(*) into v_anzahl from buchung
     where person_id = v_person and status in ('gebucht', 'warteliste', 'angeboten');
    if v_anzahl >= v_phase.max_buchungen_pro_person then
      raise exception 'In der Phase «%» sind höchstens % Buchungen möglich', v_phase.name, v_phase.max_buchungen_pro_person;
    end if;
  end if;

  v_konflikt := person_belegt(v_person, v_termin.start, v_termin.ende, p_termin);
  if v_konflikt is not null then
    raise exception 'Überschneidung mit %', v_konflikt;
  end if;

  v_kap := coalesce(v_termin.kapazitaet, v_angebot.max_tn);
  select count(*) into v_belegt from buchung
   where termin_id = p_termin and status in ('gebucht', 'angeboten');

  if v_kap is null or v_belegt < v_kap then
    v_status := 'gebucht'; v_pos := null;
  else
    v_status := 'warteliste';
    select coalesce(max(warteliste_pos), 0) + 1 into v_pos from buchung where termin_id = p_termin;
  end if;

  insert into buchung (termin_id, person_id, status, warteliste_pos, phase)
  values (p_termin, v_person, v_status, v_pos, v_phase.name)
  on conflict (termin_id, person_id) do update
     set status = excluded.status, warteliste_pos = excluded.warteliste_pos,
         angeboten_bis = null, phase = excluded.phase, geaendert_am = now()
  returning * into v_result;

  return v_result;
end $$;

-- Eigene Buchung stornieren (kostenlos bis Terminbeginn) und Warteliste nachrücken lassen
create or replace function storniere_buchung(p_buchung uuid) returns buchung
language plpgsql security definer set search_path = public as $$
declare v_b buchung; v_start timestamptz;
begin
  select * into v_b from buchung where id = p_buchung;
  if not found then raise exception 'Buchung nicht gefunden'; end if;
  if v_b.person_id <> current_person_id() and not hat_rolle(array['programme', 'ok']::rolle[]) then
    raise exception 'Keine Berechtigung';
  end if;
  select start into v_start from termin where id = v_b.termin_id for update;
  if now() >= v_start and not hat_rolle(array['programme', 'ok']::rolle[]) then
    raise exception 'Der Termin hat schon begonnen';
  end if;

  update buchung set status = 'storniert', warteliste_pos = null, angeboten_bis = null, geaendert_am = now()
   where id = p_buchung returning * into v_b;

  perform naechste_anbieten(v_b.termin_id);
  return v_b;
end $$;

-- Angebotenen Platz annehmen
create or replace function nehme_platz_an(p_buchung uuid) returns buchung
language plpgsql security definer set search_path = public as $$
declare v_b buchung; v_t termin; v_konflikt text;
begin
  select * into v_b from buchung where id = p_buchung for update;
  if not found or v_b.person_id <> current_person_id() then raise exception 'Buchung nicht gefunden'; end if;
  if v_b.status <> 'angeboten' then raise exception 'Kein offenes Angebot'; end if;
  if v_b.angeboten_bis < now() then raise exception 'Die Frist ist abgelaufen'; end if;

  select * into v_t from termin where id = v_b.termin_id;
  v_konflikt := person_belegt(v_b.person_id, v_t.start, v_t.ende, v_t.id);
  if v_konflikt is not null then raise exception 'Überschneidung mit %', v_konflikt; end if;

  update buchung set status = 'gebucht', angeboten_bis = null, geaendert_am = now()
   where id = p_buchung returning * into v_b;
  return v_b;
end $$;

-- Abgelaufene Angebote verfallen lassen und weiterreichen (pg_cron, jede Minute)
create or replace function angebote_verfallen() returns int
language plpgsql security definer set search_path = public as $$
declare r record; v_anzahl int := 0;
begin
  for r in
    update buchung set status = 'verfallen', angeboten_bis = null, geaendert_am = now()
     where status = 'angeboten' and angeboten_bis < now()
    returning termin_id
  loop
    perform naechste_anbieten(r.termin_id);
    v_anzahl := v_anzahl + 1;
  end loop;
  return v_anzahl;
end $$;

-- Anwesenheit durch Talent oder Programme
create or replace function setze_anwesenheit(p_buchung uuid, p_anwesend boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_b buchung;
begin
  select * into v_b from buchung where id = p_buchung;
  if not (hat_rolle(array['programme', 'ok']::rolle[])
          or exists (select 1 from termin_talent where termin_id = v_b.termin_id and person_id = current_person_id())) then
    raise exception 'Keine Berechtigung';
  end if;
  update buchung set status = case when p_anwesend then 'anwesend'::buchung_status else 'no_show'::buchung_status end,
                     geaendert_am = now()
   where id = p_buchung and status in ('gebucht', 'anwesend', 'no_show');
end $$;

-- Crew-Schicht buchen
create or replace function buche_schicht(p_schicht uuid) returns schicht_einteilung
language plpgsql security definer set search_path = public as $$
declare v_person uuid := current_person_id(); v_s schicht; v_belegt int; v_konflikt text; v_e schicht_einteilung;
begin
  if v_person is null then raise exception 'Kein Profil zu diesem Login gefunden'; end if;
  select * into v_s from schicht where id = p_schicht for update;
  if not found then raise exception 'Schicht nicht gefunden'; end if;

  select count(*) into v_belegt from schicht_einteilung
   where schicht_id = p_schicht and status in ('gebucht', 'bestaetigt', 'erschienen');
  if v_belegt >= v_s.benoetigt then raise exception 'Schicht ist bereits voll'; end if;

  v_konflikt := person_belegt(v_person, v_s.start, v_s.ende, null, p_schicht);
  if v_konflikt is not null then raise exception 'Überschneidung mit %', v_konflikt; end if;

  insert into schicht_einteilung (schicht_id, person_id)
  values (p_schicht, v_person)
  on conflict (schicht_id, person_id) do update set status = 'gebucht'
  returning * into v_e;
  return v_e;
end $$;

-- Credits an der Bar einlösen (Bar-Crew scannt den QR-Code der Person)
create or replace function loese_credit_ein(p_person uuid, p_betrag numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare v_saldo numeric;
begin
  if not hat_rolle_bereich('crew', 'bar') and not hat_rolle_bereich('captain', 'bar') then
    raise exception 'Nur Bar-Crew kann Credits einlösen';
  end if;
  if p_betrag <= 0 then raise exception 'Betrag muss positiv sein'; end if;

  perform pg_advisory_xact_lock(hashtext('credit:' || p_person::text));   -- keine Doppeleinlösung
  select coalesce(sum(betrag_chf), 0) into v_saldo from credit_buchung where person_id = p_person;
  if v_saldo < p_betrag then
    raise exception 'Saldo zu tief (CHF %)', v_saldo;
  end if;

  insert into credit_buchung (person_id, betrag_chf, quelle, erfasst_von)
  values (p_person, -p_betrag, 'einloesung_bar', current_person_id());
  return v_saldo - p_betrag;
end $$;

-- Scan am Check-in-Desk: liefert alles, was der Desk braucht, in einem Aufruf
create or replace function checkin_scan(p_ticket_nr text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t ticket; v_res jsonb;
begin
  if not hat_rolle(array['crew', 'captain', 'hospitality', 'ok']::rolle[]) then
    raise exception 'Keine Berechtigung';
  end if;
  select * into v_t from ticket where eventfrog_ticket_nr = p_ticket_nr;
  if not found then
    return jsonb_build_object('ok', false, 'grund', 'Ticket unbekannt');
  end if;
  if v_t.status <> 'gueltig' then
    return jsonb_build_object('ok', false, 'grund', 'Ticket ' || v_t.status::text);
  end if;

  select jsonb_build_object(
           'ok', true,
           'person_id', p.id,
           'name', coalesce(p.anzeigename, p.vorname || ' ' || p.nachname),
           'kategorie', (select name from ticket_kategorie_def where id = v_t.kategorie_id),
           'rollen', (select coalesce(jsonb_agg(distinct rz.rolle), '[]') from rolle_zuordnung rz where rz.person_id = p.id),
           'zimmer', z.nummer,
           'naechte', (select coalesce(jsonb_agg(pn.nacht order by pn.nacht), '[]') from person_nacht pn where pn.person_id = p.id),
           'checkin_status', coalesce(c.status, 'offen'),
           'fast_lane', f.bereit,
           'fehlt', f.fehlt,
           'items', (select coalesce(jsonb_agg(ci.code), '[]') from checkin_item ci
                      where ci.gilt_fuer_rolle is null
                         or ci.gilt_fuer_rolle in (select rolle from rolle_zuordnung where person_id = p.id)),
           'ausgegeben', (select coalesce(jsonb_agg(a.item_code), '[]') from checkin_item_ausgabe a where a.person_id = p.id)
         )
    into v_res
    from person p
    left join lateral (select zimmer_id from zimmer_belegung where person_id = p.id
                        order by nacht limit 1) zb on true
    left join zimmer z on z.id = zb.zimmer_id
    left join checkin c on c.person_id = p.id
    left join fast_lane_bereit f on f.person_id = p.id
   where p.id = v_t.person_id;
  return v_res;
end $$;

create or replace function checkin_bestaetigen(p_person uuid, p_lane checkin_lane, p_offene_punkte text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not hat_rolle(array['crew', 'captain', 'hospitality', 'ok']::rolle[]) then
    raise exception 'Keine Berechtigung';
  end if;
  insert into checkin (person_id, status, lane, eingecheckt_am, von_person_id, offene_punkte)
  values (p_person,
          case when p_offene_punkte is null then 'eingecheckt'::checkin_status else 'help_desk'::checkin_status end,
          p_lane, now(), current_person_id(), p_offene_punkte)
  on conflict (person_id) do update
     set status = excluded.status, lane = excluded.lane, eingecheckt_am = excluded.eingecheckt_am,
         von_person_id = excluded.von_person_id, offene_punkte = excluded.offene_punkte, geaendert_am = now();
end $$;

-- Talent einladen: legt Person + Rolle an (oder ergänzt eine bestehende Person).
-- Den Magic Link verschickt danach die Edge Function «talent-einladen» mit
-- auth.admin.inviteUserByEmail; der Trigger verknuepfe_login verbindet Login und Person.
create or replace function lade_talent_ein(p_email text, p_vorname text, p_nachname text,
                                           p_rabattcode text default null, p_professional boolean default false)
returns uuid
language plpgsql security definer set search_path = public as $$
declare v_person uuid;
begin
  if not hat_rolle(array['programme', 'ok']::rolle[]) then raise exception 'Keine Berechtigung'; end if;

  insert into person (vorname, nachname, email, rabattcode)
  values (p_vorname, p_nachname, lower(trim(p_email)), nullif(trim(p_rabattcode), ''))
  on conflict ((lower(email))) do update
     set rabattcode = coalesce(person.rabattcode, excluded.rabattcode)
  returning id into v_person;

  insert into rolle_zuordnung (person_id, rolle)
  values (v_person, case when p_professional then 'professional_talent'::rolle else 'talent'::rolle end)
  on conflict do nothing;

  insert into talent_profil (person_id, eingeladen_am, eingeladen_von)
  values (v_person, now(), current_person_id())
  on conflict (person_id) do update set eingeladen_am = now(), eingeladen_von = excluded.eingeladen_von;

  return v_person;
end $$;

-- Gibt Buchungen, Schichten und Zimmer einer Person frei (Storno oder Ticketübertragung)
create or replace function gib_person_frei(p_person uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in
    update buchung set status = 'storniert', warteliste_pos = null, angeboten_bis = null, geaendert_am = now()
     where person_id = p_person and status in ('gebucht', 'warteliste', 'angeboten')
    returning termin_id
  loop
    perform naechste_anbieten(r.termin_id);
  end loop;
  update schicht_einteilung set status = 'storniert' where person_id = p_person and status in ('gebucht', 'bestaetigt');
  update mahlzeit_wahl set status = 'storniert' where person_id = p_person;
  delete from zimmer_belegung where person_id = p_person;
end $$;

-- Klärungsfall melden (nur einmal, solange er offen ist)
create or replace function melde_klaerung(p_lauf uuid, p_nr text, p_problem text) returns void
language sql security definer set search_path = public as $$
  insert into sync_klaerung (sync_lauf_id, eventfrog_ticket_nr, problem)
  select p_lauf, p_nr, p_problem
   where not exists (select 1 from sync_klaerung
                      where eventfrog_ticket_nr is not distinct from p_nr and problem = p_problem and erledigt_am is null)
$$;

-- Wert aus Eventfrog übernehmen, ausser die Person hat ihn in der App selbst geändert:
-- übernommen wird, wenn der App-Wert leer ist oder noch dem zuletzt übernommenen Eventfrog-Wert entspricht.
create or replace function ef_wert(p_app text, p_ef_alt text, p_ef_neu text) returns text
language sql immutable as $$
  select case when nullif(trim(p_ef_neu), '') is null then p_app
              when p_app is null or p_app is not distinct from p_ef_alt then trim(p_ef_neu)
              else p_app end
$$;

-- Wirkung eines Zusatztickets ein- oder ausschalten (BLS-Kurs → Buchung, Essens-Upgrade → Mahlzeitwahl)
create or replace function wende_zusatz_an(p_person uuid, p_kategorie uuid, p_aktiv boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_kat ticket_kategorie_def; v_mahlzeit uuid;
begin
  if p_person is null then return; end if;
  select * into v_kat from ticket_kategorie_def where id = p_kategorie;

  if v_kat.termin_id is not null then
    if p_aktiv then
      insert into buchung (termin_id, person_id, status, phase)
      values (v_kat.termin_id, p_person, 'gebucht', 'eventfrog')
      on conflict (termin_id, person_id) do update
         set status = 'gebucht', warteliste_pos = null, angeboten_bis = null, phase = 'eventfrog', geaendert_am = now();
    else
      update buchung set status = 'storniert', warteliste_pos = null, angeboten_bis = null, geaendert_am = now()
       where termin_id = v_kat.termin_id and person_id = p_person and status in ('gebucht', 'warteliste', 'angeboten');
    end if;
  end if;

  if v_kat.mahlzeit_option_id is not null then
    select mahlzeit_id into v_mahlzeit from mahlzeit_option where id = v_kat.mahlzeit_option_id;
    if p_aktiv then
      insert into mahlzeit_wahl (person_id, mahlzeit_id, option_id, status)
      values (p_person, v_mahlzeit, v_kat.mahlzeit_option_id, 'gebucht')
      on conflict (person_id, mahlzeit_id) do update set option_id = excluded.option_id, status = 'gebucht', gebucht_am = now();
    else
      update mahlzeit_wahl set option_id = null                 -- zurück zum Standardessen
       where person_id = p_person and mahlzeit_id = v_mahlzeit and option_id = v_kat.mahlzeit_option_id;
    end if;
  end if;
end $$;

-- Ein Ticket aus Eventfrog übernehmen. Aufruf nur durch den Sync (service_role).
-- Die Edge Function normalisiert die API-Antwort zu diesem JSON (ohne Adresse):
--   { ticket_nr, order_id, kategorie_id, storniert, preis, bezahlt_am,
--     vorname, nachname, email, rabattcode,
--     zimmer_wunsch, ernaehrung ('vegan'|'vegetarisch'|'unspezifisch'), allergien,
--     pronomen, anzeigename, interessen [text], anmerkung, land }
-- Zuordnung: 1. bisherige Person, solange die E-Mail im Ticket gleich bleibt (auch manuelle Zuordnung),
--            2. persönlicher Rabattcode, 3. E-Mail, 4. bei Zusätzen: Teilnahme derselben Bestellung,
--            5. sonst neue Person. Unsichere Fälle → sync_klaerung, Ticket ohne Person.
create or replace function ordne_ticket_zu(p_sync_lauf uuid, p jsonb) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_kat      ticket_kategorie_def;
  v_ticket   ticket;
  v_found    boolean;
  v_person   uuid;
  v_alt      jsonb := '{}';
  v_nr       text := nullif(trim(p->>'ticket_nr'), '');
  v_email    text := nullif(lower(trim(p->>'email')), '');
  v_vorname  text := nullif(trim(p->>'vorname'), '');
  v_nachname text := nullif(trim(p->>'nachname'), '');
  v_code     text := nullif(trim(p->>'rabattcode'), '');
  v_status   ticket_status := case when coalesce((p->>'storniert')::boolean, false)
                                   then 'storniert'::ticket_status else 'gueltig'::ticket_status end;
  v_ern      text;
  v_formular jsonb;
  v_anzahl   int;
  v_ergebnis text;
begin
  if v_nr is null then raise exception 'ticket_nr fehlt'; end if;

  select * into v_kat from ticket_kategorie_def where eventfrog_kategorie_id = p->>'kategorie_id';
  if not found then
    perform melde_klaerung(p_sync_lauf, v_nr, 'Unbekannte Eventfrog-Kategorie ' || coalesce(p->>'kategorie_id', '–'));
    return 'klaerung';
  end if;

  select * into v_ticket from ticket where eventfrog_ticket_nr = v_nr for update;
  v_found := found;
  if v_found then v_alt := coalesce(v_ticket.formular, '{}'); end if;

  -- Schon beim ersten Abgleich storniert: nur das Ticket festhalten, keine Person anlegen
  if not v_found and v_status = 'storniert' then
    insert into ticket (eventfrog_ticket_nr, eventfrog_order_id, person_id, kategorie_id, status, preis_chf,
                        rabattcode, bezahlt_am)
    values (v_nr, p->>'order_id', null, v_kat.id, 'storniert', (p->>'preis')::numeric, v_code,
            (p->>'bezahlt_am')::timestamptz);
    return 'storniert';
  end if;

  -- 1. Bisherige Zuordnung behalten, solange die E-Mail im Ticket gleich ist
  if v_found and v_ticket.person_id is not null and v_email is not distinct from (v_alt->>'email') then
    v_person := v_ticket.person_id;
  else
    -- 2. Rabattcode, 3. E-Mail
    if v_code is not null then select id into v_person from person where rabattcode = v_code; end if;
    if v_person is null and v_email is not null then
      select id into v_person from person where lower(email) = v_email;
    end if;

    -- 4. Zusatz ohne eigene Personalisierung: nur zuordnen, wenn die Bestellung genau EIN
    --    Teilnahmeticket enthält (auch noch nicht zugeordnete zählen mit)
    if v_person is null and v_kat.art = 'zusatz' and p->>'order_id' is not null then
      select count(*), min(t.person_id::text)::uuid into v_anzahl, v_person
        from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
       where t.eventfrog_order_id = p->>'order_id' and k.art = 'teilnahme' and t.status = 'gueltig';
      if v_anzahl <> 1 then v_person := null; end if;
    end if;

    -- Mehrere Teilnahmetickets mit derselben E-Mail / demselben Code (z. B. für Freund:innen gekauft)
    if v_person is not null and v_kat.art = 'teilnahme' and exists (
         select 1 from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
          where t.person_id = v_person and t.status = 'gueltig' and k.art = 'teilnahme'
            and t.eventfrog_ticket_nr <> v_nr) then
      perform melde_klaerung(p_sync_lauf, v_nr,
        'E-Mail/Code gehört schon zu einer Person mit Ticket; Ticket lautet auf '
        || coalesce(v_vorname, '?') || ' ' || coalesce(v_nachname, '?') || ' – bitte zuordnen');
      v_person := null;

    elsif v_person is null and v_kat.art = 'zusatz' then
      perform melde_klaerung(p_sync_lauf, v_nr, 'Zusatzticket ohne Namen, Bestellung hat mehrere oder keine Teilnahmetickets – bitte zuordnen');

    elsif v_person is null and v_email is null then
      perform melde_klaerung(p_sync_lauf, v_nr, 'Ticket ohne E-Mail');

    elsif v_person is null and exists (select 1 from person where lower(vorname) = lower(v_vorname)
                                                              and lower(nachname) = lower(v_nachname)) then
      perform melde_klaerung(p_sync_lauf, v_nr, 'Gleicher Name, andere E-Mail: ' || v_email || ' – bitte zuordnen');

    elsif v_person is null then
      insert into person (vorname, nachname, email)
      values (coalesce(v_vorname, '?'), coalesce(v_nachname, '?'), v_email)
      returning id into v_person;
    end if;
  end if;

  -- Formularangaben (nur Teilnahmeticket): Eventfrog füllt, App-Änderungen haben Vorrang
  v_ern := case lower(trim(p->>'ernaehrung')) when 'vegan' then 'vegan' when 'vegetarisch' then 'vegetarisch'
                                              when 'unspezifisch' then 'alles' end;
  v_formular := jsonb_strip_nulls(jsonb_build_object(
    'email', v_email, 'zimmer_wunsch', nullif(trim(p->>'zimmer_wunsch'), ''), 'ernaehrung', v_ern,
    'allergien', nullif(trim(p->>'allergien'), ''), 'pronomen', nullif(trim(p->>'pronomen'), ''),
    'anzeigename', nullif(trim(p->>'anzeigename'), ''), 'interessen', p->'interessen',
    'land', nullif(upper(trim(p->>'land')), '')));

  if v_person is not null and v_kat.art = 'teilnahme' and v_status = 'gueltig' then
    update person
       set pronomen      = ef_wert(pronomen, v_alt->>'pronomen', v_formular->>'pronomen'),
           anzeigename   = ef_wert(anzeigename, v_alt->>'anzeigename', v_formular->>'anzeigename'),
           herkunftsland = coalesce(herkunftsland, v_formular->>'land')
     where id = v_person;

    insert into profil_sensibel (person_id, ernaehrung, allergien)
    values (v_person, coalesce(v_ern, 'alles')::ernaehrung, v_formular->>'allergien')
    on conflict (person_id) do update
       set ernaehrung = coalesce(ef_wert(nullif(profil_sensibel.ernaehrung::text, 'alles'),
                                         v_alt->>'ernaehrung', v_ern),
                                 profil_sensibel.ernaehrung::text)::ernaehrung,
           allergien  = ef_wert(profil_sensibel.allergien, v_alt->>'allergien', v_formular->>'allergien');

    if v_formular ? 'zimmer_wunsch' then
      insert into zimmer_wunsch (person_id, wunsch_freitext) values (v_person, v_formular->>'zimmer_wunsch')
      on conflict (person_id) do update
         set wunsch_freitext = ef_wert(zimmer_wunsch.wunsch_freitext, v_alt->>'zimmer_wunsch',
                                       v_formular->>'zimmer_wunsch');
    end if;

    if jsonb_typeof(p->'interessen') = 'array' then
      delete from interesse_eventfrog where person_id = v_person;
      insert into interesse_eventfrog (person_id, option_text)
      select distinct v_person, trim(x) from jsonb_array_elements_text(p->'interessen') x where trim(x) <> '';
    end if;
  end if;

  if not v_found then
    insert into ticket (eventfrog_ticket_nr, eventfrog_order_id, person_id, kategorie_id, status, preis_chf,
                        rabattcode, bezahlt_am, anmerkung, formular)
    values (v_nr, p->>'order_id', v_person, v_kat.id, v_status, (p->>'preis')::numeric, v_code,
            (p->>'bezahlt_am')::timestamptz, nullif(trim(p->>'anmerkung'), ''), v_formular);
    v_ergebnis := case when v_person is null then 'klaerung' else 'neu' end;
  else
    -- Ticket übertragen (Ersatzperson) oder neu storniert: bisherige Person verliert, was am Ticket hing
    if v_ticket.person_id is not null
       and (v_ticket.person_id is distinct from coalesce(v_person, v_ticket.person_id)
            or (v_status = 'storniert' and v_ticket.status <> 'storniert')) then
      if v_kat.art = 'teilnahme' then
        perform gib_person_frei(v_ticket.person_id);
      else
        perform wende_zusatz_an(v_ticket.person_id, v_kat.id, false);
      end if;
    end if;

    update ticket
       set person_id = coalesce(v_person, person_id), eventfrog_order_id = p->>'order_id', kategorie_id = v_kat.id,
           status = v_status, preis_chf = (p->>'preis')::numeric, rabattcode = v_code,
           bezahlt_am = (p->>'bezahlt_am')::timestamptz, anmerkung = nullif(trim(p->>'anmerkung'), ''),
           formular = v_formular, letzter_sync = now()
     where id = v_ticket.id;
    v_ergebnis := case when v_status = 'storniert' then 'storniert' else 'aktualisiert' end;
  end if;

  -- Rolle (Teilnahme) bzw. Wirkung (Zusatz)
  if v_person is not null and v_status = 'gueltig' then
    if v_kat.art = 'teilnahme' then
      insert into rolle_zuordnung (person_id, rolle) values (v_person, v_kat.rolle) on conflict do nothing;
    else
      perform wende_zusatz_an(v_person, v_kat.id, true);
    end if;
  end if;

  return v_ergebnis;
end $$;

-- Namen vergleichbar machen: Kleinbuchstaben, ohne Akzente, ü → ue usw., einfache Leerzeichen
create or replace function norm_name(p text) returns text
language sql stable set search_path = public, extensions as $$
  select regexp_replace(
           lower(unaccent(replace(replace(replace(replace(trim(coalesce(p, '')),
             'ü', 'ue'), 'ö', 'oe'), 'ä', 'ae'), 'ß', 'ss'))),
           '\s+', ' ', 'g')
$$;

-- Freitext der Zimmerwünsche in Namen zerlegen und mit allen Personen mit gültigem Ticket vergleichen.
-- Vergleicht «Vorname Nachname» und «Nachname Vorname»; bestätigte/verworfene Treffer bleiben unangetastet.
create or replace function schlage_zimmer_matches_vor(p_schwelle real default 0.45) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare v_anzahl int;
begin
  if current_user not in ('postgres', 'service_role') and not hat_rolle(array['hospitality']::rolle[]) then
    raise exception 'Keine Berechtigung';
  end if;

  delete from zimmer_wunsch_match where status = 'vorschlag';

  with teile as (
    select w.person_id, trim(t) as name_text
      from zimmer_wunsch w,
           regexp_split_to_table(w.wunsch_freitext, '\s*(,|;|/|\+|&|\n|\sund\s|\sand\s)\s*') as t
     where w.wunsch_freitext is not null and length(trim(t)) >= 3
  ),
  kandidaten as (
    select te.person_id, p.id as wunsch_person_id, te.name_text,
           greatest(similarity(norm_name(te.name_text), norm_name(p.vorname || ' ' || p.nachname)),
                    similarity(norm_name(te.name_text), norm_name(p.nachname || ' ' || p.vorname)),
                    similarity(norm_name(te.name_text), norm_name(coalesce(p.anzeigename, '')))) as sim
      from teile te
      join person p on p.id <> te.person_id
     where exists (select 1 from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
                    where t.person_id = p.id and t.status = 'gueltig' and k.art = 'teilnahme')
  ),
  beste as (
    select distinct on (person_id, name_text) person_id, wunsch_person_id, name_text, sim
      from kandidaten
     where sim >= p_schwelle
     order by person_id, name_text, sim desc
  )
  insert into zimmer_wunsch_match (person_id, wunsch_person_id, erkannter_name, aehnlichkeit)
  select person_id, wunsch_person_id, name_text, sim from beste
  on conflict (person_id, wunsch_person_id) do nothing;

  get diagnostics v_anzahl = row_count;
  return v_anzahl;
end $$;

-- Etiketten für Namensschilder: Name auf dem Schild + Pronomen (+ Funktion als Farbe/Zeile)
create or replace function etiketten(p_nur_rolle rolle default null)
returns table (person_id uuid, name_auf_schild text, pronomen text, funktion text, sprache sprache)
language plpgsql stable security definer set search_path = public as $$
begin
  if not hat_rolle(array['hospitality', 'ok']::rolle[]) then raise exception 'Keine Berechtigung'; end if;
  return query
  select p.id,
         coalesce(nullif(p.anzeigename, ''), p.vorname),
         nullif(p.pronomen, ''),
         (select case max(case rz.rolle when 'ok' then 5 when 'extended_crew' then 4 when 'professional_talent' then 3
                                        when 'talent' then 3 when 'crew' then 2 else 1 end)
                   when 5 then 'OK' when 4 then 'Crew' when 3 then 'Talent' when 2 then 'Crew' else null end
            from rolle_zuordnung rz where rz.person_id = p.id),
         p.sprache
    from person p
   where exists (select 1 from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
                  where t.person_id = p.id and t.status = 'gueltig' and k.art = 'teilnahme')
     and (p_nur_rolle is null or exists (select 1 from rolle_zuordnung rz where rz.person_id = p.id and rz.rolle = p_nur_rolle))
   order by 2;
end $$;

-- ---------------------------------------------------------------------
-- 13  Views
-- ---------------------------------------------------------------------

-- Gültige Einwilligung = jüngste Zeile pro Person und Art
create or replace view einwilligung_aktuell as
select distinct on (person_id, art) person_id, art, erteilt, zeitpunkt
  from einwilligung
 order by person_id, art, zeitpunkt desc;

-- Belegung pro Termin (öffentliche Agenda zeigt nur Zahlen, keine Namen)
-- Läuft bewusst mit den Rechten des Owners, damit Gäste die Zahlen aller Buchungen sehen (nur Zahlen, keine Namen)
create or replace view termin_belegung as
select t.id as termin_id,
       coalesce(t.kapazitaet, a.max_tn) as kapazitaet,
       count(*) filter (where b.status in ('gebucht', 'angeboten', 'anwesend')) as belegt,
       count(*) filter (where b.status = 'warteliste') as warteliste
  from termin t
  join angebot a on a.id = t.angebot_id
  left join buchung b on b.termin_id = t.id
 group by t.id, a.max_tn;

-- Konfliktbericht (Regeln 1–4 aus dem Datenmodell; Regel 1+5 für denselben Raum erzwingt schon die Exclusion Constraint)
create or replace view konflikt as
-- Kombinierte Halle belegt, während ein Teil davon belegt ist
select 'raum_kombiniert' as regel, t1.id as termin_id, t2.id as konflikt_mit,
       'Halle ' || r1.name || ' überschneidet sich mit Teilhalle ' || r2.name as beschreibung
  from termin t1
  join ressource r1 on r1.id = t1.ressource_id
  join ressource r2 on r2.teil_von_id = r1.id
  join termin t2 on t2.ressource_id = r2.id
 where t1.status not in ('abgesagt', 'ersetzt') and t2.status not in ('abgesagt', 'ersetzt')
   and tstzrange(t1.start, t1.ende) && tstzrange(t2.start, t2.ende)
union all
-- Talent doppelt eingeplant
select 'talent_doppelt', tt1.termin_id, tt2.termin_id,
       'Talent ' || p.vorname || ' ' || p.nachname || ' ist zweimal eingeplant'
  from termin_talent tt1
  join termin_talent tt2 on tt2.person_id = tt1.person_id and tt2.termin_id > tt1.termin_id
  join termin t1 on t1.id = tt1.termin_id
  join termin t2 on t2.id = tt2.termin_id
  join person p on p.id = tt1.person_id
 where t1.status not in ('abgesagt', 'ersetzt') and t2.status not in ('abgesagt', 'ersetzt')
   and tstzrange(t1.start, t1.ende) && tstzrange(t2.start, t2.ende)
union all
-- Talent ausserhalb seiner Verfügbarkeit
select 'talent_nicht_verfuegbar', tt.termin_id, null,
       'Talent ' || p.vorname || ' ' || p.nachname || ' ist zu dieser Zeit nicht verfügbar'
  from termin_talent tt
  join termin t on t.id = tt.termin_id
  join person p on p.id = tt.person_id
 where t.status not in ('abgesagt', 'ersetzt')
   and exists (select 1 from talent_verfuegbarkeit v where v.person_id = tt.person_id)
   and not exists (select 1 from talent_verfuegbarkeit v
                    where v.person_id = tt.person_id and v.von <= t.start and v.bis >= t.ende)
union all
-- Material: Summe gleichzeitiger Termine über Bestand
select 'material_ueberbucht', tm1.termin_id, null,
       m.name || ': ' || sum(tm2.menge) || ' benötigt, Bestand ' || m.bestand
  from termin_material tm1
  join termin t1 on t1.id = tm1.termin_id
  join material m on m.id = tm1.material_id
  join termin_material tm2 on tm2.material_id = tm1.material_id
  join termin t2 on t2.id = tm2.termin_id
 where t1.status not in ('abgesagt', 'ersetzt') and t2.status not in ('abgesagt', 'ersetzt')
   and tstzrange(t1.start, t1.ende) && tstzrange(t2.start, t2.ende)
 group by tm1.termin_id, m.name, m.bestand
having sum(tm2.menge) > m.bestand
union all
-- Ausserhalb der Öffnungszeit der Ressource
select 'ausserhalb_oeffnung', t.id, null,
       'Termin liegt ausserhalb der Öffnungszeit von ' || r.name
  from termin t
  join ressource r on r.id = t.ressource_id
 where t.typ = 'programm' and t.status not in ('abgesagt', 'ersetzt')
   and not exists (select 1 from ressource_oeffnung o
                    where o.ressource_id = t.ressource_id and o.von <= t.start and o.bis >= t.ende);

-- Nächte pro Person: aus der Ticketkategorie, übersteuert durch aufenthalt_abweichung
create or replace view person_nacht as
select t.person_id, kn.nacht
  from ticket t
  join ticket_kategorie_nacht kn on kn.kategorie_id = t.kategorie_id
 where t.status = 'gueltig' and t.person_id is not null
   and not exists (select 1 from aufenthalt_abweichung a
                    where a.person_id = t.person_id and a.nacht = kn.nacht and not a.uebernachtet)
union
select a.person_id, a.nacht
  from aufenthalt_abweichung a
 where a.uebernachtet;

-- Gegenseitige Zimmerwünsche (nicht verworfen): Grundlage für die Gruppenbildung
create or replace view zimmer_wunsch_gegenseitig as
select m1.person_id as person_a, m1.wunsch_person_id as person_b,
       (m1.status = 'bestaetigt' and m2.status = 'bestaetigt') as beide_bestaetigt
  from zimmer_wunsch_match m1
  join zimmer_wunsch_match m2 on m2.person_id = m1.wunsch_person_id and m2.wunsch_person_id = m1.person_id
 where m1.status <> 'verworfen' and m2.status <> 'verworfen'
   and m1.person_id < m1.wunsch_person_id;

-- Interessen pro Person: aus der App und aus Eventfrog (über die Optionszuordnung)
create or replace view person_interesse_sportart as
select person_id, sportart_id, 'app' as quelle from interesse_sportgruppe
union
select ie.person_id, ios.sportart_id, 'eventfrog' from interesse_eventfrog ie
  join interesse_option_sportart ios on ios.option_text = ie.option_text;

-- Fast Lane: Ticket gültig, Pre-Check-in fertig, Einwilligungen beantwortet, Zimmer bestätigt
create or replace view fast_lane_bereit as
select p.id as person_id,
       (fehlt = '{}') as bereit,
       fehlt
  from person p
  cross join lateral (
    select array_remove(array[
      case when not exists (select 1 from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
                             where t.person_id = p.id and t.status = 'gueltig' and k.art = 'teilnahme') then 'ticket' end,
      case when not exists (select 1 from profil_logistik l where l.person_id = p.id and l.pre_checkin_abgeschlossen_am is not null) then 'pre_checkin' end,
      case when (select count(distinct art) from einwilligung e
                  where e.person_id = p.id and e.art in ('foto', 'community')) < 2 then 'einwilligungen' end,
      -- Zimmer nur für Personen mit Übernachtung: jede ihrer Nächte braucht eine bestätigte Belegung
      case when exists (select 1 from person_nacht pn where pn.person_id = p.id
                          and not exists (select 1 from zimmer_belegung z where z.person_id = p.id
                                            and z.nacht = pn.nacht and z.status = 'bestaetigt')) then 'zimmer' end
    ], null) as fehlt
  ) f;

create or replace view credit_saldo as
select person_id, sum(betrag_chf) as saldo_chf
  from credit_buchung
 group by person_id;

-- Küchenexport: Zahlen pro Mahlzeit, Ort und Ernährung (Allergien separat, nur Hospitality)
create or replace view kuechenexport as
select m.tag, m.art,
       coalesce(o.ort, m.standard_ort) as ort,
       coalesce(ps.ernaehrung, 'alles') as ernaehrung,
       count(*) as anzahl
  from mahlzeit m
  join ticket_kategorie_mahlzeit km on km.mahlzeit_id = m.id
  join ticket t on t.kategorie_id = km.kategorie_id and t.status = 'gueltig'
  join person p on p.id = t.person_id
  left join mahlzeit_wahl w on w.person_id = p.id and w.mahlzeit_id = m.id and w.status = 'gebucht'
  left join mahlzeit_option o on o.id = w.option_id
  left join profil_sensibel ps on ps.person_id = p.id
 group by m.tag, m.art, coalesce(o.ort, m.standard_ort), coalesce(ps.ernaehrung, 'alles');

-- Views mit Personendaten nur für berechtigte Rollen (siehe Grants in Abschnitt 15)

-- ---------------------------------------------------------------------
-- 14  Trigger
-- ---------------------------------------------------------------------
create or replace function setze_geaendert_am() returns trigger
language plpgsql as $$
begin new.geaendert_am := now(); return new; end $$;

do $$
declare t text;
begin
  foreach t in array array['verein', 'person', 'profil_logistik', 'profil_sensibel', 'zimmer_wunsch',
                           'zimmer_wunsch_match', 'angebot', 'termin', 'buchung', 'checkin', 'crew_bereitschaft',
                           'talent_profil']
  loop
    execute format('create trigger %I_geaendert before update on %I for each row execute function setze_geaendert_am()', t, t);
  end loop;
end $$;

create or replace function schreibe_audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_log (tabelle, datensatz_id, aktion, alt, neu, person_id)
  values (tg_table_name,
          coalesce((to_jsonb(new) ->> 'id'), (to_jsonb(old) ->> 'id'),
                   (to_jsonb(new) ->> 'person_id'), (to_jsonb(old) ->> 'person_id')),
          tg_op,
          case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end,
          current_person_id());
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['buchung', 'zimmer_belegung', 'termin', 'credit_buchung', 'checkin', 'schicht_einteilung']
  loop
    execute format('create trigger %I_audit after insert or update or delete on %I for each row execute function schreibe_audit()', t, t);
  end loop;
end $$;

-- Credit-Gutschrift, sobald ein Einsatz als «erschienen» bestätigt ist
create or replace function credit_fuer_einsatz() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_minuten int; v_betrag numeric;
begin
  if new.status = 'erschienen' and (old.status is distinct from 'erschienen') then
    v_minuten := coalesce(new.effektive_minuten,
                          (select extract(epoch from (ende - start)) / 60 from schicht where id = new.schicht_id)::int);
    select betrag_chf into v_betrag from credit_regel
     where bis_minuten >= v_minuten order by bis_minuten limit 1;
    if v_betrag is null then
      select betrag_chf into v_betrag from credit_regel order by bis_minuten desc limit 1;   -- Obergrenze
    end if;
    if coalesce(v_betrag, 0) > 0 then
      insert into credit_buchung (person_id, betrag_chf, quelle, schicht_einteilung_id, erfasst_von)
      values (new.person_id, v_betrag, 'schicht', new.id, current_person_id())
      on conflict (schicht_einteilung_id) do nothing;
    end if;
  end if;
  return new;
end $$;

create trigger schicht_einteilung_credit
  after update of status on schicht_einteilung
  for each row execute function credit_fuer_einsatz();

-- ---------------------------------------------------------------------
-- 15  Row Level Security
--     Grundsatz: RLS überall an, ohne Policy = kein Zugriff.
--     Der Eventfrog-Sync läuft mit service_role und umgeht RLS.
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- Person: eigene Daten; Staff liest alle
create policy person_select on person for select to authenticated
  using (id = current_person_id() or hat_rolle(array['ok', 'hospitality', 'programme', 'captain']::rolle[]));
create policy person_update_self on person for update to authenticated
  using (id = current_person_id()) with check (id = current_person_id());

-- Ticket: nur lesen (eigenes oder Staff); geschrieben wird nur vom Sync
create policy ticket_select on ticket for select to authenticated
  using (person_id = current_person_id() or hat_rolle(array['ok', 'hospitality']::rolle[]));

create policy rolle_select on rolle_zuordnung for select to authenticated
  using (person_id = current_person_id() or hat_rolle(array['ok']::rolle[]));
create policy rolle_write on rolle_zuordnung for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));

-- Profile: Person selbst; Hospitality liest
create policy logistik_self on profil_logistik for all to authenticated
  using (person_id = current_person_id()) with check (person_id = current_person_id());
create policy logistik_staff on profil_logistik for select to authenticated
  using (hat_rolle(array['hospitality', 'ok']::rolle[]));

create policy sensibel_self on profil_sensibel for all to authenticated
  using (person_id = current_person_id()) with check (person_id = current_person_id());
create policy sensibel_hospitality on profil_sensibel for select to authenticated
  using (hat_rolle(array['hospitality']::rolle[]));                       -- bewusst ohne OK

create policy einwilligung_self_select on einwilligung for select to authenticated
  using (person_id = current_person_id());
create policy einwilligung_self_insert on einwilligung for insert to authenticated
  with check (person_id = current_person_id());

create policy interesse_sg_self on interesse_sportgruppe for all to authenticated
  using (person_id = current_person_id()) with check (person_id = current_person_id());

-- Zimmer: eigenes Zimmer sehen, Hospitality verwaltet
create policy zimmer_staff on zimmer for all to authenticated
  using (hat_rolle(array['hospitality']::rolle[])) with check (hat_rolle(array['hospitality']::rolle[]));
-- Gäste sehen ihr Zimmer bewusst nicht in der App: es wird erst beim Check-in mit dem Schlüssel bekannt.

create policy zimmer_wunsch_self on zimmer_wunsch for all to authenticated
  using (person_id = current_person_id()) with check (person_id = current_person_id());
create policy zimmer_wunsch_staff on zimmer_wunsch for select to authenticated
  using (hat_rolle(array['hospitality']::rolle[]));

create policy belegung_staff on zimmer_belegung for all to authenticated
  using (hat_rolle(array['hospitality']::rolle[])) with check (hat_rolle(array['hospitality']::rolle[]));

create policy wunsch_match_staff on zimmer_wunsch_match for all to authenticated
  using (hat_rolle(array['hospitality']::rolle[])) with check (hat_rolle(array['hospitality']::rolle[]));

create policy schluessel_staff on zimmer_schluessel for all to authenticated
  using (hat_rolle(array['hospitality', 'captain']::rolle[])) with check (hat_rolle(array['hospitality', 'captain']::rolle[]));

create policy zimmer_kat_read on zimmer_kategorie for select to authenticated using (true);
create policy zimmer_kat_write on zimmer_kategorie for all to authenticated
  using (hat_rolle(array['hospitality', 'ok']::rolle[])) with check (hat_rolle(array['hospitality', 'ok']::rolle[]));

create policy interesse_ef_self on interesse_eventfrog for select to authenticated
  using (person_id = current_person_id() or hat_rolle(array['ok', 'programme']::rolle[]));
create policy interesse_opt_read on interesse_option_sportart for select to authenticated using (true);
create policy interesse_opt_write on interesse_option_sportart for all to authenticated
  using (hat_rolle(array['programme', 'ok']::rolle[])) with check (hat_rolle(array['programme', 'ok']::rolle[]));

-- Nächte und Ticketkategorien: alle lesen, OK pflegt
create policy nacht_read on nacht for select to authenticated using (true);
create policy nacht_write on nacht for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));
create policy kat_read on ticket_kategorie_def for select to authenticated using (true);
create policy kat_write on ticket_kategorie_def for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));
create policy kat_nacht_read on ticket_kategorie_nacht for select to authenticated using (true);
create policy kat_nacht_write on ticket_kategorie_nacht for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));
create policy kat_mahlzeit_read on ticket_kategorie_mahlzeit for select to authenticated using (true);
create policy kat_mahlzeit_write on ticket_kategorie_mahlzeit for all to authenticated
  using (hat_rolle(array['ok', 'hospitality']::rolle[])) with check (hat_rolle(array['ok', 'hospitality']::rolle[]));

create policy aufenthalt_self on aufenthalt_abweichung for select to authenticated
  using (person_id = current_person_id());
create policy aufenthalt_staff on aufenthalt_abweichung for all to authenticated
  using (hat_rolle(array['hospitality', 'programme']::rolle[]))
  with check (hat_rolle(array['hospitality', 'programme']::rolle[]));

-- Programm: öffentliche Teile für alle Angemeldeten, Programme schreibt
create policy ressource_read on ressource for select to authenticated using (true);
create policy ressource_write on ressource for all to authenticated
  using (hat_rolle(array['programme']::rolle[])) with check (hat_rolle(array['programme']::rolle[]));
create policy oeffnung_read on ressource_oeffnung for select to authenticated using (true);
create policy oeffnung_write on ressource_oeffnung for all to authenticated
  using (hat_rolle(array['programme']::rolle[])) with check (hat_rolle(array['programme']::rolle[]));

create policy sportart_read on sportart for select to authenticated using (true);
create policy sportart_write on sportart for all to authenticated
  using (hat_rolle(array['programme']::rolle[])) with check (hat_rolle(array['programme']::rolle[]));

create policy angebot_read on angebot for select to authenticated
  using (status = 'bestaetigt' or hat_rolle(array['programme']::rolle[])
         or eingereicht_von = current_person_id());
create policy angebot_write on angebot for all to authenticated
  using (hat_rolle(array['programme']::rolle[])) with check (hat_rolle(array['programme']::rolle[]));
-- Talents erfassen eigene Angebote und dürfen sie ändern oder löschen, solange sie «vorgeschlagen» sind
create policy angebot_talent_insert on angebot for insert to authenticated
  with check (eingereicht_von = current_person_id() and status = 'vorgeschlagen'
              and hat_rolle(array['talent', 'professional_talent']::rolle[]));
create policy angebot_talent_update on angebot for update to authenticated
  using (eingereicht_von = current_person_id() and status = 'vorgeschlagen')
  with check (eingereicht_von = current_person_id() and status = 'vorgeschlagen');
create policy angebot_talent_delete on angebot for delete to authenticated
  using (eingereicht_von = current_person_id() and status = 'vorgeschlagen');

create policy termin_read on termin for select to authenticated
  using (status in ('veroeffentlicht', 'buchbar', 'laufend', 'durchgefuehrt', 'abgesagt')
         or hat_rolle(array['programme']::rolle[])
         or exists (select 1 from termin_talent tt where tt.termin_id = termin.id and tt.person_id = current_person_id()));
create policy termin_write on termin for all to authenticated
  using (hat_rolle(array['programme']::rolle[])) with check (hat_rolle(array['programme']::rolle[]));

create policy termin_talent_read on termin_talent for select to authenticated
  using (person_id = current_person_id() or hat_rolle(array['programme']::rolle[]));
create policy termin_talent_write on termin_talent for all to authenticated
  using (hat_rolle(array['programme']::rolle[])) with check (hat_rolle(array['programme']::rolle[]));
create policy termin_talent_rueckbestaetigen on termin_talent for update to authenticated
  using (person_id = current_person_id()) with check (person_id = current_person_id());

create policy talent_profil_self on talent_profil for all to authenticated
  using (person_id = current_person_id()) with check (person_id = current_person_id());
create policy talent_profil_staff on talent_profil for all to authenticated
  using (hat_rolle(array['programme']::rolle[])) with check (hat_rolle(array['programme']::rolle[]));

create policy verfuegbarkeit_self on talent_verfuegbarkeit for all to authenticated
  using (person_id = current_person_id() or hat_rolle(array['programme']::rolle[]))
  with check (person_id = current_person_id() or hat_rolle(array['programme']::rolle[]));

create policy material_read on material for select to authenticated using (hat_rolle(array['programme', 'captain']::rolle[]));
create policy material_write on material for all to authenticated
  using (hat_rolle(array['programme']::rolle[])) with check (hat_rolle(array['programme']::rolle[]));
create policy termin_material_read on termin_material for select to authenticated using (hat_rolle(array['programme', 'captain']::rolle[]));
create policy termin_material_write on termin_material for all to authenticated
  using (hat_rolle(array['programme']::rolle[])) with check (hat_rolle(array['programme']::rolle[]));

-- Buchungen: nur lesen; geschrieben wird über buche_termin & Co.
create policy buchung_self on buchung for select to authenticated
  using (person_id = current_person_id());
create policy buchung_staff on buchung for select to authenticated
  using (hat_rolle(array['programme']::rolle[]));
create policy buchung_talent on buchung for select to authenticated
  using (exists (select 1 from termin_talent tt where tt.termin_id = buchung.termin_id and tt.person_id = current_person_id()));

create policy phase_read on buchungsphase for select to authenticated using (true);
create policy phase_write on buchungsphase for all to authenticated
  using (hat_rolle(array['programme']::rolle[])) with check (hat_rolle(array['programme']::rolle[]));

create policy interesse_self on interesse for all to authenticated
  using (person_id = current_person_id()) with check (person_id = current_person_id());
create policy interesse_staff on interesse for select to authenticated
  using (hat_rolle(array['programme']::rolle[]));

-- Check-in: eigener Status; Desk über checkin_scan / checkin_bestaetigen
create policy checkin_self on checkin for select to authenticated
  using (person_id = current_person_id());
create policy checkin_staff on checkin for all to authenticated
  using (hat_rolle(array['hospitality']::rolle[])) with check (hat_rolle(array['hospitality']::rolle[]));
create policy checkin_item_read on checkin_item for select to authenticated using (true);
create policy checkin_item_write on checkin_item for all to authenticated
  using (hat_rolle(array['hospitality']::rolle[])) with check (hat_rolle(array['hospitality']::rolle[]));
create policy item_ausgabe_staff on checkin_item_ausgabe for all to authenticated
  using (hat_rolle(array['crew', 'captain', 'hospitality']::rolle[]))
  with check (hat_rolle(array['crew', 'captain', 'hospitality']::rolle[]));

-- Crew
create policy bereitschaft_self on crew_bereitschaft for all to authenticated
  using (person_id = current_person_id()) with check (person_id = current_person_id());
create policy bereitschaft_staff on crew_bereitschaft for select to authenticated
  using (hat_rolle(array['captain', 'ok']::rolle[]));

create policy schicht_read on schicht for select to authenticated using (true);
create policy schicht_write on schicht for all to authenticated
  using (hat_rolle(array['captain', 'ok']::rolle[])) with check (hat_rolle(array['captain', 'ok']::rolle[]));

create policy einteilung_self on schicht_einteilung for select to authenticated
  using (person_id = current_person_id());
create policy einteilung_captain on schicht_einteilung for all to authenticated
  using (hat_rolle(array['ok']::rolle[])
         or exists (select 1 from schicht s where s.id = schicht_einteilung.schicht_id and s.captain_id = current_person_id()))
  with check (hat_rolle(array['ok']::rolle[])
         or exists (select 1 from schicht s where s.id = schicht_einteilung.schicht_id and s.captain_id = current_person_id()));

create policy credit_regel_read on credit_regel for select to authenticated using (true);
create policy credit_regel_write on credit_regel for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));

create policy credit_self on credit_buchung for select to authenticated
  using (person_id = current_person_id());
create policy credit_staff on credit_buchung for select to authenticated
  using (hat_rolle(array['ok', 'finanzen']::rolle[]));
create policy credit_korrektur on credit_buchung for insert to authenticated
  with check (hat_rolle(array['ok', 'finanzen']::rolle[]) and quelle in ('korrektur', 'auszahlung', 'spende'));

-- Gastronomie
create policy mahlzeit_read on mahlzeit for select to authenticated using (true);
create policy mahlzeit_write on mahlzeit for all to authenticated
  using (hat_rolle(array['hospitality']::rolle[])) with check (hat_rolle(array['hospitality']::rolle[]));
create policy option_read on mahlzeit_option for select to authenticated using (true);
create policy option_write on mahlzeit_option for all to authenticated
  using (hat_rolle(array['hospitality']::rolle[])) with check (hat_rolle(array['hospitality']::rolle[]));
create policy wahl_self on mahlzeit_wahl for select to authenticated
  using (person_id = current_person_id());
create policy wahl_staff on mahlzeit_wahl for all to authenticated
  using (hat_rolle(array['hospitality']::rolle[])) with check (hat_rolle(array['hospitality']::rolle[]));
-- Hinweis: Upgrade-Buchung mit Kontingent analog zu buche_termin als Funktion ergänzen (Stufe 2)

-- Community und Ankündigungen
create policy ankuendigung_read on ankuendigung for select to authenticated
  using (gueltig_ab <= now() and (gueltig_bis is null or gueltig_bis > now()));
create policy ankuendigung_write on ankuendigung for all to authenticated
  using (hat_rolle(array['programme', 'ok']::rolle[])) with check (hat_rolle(array['programme', 'ok']::rolle[]));

create policy verein_read on verein for select to authenticated
  using (profil_freigegeben or hat_rolle(array['ok']::rolle[]));
create policy verein_write on verein for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));

create policy buddy_read on buddy_paar for select to authenticated
  using (current_person_id() in (buddy_person_id, neu_person_id) or hat_rolle(array['ok']::rolle[]));
create policy buddy_write on buddy_paar for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));

create policy feedback_insert on feedback for insert to authenticated
  with check (person_id is null or person_id = current_person_id());
create policy feedback_read on feedback for select to authenticated
  using (hat_rolle(array['ok', 'programme']::rolle[]));

create policy passport_aufgabe_read on passport_aufgabe for select to authenticated using (true);
create policy passport_self on passport_erledigt for all to authenticated
  using (person_id = current_person_id()) with check (person_id = current_person_id());

create policy fundsache_read on fundsache for select to authenticated using (true);
create policy fundsache_write on fundsache for all to authenticated
  using (hat_rolle(array['crew', 'captain', 'hospitality']::rolle[]))
  with check (hat_rolle(array['crew', 'captain', 'hospitality']::rolle[]));

-- Sync und Audit: nur OK lesen
create policy sync_read on sync_lauf for select to authenticated using (hat_rolle(array['ok']::rolle[]));
create policy klaerung_staff on sync_klaerung for all to authenticated
  using (hat_rolle(array['ok', 'hospitality']::rolle[])) with check (hat_rolle(array['ok', 'hospitality']::rolle[]));
create policy audit_read on audit_log for select to authenticated using (hat_rolle(array['ok']::rolle[]));

-- Views laufen mit Owner-Rechten (umgehen RLS): Personenbezogene nie direkt freigeben
revoke all on konflikt, fast_lane_bereit, credit_saldo, kuechenexport, einwilligung_aktuell,
              person_nacht, zimmer_wunsch_gegenseitig, person_interesse_sportart from anon, authenticated;
revoke all on termin_belegung from anon;
grant select on termin_belegung to authenticated;

-- Funktionen: Supabase gibt neue Funktionen standardmässig für alle frei → zuerst alles entziehen,
-- dann nur die Hilfsfunktionen der Policies und die öffentlichen Aktionen freigeben
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function current_person_id(), hat_rolle(rolle[]), hat_rolle_bereich(rolle, text),
                          buche_termin(uuid), storniere_buchung(uuid), nehme_platz_an(uuid),
                          setze_anwesenheit(uuid, boolean), buche_schicht(uuid),
                          loese_credit_ein(uuid, numeric), checkin_scan(text),
                          checkin_bestaetigen(uuid, checkin_lane, text),
                          lade_talent_ein(text, text, text, text, boolean), schlage_zimmer_matches_vor(real),
                          etiketten(rolle)
  to authenticated;
grant execute on function ordne_ticket_zu(uuid, jsonb) to service_role;
-- Nicht freigegeben (nur intern, Sync bzw. Cron): naechste_anbieten, angebote_verfallen, person_belegt,
-- gib_person_frei, ordne_ticket_zu (nur service_role)

-- Staff-Zugriff auf Konflikte, Fast Lane, Saldo und Küchenexport:
-- über Edge Functions mit service_role oder eigene security-definer-Funktionen mit Rollenprüfung.

-- ---------------------------------------------------------------------
-- 16  Cron-Jobs
-- ---------------------------------------------------------------------
select cron.schedule('angebote-verfallen', '* * * * *', $$select public.angebote_verfallen()$$);
-- Eventfrog-Sync (Edge Function «eventfrog-sync») alle 15 Minuten:
-- per Supabase Dashboard → Integrations → Cron → «Edge Function» einrichten,
-- damit der Service-Key nicht im SQL steht.

-- ---------------------------------------------------------------------
-- Startdaten (Vorschläge aus dem Konzept, vom OK zu bestätigen)
-- ---------------------------------------------------------------------
insert into credit_regel (bis_minuten, betrag_chf) values (30, 5), (60, 10), (90, 15), (120, 20);

insert into nacht (datum, bezeichnung) values
  ('2027-09-24', 'Freitag auf Samstag'),
  ('2027-09-25', 'Samstag auf Sonntag');

-- Essenszeiten gemäss Reservation 2027 (Konzept S. 4)
insert into mahlzeit (tag, art, start, ende) values
  ('2027-09-24', 'abend',       '2027-09-24 18:15+02', '2027-09-24 19:15+02'),
  ('2027-09-25', 'fruehstueck', '2027-09-25 06:45+02', '2027-09-25 08:30+02'),
  ('2027-09-25', 'mittag',      '2027-09-25 12:15+02', '2027-09-25 13:15+02'),
  ('2027-09-25', 'abend',       '2027-09-25 18:15+02', '2027-09-25 19:15+02'),
  ('2027-09-26', 'fruehstueck', '2027-09-26 06:45+02', '2027-09-26 08:30+02'),
  ('2027-09-26', 'mittag',      '2027-09-26 12:15+02', '2027-09-26 13:15+02');

-- Zimmerkategorien des SZK (Ticketkategorien 2026)
insert into zimmer_kategorie (code, name_de, name_en, betten, bad) values
  ('standard', 'Standard: 1 Bett im 3er-Zimmer, Dusche/WC im Flur', 'Standard: bed in triple room, shared bathroom', 3, 'flur'),
  ('comfort',  'Comfort: 1 Bett im 2er-Zimmer, Dusche/WC im Zimmer', 'Comfort: bed in double room, private bathroom', 2, 'im_zimmer'),
  ('hotel',    'Hotel: 1 Bett im 2er-Zimmer, Dusche/WC im Zimmer',   'Hotel: bed in double room, private bathroom',   2, 'im_zimmer'),
  ('einzel',   'Einzelzimmer, Dusche/WC im Flur',                    'Single room, shared bathroom',                  1, 'flur');

-- Ticketkategorien: eventfrog_kategorie_id nachtragen, sobald die Kategorien in Eventfrog angelegt sind.
-- Talents, Extended Crew und OK schlafen standardmässig in «Standard»; ein bewusstes Upgrade
-- setzt Hospitality pro Belegung (kategorie_abweichung_ok).
insert into ticket_kategorie_def (name, art, rolle, mit_uebernachtung, zimmer_kategorie, zimmer_exklusiv, gueltig_von, gueltig_bis, aktiv) values
  ('Standard',            'teilnahme', 'gast',                true,  'standard', false, '2027-09-24 16:00+02', '2027-09-26 16:00+02', true),
  ('Comfort',             'teilnahme', 'gast',                true,  'comfort',  false, '2027-09-24 16:00+02', '2027-09-26 16:00+02', true),
  ('Hotel',               'teilnahme', 'gast',                true,  'hotel',    false, '2027-09-24 16:00+02', '2027-09-26 16:00+02', true),
  ('Einzel',              'teilnahme', 'gast',                true,  'einzel',   false, '2027-09-24 16:00+02', '2027-09-26 16:00+02', true),
  ('Hotel Einzelzimmer',  'teilnahme', 'gast',                true,  'hotel',    true,  '2027-09-24 16:00+02', '2027-09-26 16:00+02', false),
  ('Talent',              'teilnahme', 'talent',              true,  'standard', false, '2027-09-24 16:00+02', '2027-09-26 16:00+02', true),
  ('Professional Talent', 'teilnahme', 'professional_talent', true,  'standard', false, '2027-09-24 16:00+02', '2027-09-26 16:00+02', true),
  ('Extended Crew',       'teilnahme', 'extended_crew',       true,  'standard', false, '2027-09-24 16:00+02', '2027-09-26 16:00+02', true),
  ('OK',                  'teilnahme', 'ok',                  true,  'standard', false, '2027-09-24 12:00+02', '2027-09-26 18:00+02', true),
  ('Tagesticket Samstag', 'teilnahme', 'gast',                false, null,       false, '2027-09-25 08:00+02', '2027-09-25 23:59+02', true),
  ('Zusatz BLS-AED-Kurs', 'zusatz',    null,                  false, null,       false, '2027-09-24 14:00+02', '2027-09-24 17:00+02', true);
-- Beim BLS-Kurs termin_id setzen, sobald der Termin angelegt ist; Essens-Upgrades als Zusatz mit mahlzeit_option_id.

insert into ticket_kategorie_nacht (kategorie_id, nacht)
select k.id, n.datum from ticket_kategorie_def k cross join nacht n where k.mit_uebernachtung and k.art = 'teilnahme';

insert into ticket_kategorie_mahlzeit (kategorie_id, mahlzeit_id)
select k.id, m.id from ticket_kategorie_def k cross join mahlzeit m where k.mit_uebernachtung and k.art = 'teilnahme';

insert into ticket_kategorie_mahlzeit (kategorie_id, mahlzeit_id)
select k.id, m.id from ticket_kategorie_def k join mahlzeit m on m.tag = '2027-09-25' and m.art in ('mittag', 'abend')
 where k.name = 'Tagesticket Samstag';
