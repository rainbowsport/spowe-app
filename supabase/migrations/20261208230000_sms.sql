-- =====================================================================
-- SPOWE 2027 – SMS über eCall
-- Nur für dringende Meldungen am Weekend; alles andere läuft per Mail.
-- SMS gehen an alle mit Handynummer (Grundlage: AGB/Datenschutzerklärung), ausser wer sich in der
-- App abgemeldet hat (einwilligung art 'sms', erteilt = false), und nur im Zeitfenster des Weekends
-- (ausser Notfallmeldungen).
-- Versendet wird von der Edge Function «sms-versand» (jede Minute per Cron).
-- =====================================================================

insert into app_einstellung (schluessel, wert, bemerkung) values
  ('sms_aktiv',       'true',                   'false = alle SMS pausieren (auch Notfall)'),
  ('sms_fenster_von', '2027-09-24 12:00+02',    'SMS nur ab diesem Zeitpunkt …'),
  ('sms_fenster_bis', '2027-09-26 20:00+02',    '… bis zu diesem Zeitpunkt (Notfallmeldungen ausgenommen)');

create table sms_ausgang (
  id                uuid primary key default gen_random_uuid(),
  person_id         uuid references person (id) on delete cascade,
  empfaenger        text not null,                    -- Nummer wie erfasst; normalisiert wird beim Versand
  vorlage           text not null check (vorlage in ('platz_frei', 'termin_geaendert', 'termin_abgesagt',
                                                     'schicht_erinnerung', 'rundmeldung')),
  sprache           sprache not null default 'de',
  daten             jsonb not null default '{}',
  notfall           boolean not null default false,
  dedup             text unique,
  status            mail_status not null default 'wartend',
  versuche          int not null default 0,
  naechster_versuch timestamptz not null default now(),
  fehler            text,
  ecall_message_id  text,
  erstellt_am       timestamptz not null default now(),
  gesendet_am       timestamptz
);
create index sms_ausgang_offen_idx on sms_ausgang (naechster_versuch) where status = 'wartend';

alter table sms_ausgang enable row level security;
create policy sms_read on sms_ausgang for select to authenticated using (hat_rolle(array['ok']::rolle[]));

-- Darf diese Person jetzt eine SMS bekommen?
create or replace function sms_erlaubt(p_person uuid, p_notfall boolean default false) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_von timestamptz := (select wert::timestamptz from app_einstellung where schluessel = 'sms_fenster_von');
  v_bis timestamptz := (select wert::timestamptz from app_einstellung where schluessel = 'sms_fenster_bis');
begin
  if coalesce((select wert from app_einstellung where schluessel = 'sms_aktiv'), 'false') <> 'true' then return false; end if;
  if not p_notfall and (now() < v_von or now() > v_bis) then return false; end if;
  return exists (select 1 from person p where p.id = p_person and nullif(trim(p.telefon), '') is not null)
     -- Grundlage sind AGB/Datenschutzerklärung: Standard ja; ausgenommen, wer in der App «keine SMS» gewählt hat
     and coalesce((select e.erteilt from einwilligung e where e.person_id = p_person and e.art = 'sms'
                    order by e.zeitpunkt desc limit 1), true);
end $$;

create or replace function plane_sms(p_person uuid, p_vorlage text, p_daten jsonb, p_dedup text,
                                     p_notfall boolean default false)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_p person;
begin
  if not sms_erlaubt(p_person, p_notfall) then return false; end if;
  select * into v_p from person where id = p_person;
  insert into sms_ausgang (person_id, empfaenger, vorlage, sprache, daten, notfall, dedup)
  values (p_person, trim(v_p.telefon), p_vorlage, v_p.sprache,
          jsonb_build_object('vorname', coalesce(nullif(v_p.anzeigename, ''), v_p.vorname)) || coalesce(p_daten, '{}'),
          p_notfall, p_dedup)
  on conflict (dedup) do nothing;
  return found;
end $$;

-- Auslöser 1: Platz frei → zusätzlich zur Mail eine SMS (nur im Fenster; dort ist die Frist kurz)
create or replace function trg_buchung_platz_frei_sms() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_titel text; v_start timestamptz;
begin
  if new.status = 'angeboten' and old.status is distinct from 'angeboten' then
    select a.titel_de, t.start into v_titel, v_start
      from termin t join angebot a on a.id = t.angebot_id where t.id = new.termin_id;
    perform plane_sms(new.person_id, 'platz_frei',
      jsonb_build_object('titel', v_titel, 'start', v_start, 'frist', new.angeboten_bis),
      'sms_platz_frei:' || new.id || ':' || new.angeboten_bis);
  end if;
  return new;
end $$;

