-- =============================================================================
-- Sign-up validation, "Before User Created" Auth Hook and username check.
--
-- 1. public.signup_validation_error(metadata): the ONLY place with the sign-up
--    rules. Returns the Portuguese error message, or null when everything is
--    valid. Used by:
--      a) public.before_user_created_hook(event): Auth Hook. Supabase Auth
--         calls it before creating the user and sends its message to the app.
--         The hook is enabled in the dashboard (Authentication > Hooks), not
--         here: every project (development and production) must enable it.
--      b) public.handle_new_user(): the trigger on auth.users. It stays the
--         last barrier (raises an error, which Supabase Auth hides behind a
--         generic message) and creates the profile rows.
--    The unique constraint on profiles.username is the final guard when two
--    people pick the same username at the same moment.
-- 2. Optional display_name at sign-up (same rules as the profiles table).
-- 3. First change is free: the 15-day (username) and 7-day (display_name)
--    waits only count from the first change.
-- 4. public.is_username_available(text): lets the sign-up screen say whether
--    a username is free while the person types. Returns only true/false.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- 1. Shared sign-up validation.
--
-- SECURITY DEFINER: it must read public.profiles (is the username taken?),
-- and the hook runs as supabase_auth_admin, which has no access to that
-- table. Instead of giving supabase_auth_admin access to the whole table, it
-- only gets EXECUTE on this function, which answers with a message and
-- nothing else. search_path = '' for the same reasons as in the first
-- migration (every name is written in full).
-- -----------------------------------------------------------------------------

create function public.signup_validation_error(metadata jsonb)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  new_username text := lower(metadata ->> 'username');
  birth_date_text text := metadata ->> 'birth_date';
  new_display_name text := normalize(metadata ->> 'display_name', NFC);
  new_birth_date date;
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  -- Birth date: required, valid, not in the future, age 14 or more
  -- (counted in the Sao Paulo time zone).
  if birth_date_text is null or birth_date_text = '' then
    return 'A data de nascimento é obrigatória.';
  end if;

  if birth_date_text !~ '^\d{4}-\d{2}-\d{2}$' then
    return 'Data de nascimento inválida. Use o formato AAAA-MM-DD.';
  end if;

  begin
    new_birth_date := birth_date_text::date;
  exception when others then
    return 'Data de nascimento inválida.';
  end;

  if new_birth_date > today then
    return 'A data de nascimento não pode estar no futuro.';
  end if;

  if new_birth_date < date '1900-01-01' then
    return 'Data de nascimento inválida.';
  end if;

  if new_birth_date > (today - interval '14 years')::date then
    return 'É preciso ter pelo menos 14 anos para criar uma conta.';
  end if;

  -- Username: required, valid format, not taken.
  if new_username is null or new_username = '' then
    return 'O nome de usuário é obrigatório.';
  end if;

  if new_username !~ '^[a-z0-9_][a-z0-9._]{2,19}$'
     or position('..' in new_username) > 0 then
    return 'Nome de usuário inválido. Use de 3 a 20 caracteres: letras, números, "." e "_". Não pode começar com "." nem ter ".." seguidos.';
  end if;

  if exists (select 1 from public.profiles p where p.username = new_username) then
    return 'Esse nome de usuário já está em uso.';
  end if;

  -- Display name: optional (missing or empty means "no display name");
  -- same rules as the profiles_display_name_format check.
  if new_display_name is not null and new_display_name <> '' then
    if new_display_name !~ '^[A-Za-z0-9À-ÖØ-öø-ÿĀ-ſ ._]{1,30}$'
       or new_display_name !~ '[^ ]' then
      return 'Nome de perfil inválido. Use até 30 caracteres: letras, números, espaço, "." e "_". Sem emoji e não pode ser só espaços.';
    end if;
  end if;

  return null;
end;
$$;

revoke execute on function public.signup_validation_error(jsonb) from public, anon, authenticated;
grant execute on function public.signup_validation_error(jsonb) to supabase_auth_admin;


-- -----------------------------------------------------------------------------
-- 1a. "Before User Created" Auth Hook.
--
-- Supabase Auth calls it with the sign-up event before creating the user.
-- Returns {} to allow, or {"error": {...}} to refuse; the message reaches
-- the app (supabase.auth.signUp returns it in error.message).
--
-- No SECURITY DEFINER (the Supabase docs advise against it for hooks): it
-- runs as supabase_auth_admin, the only role allowed to execute it.
-- -----------------------------------------------------------------------------

create function public.before_user_created_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  error_message text := public.signup_validation_error(
    coalesce(event -> 'user' -> 'user_metadata', '{}'::jsonb)
  );
