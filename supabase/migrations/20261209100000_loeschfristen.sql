-- =====================================================================
-- SPOWE 2027 – Löschfristen für Gesundheitsdaten
--
-- Allergien, Unverträglichkeiten und Unterstützungsbedarf braucht es nur bis zum Weekend.
-- 14 Tage nach dem Ende (letztes Teilnahmeticket) löscht ein täglicher Job die Zeilen in
-- profil_sensibel. Damit der Eventfrog-Sync sie nicht aus dem Formular neu anlegt,
-- stoppt derselbe Job den Sync-Cron. Auch die Kopien im audit_log werden gelöscht.
-- =====================================================================

insert into app_einstellung (schluessel, wert, bemerkung) values
  ('loeschfrist_gesundheit_tage', '14', 'Tage nach dem Weekend, nach denen Allergien und Unterstützungsbedarf gelöscht werden')
on conflict (schluessel) do nothing;

create or replace function gesundheitsdaten_loeschen() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_ende timestamptz := (select max(gueltig_bis) from ticket_kategorie_def where art = 'teilnahme' and aktiv);
  v_tage int := coalesce((select wert::int from app_einstellung where schluessel = 'loeschfrist_gesundheit_tage'), 14);
  v_anz int;
begin
  if v_ende is null or now() < v_ende + make_interval(days => v_tage) then return 0; end if;

  -- Sync anhalten, sonst kämen die Angaben aus dem Eventfrog-Formular zurück
  perform cron.unschedule(jobid) from cron.job where jobname = 'eventfrog-sync';

  with d as (delete from profil_sensibel returning 1) select count(*) into v_anz from d;
  -- Der Audit-Trigger hat alte Werte mitprotokolliert: die müssen ebenfalls weg
  delete from audit_log where tabelle = 'profil_sensibel';
  if v_anz > 0 then
    insert into audit_log (tabelle, aktion, datensatz_id, neu)
    values ('profil_sensibel', 'loeschfrist', null, jsonb_build_object('geloescht', v_anz));
  end if;
  return v_anz;
end $$;

revoke execute on function gesundheitsdaten_loeschen() from public, anon, authenticated;

select cron.schedule('gesundheit-loeschen', '30 3 * * *', $$select public.gesundheitsdaten_loeschen()$$);