create trigger buchung_platz_frei_sms
  after update of status on buchung
  for each row execute function trg_buchung_platz_frei_sms();

-- Auslöser 2: Termin abgesagt, verschoben oder in einen anderen Raum verlegt → alle Gebuchten
create or replace function trg_termin_aenderung_sms() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_vorlage text;
  v_titel   text;
  v_raum    text;
  r         record;
begin
  if new.typ <> 'programm' or old.status not in ('buchbar', 'laufend') then return new; end if;

  if new.status = 'abgesagt' and old.status <> 'abgesagt' then
    v_vorlage := 'termin_abgesagt';
  elsif new.start is distinct from old.start or new.ressource_id is distinct from old.ressource_id then
    v_vorlage := 'termin_geaendert';
  else
    return new;
  end if;

  select titel_de into v_titel from angebot where id = new.angebot_id;
  select name into v_raum from ressource where id = new.ressource_id;

  for r in select person_id from buchung where termin_id = new.id and status in ('gebucht', 'angeboten') loop
    perform plane_sms(r.person_id, v_vorlage,
      jsonb_build_object('titel', v_titel, 'start', new.start, 'raum', v_raum),
      'sms_termin:' || new.id || ':' || v_vorlage || ':' || new.start || ':' || coalesce(new.ressource_id::text, '') ||
      ':' || r.person_id);
  end loop;
  return new;
end $$;

create trigger termin_aenderung_sms
  after update of status, start, ressource_id on termin
  for each row execute function trg_termin_aenderung_sms();

-- Planung (pg_cron, alle 5 Min.): Crew-Schicht beginnt in 10–20 Minuten
create or replace function plane_schicht_erinnerungen() returns int
language plpgsql security definer set search_path = public as $$
declare v_anz int := 0; r record;
begin
  for r in
    select e.id, e.person_id, s.aufgabe, s.start, res.name as ort
      from schicht_einteilung e
      join schicht s on s.id = e.schicht_id
      left join ressource res on res.id = s.ort_ressource_id
     where e.status in ('gebucht', 'bestaetigt')
       and s.start between now() + interval '10 minutes' and now() + interval '20 minutes'
  loop
    if plane_sms(r.person_id, 'schicht_erinnerung',
                 jsonb_build_object('aufgabe', r.aufgabe, 'start', r.start, 'ort', r.ort),
                 'sms_schicht:' || r.id) then
      v_anz := v_anz + 1;
    end if;
  end loop;
  return v_anz;
end $$;

-- Rundmeldung durch das OK: an alle, an die Gebuchten eines Termins oder an eine Crew-Aufgabe
-- p_zielgruppe: 'alle' | 'termin' (p_ziel = termin.id) | 'crew' (p_ziel = crew_aufgabe als Text)
create or replace function rundmeldung_empfaenger(p_zielgruppe text, p_ziel text)
returns table (person_id uuid)
language sql stable security definer set search_path = public as $$
  select distinct t.person_id from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
   where p_zielgruppe = 'alle' and t.status = 'gueltig' and k.art = 'teilnahme' and t.person_id is not null
  union
  select b.person_id from buchung b
   where p_zielgruppe = 'termin' and b.termin_id::text = p_ziel and b.status in ('gebucht', 'angeboten')
  union
  select e.person_id from schicht_einteilung e join schicht s on s.id = e.schicht_id
   where p_zielgruppe = 'crew' and s.aufgabe::text = p_ziel and e.status in ('gebucht', 'bestaetigt')
     and s.start::date = current_date
$$;

-- Vorschau vor dem Senden: wie viele erreicht, wie viele SMS-Teile, ungefähre Kosten
create or replace function rundmeldung_vorschau(p_text text, p_zielgruppe text, p_ziel text default null,
                                                p_notfall boolean default false)
