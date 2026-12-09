-- =====================================================================
-- SPOWE 2027 – «Wer ist dabei»: freiwillige Profile, Winken, WhatsApp-Gruppenlinks
--
-- Grundregeln
--   * Standardmässig unsichtbar. Wer das Profil nicht selbst einschaltet, erscheint nirgends.
--   * Sichtbar nur für eingeloggte Personen mit gültigem Teilnahmeticket. Nie öffentlich.
--   * Jedes Feld ist freiwillig; leere Felder werden nicht angezeigt.
--   * Das Profil hat eigene Felder (Spitzname, Pronomen, Verein …) und zeigt nichts aus den
--     übrigen Personendaten – auch nicht die SMS-Nummer.
--   * Winken geht nur zwischen sichtbaren Profilen.
--   * 30 Tage nach dem Weekend gelöscht, ausser «fürs nächste Jahr behalten».
-- =====================================================================

create table social_profil (
  person_id          uuid primary key references person (id) on delete cascade,
  sichtbar           boolean not null default false,
  spitzname          text check (char_length(spitzname) <= 40),
  pronomen           text check (char_length(pronomen) <= 30),
  foto_pfad          text,                           -- Pfad im Storage-Bucket social-fotos: <person_id>/<datei>
  verein             text check (char_length(verein) <= 80),
  ort                text check (char_length(ort) <= 60),
  sportarten         text[] not null default '{}',
  erstmals_dabei     boolean,
  instagram          text check (instagram ~ '^[A-Za-z0-9._]{1,30}$'),
  telegram           text check (telegram ~ '^[A-Za-z0-9_]{5,32}$'),
  whatsapp           text check (char_length(whatsapp) <= 25),   -- bewusst eigenes Feld, nicht die SMS-Nummer
  bio                text check (char_length(bio) <= 160),
  sprachen           text[] not null default '{}',
  behalten           boolean not null default false,              -- Profil fürs nächste Jahr behalten
  ausgeblendet       boolean not null default false,              -- durch das OK (Meldung)
  ausgeblendet_grund text,
  erstellt_am        timestamptz not null default now(),
  geaendert_am       timestamptz not null default now()
);

create trigger social_profil_geaendert before update on social_profil
  for each row execute function setze_geaendert_am();

-- Witzige Fragen: das OK pflegt die Liste, jede Person beantwortet höchstens drei
create table social_frage (
  code         text primary key,
  text_de      text not null,
  text_en      text not null,
  aktiv        boolean not null default true,
  reihenfolge  int not null default 0
);

insert into social_frage (code, text_de, text_en, reihenfolge) values
  ('talent',     'Mein unnötigstes Talent …',                     'My most useless talent …',                    1),
  ('nie',        'Sportart, die ich nie ausprobieren werde …',     'A sport I will never try …',                  2),
  ('song',       'Mein Guilty-Pleasure-Song beim Training …',      'My guilty-pleasure workout song …',           3),
  ('weekend',    'Am Weekend findest du mich am ehesten …',        'At the weekend you''ll most likely find me …', 4),
  ('ritual',     'Mein Ritual vor dem Wettkampf …',                'My pre-competition ritual …',                 5),
  ('snack',      'Ohne diesen Snack geht nichts …',                'I can''t function without this snack …',      6),
  ('peinlich',   'Mein peinlichster Sportmoment …',                'My most embarrassing sports moment …',        7),
  ('superkraft', 'Wenn Sport eine Superkraft wäre, wäre meine …',  'If sport were a superpower, mine would be …', 8);

create table social_antwort (
  person_id  uuid not null references social_profil (person_id) on delete cascade,
  frage_code text not null references social_frage (code) on delete cascade,
  antwort    text not null check (char_length(antwort) between 1 and 140),
  primary key (person_id, frage_code)
);

create or replace function pruefe_max_antworten() returns trigger language plpgsql as $$
begin
  if (select count(*) from social_antwort where person_id = new.person_id and frage_code <> new.frage_code) >= 3 then
    raise exception 'Höchstens drei Fragen pro Profil';
  end if;
  return new;
end $$;
create trigger social_antwort_max before insert on social_antwort
  for each row execute function pruefe_max_antworten();

create table social_winken (
  von_person_id uuid not null references person (id) on delete cascade,
  an_person_id  uuid not null references person (id) on delete cascade,
  gewunken_am   timestamptz not null default now(),
  gesehen_am    timestamptz,
  primary key (von_person_id, an_person_id),
  check (von_person_id <> an_person_id)
);

