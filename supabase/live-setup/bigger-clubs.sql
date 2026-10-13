-- Dog-ear: bigger book clubs (up to 50) and club invite links.
-- Close Dog-ear first, then paste all of this into Supabase > SQL Editor > New query and press Run, once.
-- It runs as one transaction: if anything fails, nothing is changed and you can simply run it again.

begin;

-- Bigger book clubs: up to 50 people, and a shareable invite link so members
-- don't have to add everyone as a friend first.

alter table public.clubs add column invite_code text unique check (invite_code is null or invite_code ~ '^[a-f0-9]{16}$');
-- The code is only handed out by club_invite_link(), never read directly.
revoke select on public.clubs from authenticated;
grant select (id, name, created_by, book_id, created_at) on public.clubs to authenticated;

-- Up to 50 people per club, invites included.
create or replace function public.invite_to_club(p_club uuid, p_friends uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); f uuid; n integer := 0; c public.clubs;
begin
  if not exists (select 1 from public.club_members where club_id = p_club and user_id = me and joined) then
    raise exception 'Not a member';
  end if;
  select * into c from public.clubs where id = p_club;
  foreach f in array coalesce(p_friends, '{}') loop
    exit when (select count(*) from public.club_members where club_id = p_club) >= 50;
    if f <> me and public.are_friends(me, f) and not public.is_blocked(me, f) then
      insert into public.club_members (club_id, user_id) values (p_club, f) on conflict do nothing;
      if found then
        insert into public.activity (user_id, actor_id, kind, book_id, club_id, detail) values (f, me, 'club_invite', c.book_id, p_club, left(c.name, 80));
        n := n + 1;
      end if;
    end if;
  end loop;
  return n;
end; $$;


-- A member's link to share. Made the first time someone asks for it.
create function public.club_invite_link(p_club uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare code text;
begin
  if not exists (select 1 from public.club_members where club_id = p_club and user_id = auth.uid() and joined) then
    raise exception 'Not a member';
  end if;
  select invite_code into code from public.clubs where id = p_club;
  if code is null then
    code := left(replace(gen_random_uuid()::text, '-', ''), 16);
    update public.clubs set invite_code = code where id = p_club;
  end if;
  return code;
end; $$;

-- What someone opening an invite link sees before joining.
create function public.club_preview(p_code text)
returns table (id uuid, name text, book_id uuid, members integer, is_full boolean, already boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.name, c.book_id,
         (select count(*)::int from public.club_members m where m.club_id = c.id and m.joined),
         (select count(*) from public.club_members m where m.club_id = c.id) >= 50,
         exists (select 1 from public.club_members m where m.club_id = c.id and m.user_id = auth.uid() and m.joined)
    from public.clubs c
   where c.invite_code = p_code
     and not public.is_blocked(c.created_by, auth.uid());
$$;

create function public.join_club_by_code(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.clubs; me uuid := auth.uid();
begin
  select * into c from public.clubs where invite_code = p_code;
  if c.id is null or me is null or public.is_blocked(c.created_by, me) then raise exception 'Not found'; end if;
  if not exists (select 1 from public.club_members where club_id = c.id and user_id = me)
     and (select count(*) from public.club_members where club_id = c.id) >= 50 then
    raise exception 'Club is full';
  end if;
  insert into public.club_members (club_id, user_id, joined) values (c.id, me, true)
    on conflict (club_id, user_id) do update set joined = true;
  return c.id;
end; $$;

revoke execute on function public.club_invite_link(uuid), public.club_preview(text), public.join_club_by_code(text) from public, anon;
grant execute on function public.club_invite_link(uuid), public.club_preview(text), public.join_club_by_code(text) to authenticated;

commit;
