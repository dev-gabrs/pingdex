-- =============================================================================
-- Profiles: public profile (profiles) and private data (private_profiles).
--
-- Visibility note: for now a private profile and a public profile show the
-- same fields (username, display_name, bio). The data a private profile will
-- hide (games, reviews, achievements, followers) does not exist yet. When it
-- does, its own tables must check profiles.is_private in their RLS policies.
--
-- No avatar column yet: the temporary avatar (name initial) needs no storage.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  display_name text,
  bio text,
  is_private boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- 3 to 20 chars: a-z, 0-9, "." and "_"; cannot start with "."; no "..".
  constraint profiles_username_format check (
    username ~ '^[a-z0-9_][a-z0-9._]{2,19}$'
    and position('..' in username) = 0
  ),
  -- Up to 30 chars: Latin letters (accents included), digits, space, "." and
  -- "_"; no emoji or other symbols; at least one character that is not a space.
  constraint profiles_display_name_format check (
    display_name ~ '^[A-Za-z0-9À-ÖØ-öø-ÿĀ-ſ ._]{1,30}$'
    and display_name ~ '[^ ]'
  ),
  constraint profiles_bio_length check (char_length(bio) <= 160)
);

comment on table public.profiles is
  'Public profile. Readable by any signed-in user; private and public profiles show the same fields for now.';

create table public.private_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  birth_date date not null,
  username_changed_at timestamptz,
  display_name_changed_at timestamptz
);

comment on table public.private_profiles is
  'Private account data. Only the owner can read it; only database functions write it.';


-- -----------------------------------------------------------------------------
-- Access: RLS on, explicit grants only for the authenticated role.
-- The anon role (visitors who are not signed in) gets nothing.
-- -----------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.private_profiles enable row level security;

revoke all on table public.profiles from public, anon, authenticated;
revoke all on table public.private_profiles from public, anon, authenticated;

-- profiles: read any row; update only these columns (never id or dates).
grant select on table public.profiles to authenticated;
grant update (username, display_name, bio, is_private)
  on table public.profiles to authenticated;

-- private_profiles: read only (own row, see policy).
grant select on table public.private_profiles to authenticated;

create policy "Signed-in users can read profiles"
  on public.profiles
  for select
  to authenticated
  using (true);

create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create policy "Users can read their own private profile"
  on public.private_profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

-- No insert or delete policies: rows are created by handle_new_user() and
-- removed by the cascade when the auth user is deleted.


-- -----------------------------------------------------------------------------
-- Signup: create both rows from the signup metadata.
--
-- SECURITY DEFINER: runs with the owner's rights, so it can write rows the
-- app itself is not allowed to write. search_path = '': every name is written
-- in full (public.profiles), so nobody can swap in a look-alike table or
-- function from another schema.
-- -----------------------------------------------------------------------------

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_username text := lower(new.raw_user_meta_data ->> 'username');
  birth_date_text text := new.raw_user_meta_data ->> 'birth_date';
  new_birth_date date;
  today date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  -- Birth date: required, valid, not in the future, age 14 or more.
  if birth_date_text is null or birth_date_text = '' then
    raise exception 'A data de nascimento é obrigatória.';
  end if;

  if birth_date_text !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'Data de nascimento inválida. Use o formato AAAA-MM-DD.';
  end if;

  begin
    new_birth_date := birth_date_text::date;
  exception when others then
    raise exception 'Data de nascimento inválida.';
  end;

  if new_birth_date > today then
    raise exception 'A data de nascimento não pode estar no futuro.';
  end if;

  if new_birth_date < date '1900-01-01' then
    raise exception 'Data de nascimento inválida.';
  end if;

  if new_birth_date > (today - interval '14 years')::date then
    raise exception 'É preciso ter pelo menos 14 anos para criar uma conta.';
  end if;

  -- Username: required, valid format, not taken.
  if new_username is null or new_username = '' then
    raise exception 'O nome de usuário é obrigatório.';
  end if;

  if new_username !~ '^[a-z0-9_][a-z0-9._]{2,19}$'
     or position('..' in new_username) > 0 then
    raise exception 'Nome de usuário inválido. Use de 3 a 20 caracteres: letras, números, "." e "_". Não pode começar com "." nem ter ".." seguidos.';
  end if;

  if exists (select 1 from public.profiles p where p.username = new_username) then
    raise exception 'Esse nome de usuário já está em uso.';
  end if;

  insert into public.profiles (id, username)
  values (new.id, new_username);

  insert into public.private_profiles (id, birth_date)
  values (new.id, new_birth_date);

  -- The birth date now lives only in private_profiles: remove the copy from
  -- the signup metadata (that metadata also travels inside the login token).
  update auth.users
  set raw_user_meta_data = raw_user_meta_data - 'birth_date'
  where id = new.id;

  return new;
exception
  when unique_violation then
    raise exception 'Esse nome de usuário já está em uso.';
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();


-- -----------------------------------------------------------------------------
-- Profile updates: lowercase username, change limits, updated_at.
--
-- username: once every 15 days. display_name: once every 7 days.
-- Before the first change, the wait counts from the account creation.
-- SECURITY DEFINER (same reasons as above): it records the change dates in
-- private_profiles, which the app cannot write.
-- -----------------------------------------------------------------------------

create function public.handle_profile_update()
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

  select
    coalesce(pp.username_changed_at, old.created_at),
    coalesce(pp.display_name_changed_at, old.created_at)
  into last_username_change, last_display_name_change
  from public.private_profiles pp
  where pp.id = old.id;

  if new.username is distinct from old.username then
    if now() < last_username_change + interval '15 days' then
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
    if now() < last_display_name_change + interval '7 days' then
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

revoke execute on function public.handle_profile_update() from public, anon, authenticated;

create trigger on_profile_update
  before update on public.profiles
  for each row
  execute function public.handle_profile_update();