create table social_meldung (
  id                uuid primary key default gen_random_uuid(),
  von_person_id     uuid references person (id) on delete set null,
  gemeldet_person_id uuid not null references person (id) on delete cascade,
  grund             text not null check (char_length(grund) between 1 and 500),   -- Auswahl in der App, z. B. «Foto», «Belästigung»
  erstellt_am       timestamptz not null default now(),
  erledigt_am       timestamptz,
  erledigt_von      uuid references person (id)
);

-- Hilfsfunktionen
create or replace function hat_teilnahmeticket(p_person uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
                  where t.person_id = p_person and t.status = 'gueltig' and k.art = 'teilnahme')
$$;

create or replace function social_sichtbar(p_person uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from social_profil s
                  where s.person_id = p_person and s.sichtbar and not s.ausgeblendet)
     and hat_teilnahmeticket(p_person)
$$;

-- Rechte
alter table social_profil  enable row level security;
alter table social_frage   enable row level security;
alter table social_antwort enable row level security;
alter table social_winken  enable row level security;
alter table social_meldung enable row level security;

-- Eigenes Profil: immer lesen und bearbeiten (ausser «ausgeblendet» zurücksetzen, siehe Trigger)
create policy social_eigen on social_profil for all to authenticated
  using (person_id = current_person_id()) with check (person_id = current_person_id());
-- Andere: nur sichtbare, und nur wenn man selbst ein Teilnahmeticket hat
create policy social_andere on social_profil for select to authenticated
  using (social_sichtbar(person_id) and hat_teilnahmeticket(current_person_id()));
-- OK: alle (für Meldungen), auch unsichtbare
create policy social_ok on social_profil for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));

-- Nur das OK darf ein Profil ausblenden oder wieder einblenden
-- Bewusst OHNE security definer: current_user ist dann die Rolle der App (authenticated), nicht der Owner.
-- Funktionen wie melde_profil() laufen als Owner und dürfen ausblenden.
create or replace function social_schutz_ausblenden() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.ausgeblendet is distinct from old.ausgeblendet or new.ausgeblendet_grund is distinct from old.ausgeblendet_grund)
     and current_user in ('authenticated', 'anon') and not hat_rolle(array['ok']::rolle[]) then
    raise exception 'Nur das OK kann ein Profil aus- oder einblenden';
  end if;
  return new;
end $$;
create trigger social_profil_schutz before update on social_profil
  for each row execute function social_schutz_ausblenden();

create policy frage_read on social_frage for select to authenticated using (true);
create policy frage_write on social_frage for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));

create policy antwort_eigen on social_antwort for all to authenticated
  using (person_id = current_person_id()) with check (person_id = current_person_id());
create policy antwort_andere on social_antwort for select to authenticated
  using (social_sichtbar(person_id) and hat_teilnahmeticket(current_person_id()));

-- Winken: lesen, was man selbst gesendet oder erhalten hat; gesendet wird über winke()
create policy winken_eigen on social_winken for select to authenticated
  using (current_person_id() in (von_person_id, an_person_id));
create policy winken_gesehen on social_winken for update to authenticated
  using (an_person_id = current_person_id()) with check (an_person_id = current_person_id());

create policy meldung_ok on social_meldung for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));

