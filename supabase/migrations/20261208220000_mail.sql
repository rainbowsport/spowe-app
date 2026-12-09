-- =====================================================================
-- SPOWE 2027 – Mailversand über Microsoft Graph
-- Warteschlange, Einstellungen, Auslöser und Planungsfunktionen.
-- Versendet wird von der Edge Function «mail-versand» (jede Minute per Cron).
-- Login-Links gehen sofort über die Edge Function «auth-mail-hook».
-- =====================================================================

-- Einstellungen, die das OK pflegt (Fristen, Adresse der App)
create table app_einstellung (
  schluessel text primary key,
  wert       text not null,
  bemerkung  text
);
alter table app_einstellung enable row level security;
create policy einstellung_read on app_einstellung for select to authenticated using (true);
create policy einstellung_write on app_einstellung for all to authenticated
  using (hat_rolle(array['ok']::rolle[])) with check (hat_rolle(array['ok']::rolle[]));

insert into app_einstellung (schluessel, wert, bemerkung) values
  ('precheckin_frist',      '2027-09-10', 'Pre-Check-in bitte bis zu diesem Datum erledigen'),
  ('erinnerung_tage_vorher','14,3',       'Erinnerungen so viele Tage vor der Frist'),
  ('willkommen_aktiv',      'true',       'false = Willkommens-Mails pausieren (z. B. während Tests)');

create type mail_status as enum ('wartend', 'in_arbeit', 'gesendet', 'fehler', 'abgebrochen');

create table mail_ausgang (
  id                uuid primary key default gen_random_uuid(),
  person_id         uuid references person (id) on delete cascade,
  empfaenger        text not null,
  vorlage           text not null check (vorlage in ('willkommen', 'erinnerung_precheckin', 'buchung_offen', 'platz_frei')),
  sprache           sprache not null default 'de',
  daten             jsonb not null default '{}',     -- Inhalte für die Vorlage (Vorname, Termin …)
  dedup             text unique,                      -- verhindert dieselbe Mail zweimal
  status            mail_status not null default 'wartend',
  versuche          int not null default 0,
  naechster_versuch timestamptz not null default now(),
  fehler            text,
  erstellt_am       timestamptz not null default now(),
  gesendet_am       timestamptz
);
create index mail_ausgang_offen_idx on mail_ausgang (naechster_versuch) where status = 'wartend';

alter table mail_ausgang enable row level security;
create policy mail_read on mail_ausgang for select to authenticated using (hat_rolle(array['ok']::rolle[]));
create policy mail_self on mail_ausgang for select to authenticated using (person_id = current_person_id());

-- Mail einplanen (doppelte über dedup werden still ignoriert)
create or replace function plane_mail(p_person uuid, p_vorlage text, p_daten jsonb, p_dedup text)
returns void language plpgsql security definer set search_path = public as $$
declare v_p person;
begin
  select * into v_p from person where id = p_person;
  if not found or v_p.email is null then return; end if;
  insert into mail_ausgang (person_id, empfaenger, vorlage, sprache, daten, dedup)
  values (p_person, v_p.email, p_vorlage, v_p.sprache,
          jsonb_build_object('vorname', coalesce(nullif(v_p.anzeigename, ''), v_p.vorname)) || coalesce(p_daten, '{}'),
          p_dedup)
  on conflict (dedup) do nothing;
end $$;

-- Auslöser 1: gültiges Teilnahmeticket mit Person → Willkommens-Mail (einmal pro Person)
create or replace function trg_ticket_willkommen() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.person_id is not null and new.status = 'gueltig'
     and coalesce((select wert from app_einstellung where schluessel = 'willkommen_aktiv'), 'true') = 'true'
     and exists (select 1 from ticket_kategorie_def k where k.id = new.kategorie_id and k.art = 'teilnahme') then
    perform plane_mail(new.person_id, 'willkommen',
      jsonb_build_object('kategorie', (select name from ticket_kategorie_def where id = new.kategorie_id)),
      'willkommen:' || new.person_id);
  end if;
  return new;
end $$;

create trigger ticket_willkommen
  after insert or update of person_id, status on ticket
  for each row execute function trg_ticket_willkommen();

-- Auslöser 2: Platz auf der Warteliste frei → Mail mit Frist
create or replace function trg_buchung_platz_frei() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_titel text; v_start timestamptz;
begin
  if new.status = 'angeboten' and old.status is distinct from 'angeboten' then
    select a.titel_de, t.start into v_titel, v_start
      from termin t join angebot a on a.id = t.angebot_id where t.id = new.termin_id;
    perform plane_mail(new.person_id, 'platz_frei',
      jsonb_build_object('titel', v_titel, 'start', v_start, 'frist', new.angeboten_bis, 'buchung_id', new.id),
      'platz_frei:' || new.id || ':' || new.angeboten_bis);
  end if;
  return new;
end $$;

create trigger buchung_platz_frei
  after update of status on buchung
  for each row execute function trg_buchung_platz_frei();

