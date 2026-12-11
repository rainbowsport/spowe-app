-- Datenbank-Version für die Fusszeile der App: zuletzt eingespielte Migration (Zeitstempel aus dem Dateinamen)
create or replace function public.db_version()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select max(version)::text from supabase_migrations.schema_migrations;
$$;

revoke execute on function public.db_version() from public, anon;
grant execute on function public.db_version() to authenticated;