-- Winken: nur wer selbst sichtbar ist, darf winken, und nur sichtbaren Profilen; max. 30 pro Tag
create or replace function winke(p_an uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_ich uuid := current_person_id();
begin
  if not social_sichtbar(v_ich) then raise exception 'Schalte zuerst dein eigenes Profil sichtbar, um zu winken'; end if;
  if not social_sichtbar(p_an) then raise exception 'Profil nicht gefunden'; end if;
  if (select count(*) from social_winken where von_person_id = v_ich and gewunken_am > now() - interval '1 day') >= 30 then
    raise exception 'Genug gewunken für heute';
  end if;
  insert into social_winken (von_person_id, an_person_id) values (v_ich, p_an)
  on conflict do nothing;        -- zweimal winken zählt als einmal
end $$;

-- Winken zurücknehmen
create or replace function winken_zuruecknehmen(p_an uuid) returns void
language sql security definer set search_path = public as $$
  delete from social_winken where von_person_id = current_person_id() and an_person_id = p_an
$$;

-- Melden: jede Person mit Ticket; drei offene Meldungen von verschiedenen Personen blenden sofort aus
create or replace function melde_profil(p_person uuid, p_grund text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not hat_teilnahmeticket(current_person_id()) then raise exception 'Keine Berechtigung'; end if;
  insert into social_meldung (von_person_id, gemeldet_person_id, grund) values (current_person_id(), p_person, p_grund);
  if (select count(distinct von_person_id) from social_meldung
       where gemeldet_person_id = p_person and erledigt_am is null) >= 3 then
    update social_profil set ausgeblendet = true, ausgeblendet_grund = 'automatisch: 3 Meldungen'
     where person_id = p_person;
  end if;
end $$;

-- Profil ausblenden lässt auch das Winken verschwinden: Liste der eigenen Winker nur von Sichtbaren
create or replace function meine_winker() returns table (person_id uuid, gewunken_am timestamptz, neu boolean)
language sql stable security definer set search_path = public as $$
  select w.von_person_id, w.gewunken_am, w.gesehen_am is null
    from social_winken w
   where w.an_person_id = current_person_id() and social_sichtbar(w.von_person_id)
   order by w.gewunken_am desc
$$;

-- Fotos: privater Bucket, Ordner = eigene person_id; lesen nur mit Ticket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('social-fotos', 'social-fotos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy social_foto_lesen on storage.objects for select to authenticated
  using (bucket_id = 'social-fotos' and hat_teilnahmeticket(current_person_id())
         and (social_sichtbar(((storage.foldername(name))[1])::uuid)
              or (storage.foldername(name))[1] = current_person_id()::text
              or hat_rolle(array['ok']::rolle[])));
create policy social_foto_hochladen on storage.objects for insert to authenticated
  with check (bucket_id = 'social-fotos' and (storage.foldername(name))[1] = current_person_id()::text);
create policy social_foto_aendern on storage.objects for update to authenticated
  using (bucket_id = 'social-fotos' and (storage.foldername(name))[1] = current_person_id()::text);
create policy social_foto_loeschen on storage.objects for delete to authenticated
  using (bucket_id = 'social-fotos' and (storage.foldername(name))[1] = current_person_id()::text);

-- WhatsApp-Gruppen: jede Person sieht nur die Einladungslinks ihrer Rollen
create table gruppenlink (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  url          text not null check (url like 'https://chat.whatsapp.com/%'),
  fuer_rollen  rolle[] not null,                  -- z. B. {gast,talent,...} | {crew,extended_crew,captain} | {ok}
  reihenfolge  int not null default 0
);
alter table gruppenlink enable row level security;
create policy gruppenlink_read on gruppenlink for select to authenticated
  using (exists (select 1 from rolle_zuordnung r where r.person_id = current_person_id() and r.rolle = any (fuer_rollen))
         or hat_rolle(array['ok']::rolle[]));
create policy gruppenlink_write on gruppenlink for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));

-- Nach dem Weekend: nicht behaltene Profile löschen (Fotos löscht die Edge Function «social-aufraeumen»)
create table social_foto_loeschen (pfad text primary key, vorgemerkt_am timestamptz not null default now());

create or replace function social_nach_weekend_loeschen() returns int
language plpgsql security definer set search_path = public as $$
declare v_ende timestamptz := (select max(gueltig_bis) from ticket_kategorie_def where art = 'teilnahme');
        v_anz int;
begin
  if v_ende is null or now() < v_ende + interval '30 days' then return 0; end if;
  insert into social_foto_loeschen (pfad)
  select foto_pfad from social_profil where not behalten and foto_pfad is not null
  on conflict do nothing;
  delete from social_winken;
  delete from social_meldung where erledigt_am is not null;
  with d as (delete from social_profil where not behalten returning 1) select count(*) into v_anz from d;
  return v_anz;
end $$;

revoke execute on function social_nach_weekend_loeschen(), social_sichtbar(uuid), hat_teilnahmeticket(uuid)
  from public, anon;
grant execute on function social_sichtbar(uuid), hat_teilnahmeticket(uuid) to authenticated;   -- für die Policies
grant execute on function winke(uuid), winken_zuruecknehmen(uuid), melde_profil(uuid, text), meine_winker()
  to authenticated;
revoke execute on function winke(uuid), winken_zuruecknehmen(uuid), melde_profil(uuid, text), meine_winker() from anon;

select cron.schedule('social-loeschen', '15 3 * * *', $$select public.social_nach_weekend_loeschen()$$);
