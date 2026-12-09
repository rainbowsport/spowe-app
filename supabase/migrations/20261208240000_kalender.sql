-- =====================================================================
-- SPOWE 2027 – Persönliches Kalender-Abo (iCal/webcal)
-- Jede Person hat einen geheimen Token; der Link …/kalender?t=<token> liefert ihre Termine.
-- Wer den Link hat, sieht diese Termine: darum nur eigene Termine, keine Zimmer, keine Namen anderer.
-- =====================================================================

alter table person add column kalender_token uuid not null default gen_random_uuid();
create unique index person_kalender_token_uq on person (kalender_token);

-- Link neu erzeugen (z. B. wenn er weitergegeben wurde); der alte funktioniert danach nicht mehr
create or replace function erneuere_kalender_token() returns uuid
language sql security definer set search_path = public as $$
  update person set kalender_token = gen_random_uuid() where id = current_person_id() returning kalender_token
$$;

-- Eigener Token für die App (zum Anzeigen des Abo-Links)
create or replace function mein_kalender_token() returns uuid
language sql stable security definer set search_path = public as $$
  select kalender_token from person where id = current_person_id()
$$;

-- Alle Einträge einer Person. art: weekend | lektion | crew | talent
-- abgesagt = true → im Kalender als abgesagt markieren statt kommentarlos verschwinden lassen
create or replace function kalender_eintraege(p_token uuid)
returns table (uid text, art text, titel text, beschreibung text, ort text,
               start timestamptz, ende timestamptz, abgesagt boolean, geaendert timestamptz, sprache sprache)
language sql stable security definer set search_path = public as $$
  with p as (select * from person where kalender_token = p_token),
  hat_ticket as (
    select k.* from p join ticket t on t.person_id = p.id and t.status = 'gueltig'
      join ticket_kategorie_def k on k.id = t.kategorie_id and k.art = 'teilnahme'
     limit 1)
  -- Rahmen des Weekends gemäss Ticket (Tagesgäste: ihr Tag)
  select 'weekend-' || p.id, 'weekend', 'SPOWE Filzbach 2027',
         case when p.sprache = 'en' then 'Sports weekend of Rainbow Sport Zürich. Check-in at the Welcome Desk.'
              else 'Sportweekend von Rainbow Sport Zürich. Check-in am Welcome Desk.' end,
         'Sportzentrum Kerenzerberg, Filzbach',
         h.gueltig_von, h.gueltig_bis, false, p.geaendert_am, p.sprache
    from p, hat_ticket h
  union all
  -- Gebuchte Lektionen (auch abgesagte, damit sie im Kalender als abgesagt erscheinen)
  select 'lektion-' || b.id, 'lektion',
         coalesce(case when p.sprache = 'en' then a.titel_en end, a.titel_de),
         coalesce(case when p.sprache = 'en' then a.beschreibung_en end, a.beschreibung_de),
         coalesce(r.name || ', ', '') || 'Sportzentrum Kerenzerberg, Filzbach',
         t.start, t.ende, t.status = 'abgesagt', greatest(b.geaendert_am, t.geaendert_am), p.sprache
    from p join buchung b on b.person_id = p.id and b.status in ('gebucht', 'anwesend')
    join termin t on t.id = b.termin_id
    join angebot a on a.id = t.angebot_id
    left join ressource r on r.id = t.ressource_id
  union all
  -- Crew-Schichten
  select 'crew-' || e.id, 'crew',
         case when p.sprache = 'en' then 'Crew shift: ' || case s.aufgabe when 'check_in' then 'check-in'
                when 'welcome' then 'welcome desk' when 'bar' then 'bar' when 'games' then 'games'
                when 'material' then 'equipment' when 'aufbau' then 'set-up' when 'abbau' then 'take-down'
                when 'eingang' then 'entrance' else 'floater' end
              else 'Crew-Schicht: ' || case s.aufgabe when 'check_in' then 'Check-in'
                when 'welcome' then 'Welcome Desk' when 'bar' then 'Bar' when 'games' then 'Games'
                when 'material' then 'Material' when 'aufbau' then 'Aufbau' when 'abbau' then 'Abbau'
                when 'eingang' then 'Eingang' else 'Springer:in' end end,
         s.briefing_text,
         coalesce(r.name || ', ', '') || 'Sportzentrum Kerenzerberg, Filzbach',
         s.start, s.ende, false, coalesce(e.bestaetigt_am, s.start), p.sprache
    from p join schicht_einteilung e on e.person_id = p.id and e.status in ('gebucht', 'bestaetigt', 'erschienen')
    join schicht s on s.id = e.schicht_id
    left join ressource r on r.id = s.ort_ressource_id
  union all
  -- Eigene Einsätze als Talent (inkl. Aufbauzeit)
  select 'talent-' || t.id || '-' || p.id, 'talent',
         case when p.sprache = 'en' then 'Your session: ' else 'Deine Lektion: ' end || a.titel_de,
         (select case when p.sprache = 'en' then 'Booked: ' else 'Angemeldet: ' end || count(*) || ' / ' ||
                 coalesce(t.kapazitaet, a.max_tn)::text
            from buchung b where b.termin_id = t.id and b.status in ('gebucht', 'anwesend')),
         coalesce(r.name || ', ', '') || 'Sportzentrum Kerenzerberg, Filzbach',
         t.start - make_interval(mins => a.aufbau_min), t.ende, t.status = 'abgesagt', t.geaendert_am, p.sprache
    from p join termin_talent tt on tt.person_id = p.id
    join termin t on t.id = tt.termin_id and t.status in ('veroeffentlicht', 'buchbar', 'laufend', 'durchgefuehrt', 'abgesagt')
    join angebot a on a.id = t.angebot_id
    left join ressource r on r.id = t.ressource_id
$$;

revoke execute on function kalender_eintraege(uuid) from public, anon, authenticated;
grant execute on function kalender_eintraege(uuid) to service_role;
revoke execute on function erneuere_kalender_token(), mein_kalender_token() from public, anon;
grant execute on function erneuere_kalender_token(), mein_kalender_token() to authenticated;
