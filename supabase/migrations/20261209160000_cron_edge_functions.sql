-- =====================================================================
-- SPOWE 2027 – Zeitgesteuerte Aufrufe der Edge Functions
--
-- Bisher mussten die Cron-Jobs für Sync, Mail, SMS und Foto-Löschung von Hand im SQL-Editor
-- angelegt werden. Jetzt legt sie die Migration an. Damit sie laufen, braucht es pro Projekt
-- einmalig zwei Einträge im Vault (SQL-Editor):
--
--   select vault.create_secret('https://<projekt-ref>.supabase.co', 'projekt_url');
--   select vault.create_secret('<SYNC_SECRET>', 'sync_secret');
--
-- Fehlen sie (z. B. lokal oder in der CI), tun die Jobs nichts.
-- =====================================================================

create extension if not exists pg_net;

create or replace function rufe_edge_function(p_name text) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url    from vault.decrypted_secrets where name = 'projekt_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'sync_secret';
  if v_url is null or v_secret is null then return null; end if;
  return net.http_post(
    url     := rtrim(v_url, '/') || '/functions/v1/' || p_name,
    headers := jsonb_build_object('x-sync-secret', v_secret, 'Content-Type', 'application/json'),
    body    := '{}'::jsonb,
    timeout_milliseconds := 55000);
end $$;

revoke execute on function rufe_edge_function(text) from public, anon, authenticated;

-- Gleicher Name ersetzt einen bestehenden (von Hand angelegten) Job
select cron.schedule('eventfrog-sync',    '*/15 * * * *', $$select public.rufe_edge_function('eventfrog-sync')$$);
select cron.schedule('mail-versand',      '* * * * *',    $$select public.rufe_edge_function('mail-versand')$$);
select cron.schedule('sms-versand',       '* * * * *',    $$select public.rufe_edge_function('sms-versand')$$);
select cron.schedule('social-aufraeumen', '45 3 * * *',   $$select public.rufe_edge_function('social-aufraeumen')$$);