begin
  if error_message is not null then
    return jsonb_build_object(
      'error', jsonb_build_object('http_code', 400, 'message', error_message)
    );
  end if;

  return '{}'::jsonb;
end;
$$;

revoke execute on function public.before_user_created_hook(jsonb) from public, anon, authenticated;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.before_user_created_hook(jsonb) to supabase_auth_admin;


-- -----------------------------------------------------------------------------
-- 1b + 2. Sign-up trigger: same validation, then create the rows.
-- Now also saves the optional display_name and removes it (together with
-- birth_date) from the sign-up metadata, which travels inside the login token.
-- -----------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  error_message text := public.signup_validation_error(new.raw_user_meta_data);
  new_display_name text := nullif(
    normalize(new.raw_user_meta_data ->> 'display_name', NFC), ''
  );
begin
  -- Last barrier: if the hook is off (or was skipped), refuse here.
  if error_message is not null then
    raise exception '%', error_message;
  end if;

  insert into public.profiles (id, username, display_name)
  values (
    new.id,
    lower(new.raw_user_meta_data ->> 'username'),
    new_display_name
  );

  insert into public.private_profiles (id, birth_date)
  values (new.id, (new.raw_user_meta_data ->> 'birth_date')::date);

  -- birth_date and display_name now live only in the profile tables.
  update auth.users
  set raw_user_meta_data = raw_user_meta_data - 'birth_date' - 'display_name'
  where id = new.id;

  return new;
exception
  when unique_violation then
    raise exception 'Esse nome de usuário já está em uso.';
end;
$$;


-- -----------------------------------------------------------------------------
-- 3. Profile updates: the first change of each field is free.
--
-- username: once every 15 days. display_name: once every 7 days.
-- While username_changed_at / display_name_changed_at is null (never
-- changed), the change is allowed right away; the wait counts from it.
-- -----------------------------------------------------------------------------

create or replace function public.handle_profile_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  last_username_change timestamptz;
  last_display_name_change timestamptz;
begin
  new.username := lower(new.username);
  -- Some keyboards send "é" as "e" + accent mark; NFC joins them into one
  -- character so the display_name check accepts it.
  new.display_name := normalize(new.display_name, NFC);

  select pp.username_changed_at, pp.display_name_changed_at
  into last_username_change, last_display_name_change
  from public.private_profiles pp
  where pp.id = old.id;

  if new.username is distinct from old.username then
    if last_username_change is not null
       and now() < last_username_change + interval '15 days' then
      raise exception 'Você só pode trocar o nome de usuário a cada 15 dias. Próxima troca liberada em %.',
        to_char(
          (last_username_change + interval '15 days') at time zone 'America/Sao_Paulo',
          'DD/MM/YYYY "às" HH24:MI'
        );
    end if;

    if exists (
      select 1 from public.profiles p
      where p.username = new.username and p.id <> old.id
    ) then
      raise exception 'Esse nome de usuário já está em uso.';
    end if;

    update public.private_profiles
    set username_changed_at = now()
    where id = old.id;
  end if;

  if new.display_name is distinct from old.display_name then
    if last_display_name_change is not null
       and now() < last_display_name_change + interval '7 days' then
      raise exception 'Você só pode trocar o nome de perfil a cada 7 dias. Próxima troca liberada em %.',
        to_char(
          (last_display_name_change + interval '7 days') at time zone 'America/Sao_Paulo',
          'DD/MM/YYYY "às" HH24:MI'
        );
    end if;

    update public.private_profiles
    set display_name_changed_at = now()
    where id = old.id;
  end if;

  new.updated_at := now();
  return new;
end;
$$;


-- -----------------------------------------------------------------------------
-- 4. Username availability for the sign-up screen.
--
-- Open to visitors (anon), because the person is not signed in yet while
-- creating the account. It only answers true/false: no ids or other data.
-- Trade-off: anyone can test whether a username exists, but usernames are
-- public on profiles anyway. Invalid formats answer false.
-- -----------------------------------------------------------------------------

create function public.is_username_available(username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- "is_username_available.username" is the parameter (a bare "username"
  -- inside the subquery would mean the profiles column).
  select coalesce(
    lower(is_username_available.username) ~ '^[a-z0-9_][a-z0-9._]{2,19}$'
    and position('..' in lower(is_username_available.username)) = 0
    and not exists (
      select 1 from public.profiles p
      where p.username = lower(is_username_available.username)
    ),
    false
  );
$$;

revoke execute on function public.is_username_available(text) from public;
grant execute on function public.is_username_available(text) to anon, authenticated;
