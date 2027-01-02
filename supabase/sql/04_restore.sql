-- =====================================================================
-- Fraka List v3 · Restaurar un backup desde el Panel de Mods
-- Ejecutar UNA vez en Supabase → SQL Editor (después de 01 y 03).
--
-- restore_backup REEMPLAZA las 7 tablas con el contenido del backup.
-- Una función es una sola transacción: si algo falla, no cambia nada.
-- Solo la puede ejecutar service_role (la Edge Function, que antes comprueba
-- en Discord que quien la pide tiene el rol ADMIN).
-- =====================================================================
create or replace function public.restore_backup(p_backup jsonb, p_actor_discord_id text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t text; t_data jsonb := p_backup -> 'tables'; skipped jsonb; counts jsonb := '{}'::jsonb; n bigint;
  names text[] := array['persons','profiles','aliases','claim_requests','record_submissions','audit_log','accounts'];
begin
  if p_backup ->> 'version' is distinct from '1' then
    raise exception 'invalid_backup: no es un backup de la Fraka List (version 1)';
  end if;
  foreach t in array names loop
    if jsonb_typeof(t_data -> t) is distinct from 'array' then
      raise exception 'invalid_backup: al backup le falta la tabla %', t;
    end if;
  end loop;
  -- Un backup vacío borraría todo: se rechaza.
  if jsonb_array_length(t_data -> 'persons') = 0 or jsonb_array_length(t_data -> 'accounts') = 0 then
    raise exception 'invalid_backup: el backup no tiene perfiles o cuentas';
  end if;

  lock table public.persons, public.profiles, public.aliases, public.claim_requests,
             public.record_submissions, public.audit_log, public.accounts in access exclusive mode;
  alter table public.persons   disable trigger user;
  alter table public.aliases   disable trigger user;
  alter table public.audit_log disable trigger user;

  truncate public.persons, public.profiles, public.aliases, public.claim_requests,
           public.record_submissions, public.audit_log, public.accounts;

  insert into public.persons select * from jsonb_populate_recordset(null::public.persons, t_data -> 'persons');
  insert into public.profiles select * from jsonb_populate_recordset(null::public.profiles, t_data -> 'profiles');
  insert into public.aliases select * from jsonb_populate_recordset(null::public.aliases, t_data -> 'aliases');
  insert into public.claim_requests
    select * from jsonb_populate_recordset(null::public.claim_requests, t_data -> 'claim_requests');
  insert into public.record_submissions
    select * from jsonb_populate_recordset(null::public.record_submissions, t_data -> 'record_submissions');
  insert into public.audit_log overriding system value
    select * from jsonb_populate_recordset(null::public.audit_log, t_data -> 'audit_log');
  -- Una cuenta solo puede existir si su usuario sigue en Supabase Auth.
  insert into public.accounts
    select * from jsonb_populate_recordset(null::public.accounts, t_data -> 'accounts') r
    where exists (select 1 from auth.users u where u.id = r.user_id);

  perform setval(pg_get_serial_sequence('public.audit_log', 'id'), coalesce(max(id), 1), max(id) is not null)
  from public.audit_log;

  alter table public.persons   enable trigger user;
  alter table public.aliases   enable trigger user;
  alter table public.audit_log enable trigger user;

  select coalesce(jsonb_agg(r.username), '[]'::jsonb) into skipped
  from jsonb_populate_recordset(null::public.accounts, t_data -> 'accounts') r
  where not exists (select 1 from public.accounts a where a.user_id = r.user_id);

  insert into public.audit_log (actor_discord_id, action, details)
  values (p_actor_discord_id, 'backup_restored',
          jsonb_build_object('backup_date', p_backup ->> 'exported_at'));

  foreach t in array names loop
    execute format('select count(*) from public.%I', t) into n;
    counts := counts || jsonb_build_object(t, n);
  end loop;
  return jsonb_build_object('counts', counts, 'skipped', skipped);
end $$;

revoke all on function public.restore_backup(jsonb, text) from public, anon, authenticated;
grant execute on function public.restore_backup(jsonb, text) to service_role;