-- Planung (pg_cron, täglich): Erinnerung an offenen Pre-Check-in
create or replace function plane_precheckin_erinnerungen() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_frist date := (select wert::date from app_einstellung where schluessel = 'precheckin_frist');
  v_tage  int;
  v_anz   int := 0;
  r       record;
begin
  if v_frist is null then return 0; end if;
  foreach v_tage in array string_to_array(coalesce((select wert from app_einstellung
                                                     where schluessel = 'erinnerung_tage_vorher'), ''), ',')::int[]
  loop
    if current_date = v_frist - v_tage then
      for r in
        select distinct t.person_id from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
         where t.status = 'gueltig' and k.art = 'teilnahme' and t.person_id is not null
           and not exists (select 1 from profil_logistik l where l.person_id = t.person_id
                             and l.pre_checkin_abgeschlossen_am is not null)
      loop
        perform plane_mail(r.person_id, 'erinnerung_precheckin', jsonb_build_object('frist', v_frist),
                           'erinnerung:' || r.person_id || ':' || v_tage);
        v_anz := v_anz + 1;
      end loop;
    end if;
  end loop;
  return v_anz;
end $$;

-- Planung (pg_cron, stündlich): eine Buchungsphase hat begonnen → alle mit Teilnahmeticket informieren
create or replace function plane_buchung_offen() returns int
language plpgsql security definer set search_path = public as $$
declare v_anz int := 0; ph record; r record;
begin
  for ph in select * from buchungsphase where aktiv and von <= now() and von > now() - interval '1 day' loop
    for r in
      select distinct t.person_id from ticket t join ticket_kategorie_def k on k.id = t.kategorie_id
       where t.status = 'gueltig' and k.art = 'teilnahme' and t.person_id is not null
    loop
      perform plane_mail(r.person_id, 'buchung_offen',
        jsonb_build_object('phase', ph.name, 'bis', ph.bis, 'max', ph.max_buchungen_pro_person),
        'buchung_offen:' || ph.id || ':' || r.person_id);
      v_anz := v_anz + 1;
    end loop;
  end loop;
  return v_anz;
end $$;

-- Für «mail-versand»: nächste Mails holen und sperren (mehrere Läufe gleichzeitig holen nie dieselbe)
create or replace function hole_mails(p_anzahl int default 20) returns setof mail_ausgang
language sql security definer set search_path = public as $$
  update mail_ausgang m set status = 'in_arbeit', versuche = m.versuche + 1, naechster_versuch = now()
   where m.id in (select id from mail_ausgang
                   where status = 'wartend' and naechster_versuch <= now()
                   order by naechster_versuch limit p_anzahl
                   for update skip locked)
  returning m.*
$$;

create or replace function mail_ergebnis(p_id uuid, p_ok boolean, p_fehler text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_versuche int;
begin
  if p_ok then
    update mail_ausgang set status = 'gesendet', gesendet_am = now(), fehler = null where id = p_id;
  else
    select versuche into v_versuche from mail_ausgang where id = p_id;
    update mail_ausgang
       set status = case when v_versuche >= 5 then 'fehler'::mail_status else 'wartend'::mail_status end,
           naechster_versuch = now() + (interval '2 minutes' * power(3, v_versuche - 1)),   -- 2, 6, 18, 54 Min.
           fehler = left(p_fehler, 1000)
     where id = p_id;
  end if;
end $$;

-- Hängengebliebene Mails (Function abgebrochen) nach 10 Minuten wieder freigeben
create or replace function mails_entsperren() returns int
language sql security definer set search_path = public as $$
  with u as (
    update mail_ausgang set status = 'wartend'
     where status = 'in_arbeit' and naechster_versuch < now() - interval '10 minutes'
    returning 1)
  select count(*)::int from u
$$;

-- Sprache und Anzeigename für den Login-Hook
create or replace function person_fuer_email(p_email text)
returns table (vorname text, sprache sprache, ist_talent boolean)
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(p.anzeigename, ''), p.vorname), p.sprache,
         exists (select 1 from rolle_zuordnung r where r.person_id = p.id and r.rolle in ('talent', 'professional_talent'))
    from person p where lower(p.email) = lower(p_email)
$$;

revoke execute on function plane_mail(uuid, text, jsonb, text), plane_precheckin_erinnerungen(), plane_buchung_offen(),
                           hole_mails(int), mail_ergebnis(uuid, boolean, text), mails_entsperren(),
                           person_fuer_email(text)
  from public, anon, authenticated;
grant execute on function hole_mails(int), mail_ergebnis(uuid, boolean, text), mails_entsperren(),
                          person_fuer_email(text)
  to service_role;

-- Cron: Planung direkt in der Datenbank
select cron.schedule('mail-erinnerungen', '7 8 * * *', $$select public.plane_precheckin_erinnerungen()$$);
select cron.schedule('mail-buchung-offen', '5 * * * *', $$select public.plane_buchung_offen()$$);
select cron.schedule('mail-entsperren', '*/10 * * * *', $$select public.mails_entsperren()$$);
-- Versand (Edge Function «mail-versand», jede Minute): siehe README