returns table (personen int, mit_sms int, teile_pro_sms int, sms_total int, kosten_chf_ca numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_len int := char_length(p_text); v_teile int;
begin
  if not hat_rolle(array['ok', 'programme', 'captain']::rolle[]) then raise exception 'Keine Berechtigung'; end if;
  v_teile := case when v_len <= 160 then 1 else ceil(v_len / 153.0)::int end;
  return query
  select count(*)::int,
         count(*) filter (where sms_erlaubt(r.person_id, p_notfall))::int,
         v_teile,
         (count(*) filter (where sms_erlaubt(r.person_id, p_notfall)) * v_teile)::int,
         round(count(*) filter (where sms_erlaubt(r.person_id, p_notfall)) * v_teile * 0.10, 2)
    from rundmeldung_empfaenger(p_zielgruppe, p_ziel) r;
end $$;

create or replace function sende_rundmeldung(p_text text, p_zielgruppe text, p_ziel text default null,
                                             p_notfall boolean default false)
returns int language plpgsql security definer set search_path = public as $$
declare v_anz int := 0; v_id uuid := gen_random_uuid(); r record;
begin
  if not hat_rolle(array['ok', 'programme', 'captain']::rolle[]) then raise exception 'Keine Berechtigung'; end if;
  if p_notfall and not hat_rolle(array['ok']::rolle[]) then raise exception 'Notfallmeldungen nur durch das OK'; end if;
  if char_length(trim(p_text)) = 0 or char_length(p_text) > 459 then
    raise exception 'Text leer oder zu lang (max. 459 Zeichen = 3 SMS-Teile)';
  end if;
  for r in select person_id from rundmeldung_empfaenger(p_zielgruppe, p_ziel) loop
    if plane_sms(r.person_id, 'rundmeldung',
                 jsonb_build_object('text', p_text, 'von', current_person_id()),
                 'sms_rund:' || v_id || ':' || r.person_id, p_notfall) then
      v_anz := v_anz + 1;
    end if;
  end loop;
  insert into audit_log (tabelle, datensatz_id, aktion, neu, person_id)
  values ('sms_rundmeldung', v_id::text, 'SEND',
          jsonb_build_object('text', p_text, 'zielgruppe', p_zielgruppe, 'ziel', p_ziel, 'notfall', p_notfall,
                             'sms', v_anz), current_person_id());
  return v_anz;
end $$;

-- Für «sms-versand»
create or replace function hole_sms(p_anzahl int default 50) returns setof sms_ausgang
language sql security definer set search_path = public as $$
  update sms_ausgang s set status = 'in_arbeit', versuche = s.versuche + 1, naechster_versuch = now()
   where s.id in (select id from sms_ausgang
                   where status = 'wartend' and naechster_versuch <= now()
                   order by notfall desc, naechster_versuch limit p_anzahl
                   for update skip locked)
  returning s.*
$$;

create or replace function sms_ergebnis(p_id uuid, p_ok boolean, p_message_id text default null,
                                        p_fehler text default null, p_endgueltig boolean default false)
returns void language plpgsql security definer set search_path = public as $$
declare v_versuche int;
begin
  if p_ok then
    update sms_ausgang set status = 'gesendet', gesendet_am = now(), ecall_message_id = p_message_id, fehler = null
     where id = p_id;
  else
    select versuche into v_versuche from sms_ausgang where id = p_id;
    update sms_ausgang
       set status = case when p_endgueltig or v_versuche >= 4 then 'fehler'::mail_status else 'wartend'::mail_status end,
           naechster_versuch = now() + interval '1 minute' * power(2, v_versuche - 1),   -- 1, 2, 4 Min.: SMS sind eilig
           fehler = left(p_fehler, 1000)
     where id = p_id;
  end if;
end $$;

-- Abgelaufene «Platz frei»-SMS nicht mehr verschicken (Frist vorbei)
create or replace function sms_veraltete_abbrechen() returns int
language sql security definer set search_path = public as $$
  with u as (
    update sms_ausgang set status = 'abgebrochen', fehler = 'Frist abgelaufen'
     where status = 'wartend' and vorlage = 'platz_frei' and (daten->>'frist')::timestamptz < now()
    returning 1)
  select count(*)::int from u
$$;

-- Hängengebliebene wieder freigeben
create or replace function sms_entsperren() returns int
language sql security definer set search_path = public as $$
  with u as (
    update sms_ausgang set status = 'wartend'
     where status = 'in_arbeit' and naechster_versuch < now() - interval '5 minutes'
    returning 1)
  select count(*)::int from u
$$;

revoke execute on function sms_erlaubt(uuid, boolean), plane_sms(uuid, text, jsonb, text, boolean),
                           plane_schicht_erinnerungen(), rundmeldung_empfaenger(text, text),
                           hole_sms(int), sms_ergebnis(uuid, boolean, text, text, boolean),
                           sms_veraltete_abbrechen(), sms_entsperren()
  from public, anon, authenticated;
grant execute on function rundmeldung_vorschau(text, text, text, boolean),
                          sende_rundmeldung(text, text, text, boolean) to authenticated;
grant execute on function hole_sms(int), sms_ergebnis(uuid, boolean, text, text, boolean) to service_role;

select cron.schedule('sms-schicht-erinnerung', '*/5 * * * *', $$select public.plane_schicht_erinnerungen()$$);
select cron.schedule('sms-aufraeumen', '* * * * *',
                     $$select public.sms_veraltete_abbrechen(); select public.sms_entsperren();$$);
-- Versand (Edge Function «sms-versand», jede Minute): siehe README
