-- Dog-ear: invite-only beta (5 invite codes each; sign-ups need a code while it's on).
-- Close Dog-ear first, then paste all of this into Supabase > SQL Editor > New query and press Run, once.
-- It runs as one transaction: if anything fails, nothing is changed and you can simply run it again.
-- The first account ever created becomes the admin who can switch the beta off in Settings.

begin;

-- Phase 12: invite-only beta.
--
-- Everyone gets 5 invite codes to share. While the beta is on, the database
-- refuses any new account (email, emailed link or Google) that doesn't come
-- with an unused code. Existing accounts are never affected. Lois (the first
-- account created) can switch the beta off from Settings.

create table public.invite_codes (
  code       text primary key check (code ~ '^[A-Z2-9]{8}$'),
  owner      uuid not null references auth.users (id) on delete cascade,
  used_by    uuid references auth.users (id) on delete set null,
  used_at    timestamptz,
  created_at timestamptz not null default now()
);

create index invite_codes_owner_idx on public.invite_codes (owner);

-- Read only through my_invite_codes(); nobody can list other people's codes.
alter table public.invite_codes enable row level security;
revoke all on public.invite_codes from anon, authenticated;

insert into private.settings (key, value) values ('invite_only', 'on') on conflict (key) do nothing;
-- The admin is the first account ever created (Lois).
insert into private.settings (key, value)
select 'admin_user', id::text from auth.users order by created_at limit 1
on conflict (key) do nothing;

-- Eight characters with no look-alikes (no 0/O, 1/I/L).
create function public.new_invite_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
  code text := '';
begin
  for i in 0..7 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % 31) + 1, 1);
  end loop;
  return code;
end; $$;

create function public.give_invite_codes(p_user uuid, p_count integer)
returns void language plpgsql security definer set search_path = '' as $$
declare n integer := 0;
begin
  while n < p_count loop
    insert into public.invite_codes (code, owner) values (public.new_invite_code(), p_user) on conflict do nothing;
    if found then n := n + 1; end if;
  end loop;
end; $$;

-- New profiles get their 5 codes; existing people get theirs now.
create function public.profile_invite_codes()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.give_invite_codes(new.id, 5);
  return new;
end; $$;

create trigger profiles_invite_codes after insert on public.profiles
  for each row execute function public.profile_invite_codes();

do $$
begin
  perform public.give_invite_codes(p.id, 5) from public.profiles p
   where not exists (select 1 from public.invite_codes c where c.owner = p.id);
end $$;

-- Runs before the profile is made (triggers fire in name order). Raising here
-- cancels the sign-up.
create function public.beta_check_invite()
returns trigger language plpgsql security definer set search_path = '' as $$
declare wanted text := upper(trim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')));
begin
  if coalesce((select value from private.settings where key = 'invite_only'), 'off') <> 'on' then
    return new;
  end if;
  update public.invite_codes set used_by = new.id, used_at = now()
   where code = wanted and used_by is null;
  if not found then
    raise exception 'Dog-ear is invite-only right now: a valid invite code is needed to sign up';
  end if;
  return new;
end; $$;

create trigger beta_check_invite after insert on auth.users
  for each row execute function public.beta_check_invite();

-- Is the beta on? (The sign-up form asks before showing the code field.)
create function public.beta_status()
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select value from private.settings where key = 'invite_only'), 'off') = 'on';
$$;

-- Checked before signing up, for a friendly message.
create function public.check_invite_code(p_code text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.invite_codes where code = upper(trim(p_code)) and used_by is null);
$$;

create function public.my_invite_codes()
returns table (code text, used boolean, used_by_name text, used_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.code, c.used_by is not null, coalesce(nullif(p.name, ''), p.username), c.used_at
    from public.invite_codes c
    left join public.profiles p on p.id = c.used_by
   where c.owner = auth.uid()
   order by c.used_by is not null, c.created_at;
$$;

create function public.am_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid()::text = (select value from private.settings where key = 'admin_user');
$$;

create function public.set_invite_only(p_on boolean)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.am_admin() then raise exception 'Not allowed'; end if;
  insert into private.settings (key, value) values ('invite_only', case when p_on then 'on' else 'off' end)
    on conflict (key) do update set value = excluded.value;
  return p_on;
end; $$;

revoke execute on function
  public.new_invite_code(), public.give_invite_codes(uuid, integer), public.beta_status(), public.check_invite_code(text),
  public.my_invite_codes(), public.am_admin(), public.set_invite_only(boolean)
  from public, anon, authenticated;
grant execute on function public.beta_status(), public.check_invite_code(text) to anon, authenticated;
grant execute on function public.my_invite_codes(), public.am_admin(), public.set_invite_only(boolean) to authenticated;

commit;
