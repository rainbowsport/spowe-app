-- Event-Stammdaten (Titel, Beginn, Ende, Ort) zentral in app_einstellung statt fest im Code.
-- Der Eventfrog-Sync übernimmt sie aus dem verbundenen Event; das OK kann sie auch von Hand setzen.
-- Startwerte = bisher fest eingebaute Werte 2027, damit nichts anders aussieht, bis Eventfrog liefert.

insert into app_einstellung (schluessel, wert, bemerkung) values
  ('event_titel',         'SPOWE Filzbach 2027',                   'Titel des Events (aus Eventfrog)'),
  ('event_beginn',        '2027-09-24 16:00+02',                   'Beginn mit Zeitzone (aus Eventfrog)'),
  ('event_ende',          '2027-09-26 16:00+02',                   'Ende mit Zeitzone (aus Eventfrog)'),
  ('event_ort',           'Sportzentrum Kerenzerberg, Filzbach',   'Ort (aus Eventfrog)'),
  ('event_aus_eventfrog', 'ja',                                    '«ja»: Sync überschreibt Titel, Beginn, Ende und Ort; «nein»: nur von Hand'),
  ('event_aktualisiert',  '',                                      'Letzte Übernahme aus Eventfrog')
on conflict (schluessel) do nothing;

-- Öffentlich lesbar (auch vor dem Login): nur diese vier Angaben, keine anderen Einstellungen
create or replace function public.event_daten()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'titel',  max(wert) filter (where schluessel = 'event_titel'),
    'beginn', max(wert) filter (where schluessel = 'event_beginn'),
    'ende',   max(wert) filter (where schluessel = 'event_ende'),
    'ort',    max(wert) filter (where schluessel = 'event_ort'),
    'aus_eventfrog', coalesce(max(wert) filter (where schluessel = 'event_aus_eventfrog'), 'ja') = 'ja',
    'aktualisiert',  nullif(max(wert) filter (where schluessel = 'event_aktualisiert'), ''))
  from public.app_einstellung
  where schluessel like 'event\_%';
$$;
revoke execute on function public.event_daten() from public;
grant execute on function public.event_daten() to anon, authenticated;

-- Vom Eventfrog-Sync (service_role) aufgerufen; leere Werte überschreiben nichts
create or replace function public.event_stammdaten_setzen(p jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_aktiv boolean;
  k text;
begin
  select coalesce(max(wert), 'ja') = 'ja' into v_aktiv
    from public.app_einstellung where schluessel = 'event_aus_eventfrog';
  if not v_aktiv then return 'manuell'; end if;

  -- Zeiten müssen sich lesen lassen, sonst lieber nichts übernehmen
  if nullif(p->>'beginn', '') is not null then perform (p->>'beginn')::timestamptz; end if;
  if nullif(p->>'ende', '') is not null then perform (p->>'ende')::timestamptz; end if;

  foreach k in array array['titel', 'beginn', 'ende', 'ort'] loop
    if nullif(btrim(p->>k), '') is not null then
      insert into public.app_einstellung (schluessel, wert) values ('event_' || k, btrim(p->>k))
      on conflict (schluessel) do update set wert = excluded.wert;
    end if;
  end loop;
  insert into public.app_einstellung (schluessel, wert) values ('event_aktualisiert', now()::text)
  on conflict (schluessel) do update set wert = excluded.wert;
  return 'uebernommen';
end $$;
revoke execute on function public.event_stammdaten_setzen(jsonb) from public, anon, authenticated;
grant execute on function public.event_stammdaten_setzen(jsonb) to service_role;

-- OK: Nächte und Mahlzeiten aus Beginn/Ende vorschlagen. Legt nur Fehlendes an, löscht nichts.
-- Essenszeiten wie 2027: Frühstück 06:45–08:30, Mittag 12:15–13:15, Abend 18:15–19:15 (Zürich).
create or replace function public.event_tage_anlegen()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_von date;
  v_bis date;
  d date;
  tage text[] := array['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  n_naechte int := 0;
  n_essen int := 0;
  n int;
  z text;
begin
  if not public.hat_rolle(array['ok']::public.rolle[]) then
    raise exception 'Nur für das OK';
  end if;
  select (max(wert) filter (where schluessel = 'event_beginn'))::timestamptz at time zone 'Europe/Zurich',
         (max(wert) filter (where schluessel = 'event_ende'))::timestamptz at time zone 'Europe/Zurich'
    into v_von, v_bis
    from public.app_einstellung;
  if v_von is null or v_bis is null or v_bis < v_von then
    raise exception 'Beginn und Ende des Events fehlen oder passen nicht';
  end if;
  if v_bis - v_von > 14 then
    raise exception 'Event länger als 14 Tage – bitte Beginn und Ende prüfen';
  end if;

  d := v_von;
  while d <= v_bis loop
    if d < v_bis then
      insert into public.nacht (datum, bezeichnung)
      values (d, tage[extract(dow from d)::int + 1] || ' auf ' || tage[extract(dow from d + 1)::int + 1])
      on conflict (datum) do nothing;
      get diagnostics n = row_count; n_naechte := n_naechte + n;
    end if;
    z := to_char(d, 'YYYY-MM-DD');
    -- erster Tag: Abendessen; mittlere Tage: alle; letzter Tag: Frühstück und Mittag
    if d > v_von then
      insert into public.mahlzeit (tag, art, start, ende)
      values (d, 'fruehstueck', (z || ' 06:45')::timestamp at time zone 'Europe/Zurich', (z || ' 08:30')::timestamp at time zone 'Europe/Zurich'),
             (d, 'mittag',      (z || ' 12:15')::timestamp at time zone 'Europe/Zurich', (z || ' 13:15')::timestamp at time zone 'Europe/Zurich')
      on conflict (tag, art) do nothing;
      get diagnostics n = row_count; n_essen := n_essen + n;
    end if;
    if d < v_bis then
      insert into public.mahlzeit (tag, art, start, ende)
      values (d, 'abend', (z || ' 18:15')::timestamp at time zone 'Europe/Zurich', (z || ' 19:15')::timestamp at time zone 'Europe/Zurich')
      on conflict (tag, art) do nothing;
      get diagnostics n = row_count; n_essen := n_essen + n;
    end if;
    d := d + 1;
  end loop;

  return jsonb_build_object(
    'naechte_neu', n_naechte,
    'mahlzeiten_neu', n_essen,
    -- Hinweis fürs OK: Einträge ausserhalb des Zeitraums (z. B. vom Vorjahr) bleiben stehen
    'naechte_ausserhalb', (select count(*) from public.nacht where datum < v_von or datum >= v_bis),
    'mahlzeiten_ausserhalb', (select count(*) from public.mahlzeit where tag < v_von or tag > v_bis));
end $$;
revoke execute on function public.event_tage_anlegen() from public, anon;
grant execute on function public.event_tage_anlegen() to authenticated;
