-- Dog-ear: database step for Phase 9 (buddy reads, book clubs, reminders, push).
-- Paste all of this into Supabase > SQL Editor > New query, then press Run, once.
-- It runs as one transaction: if anything fails, nothing is changed and you can simply run it again.

begin;

-- Take the bell's table first, so the app reading it at the same moment can't deadlock this step.
lock table public.activity in access exclusive mode;

-- Phase 9: reading together.
--
-- Buddy reads: a book, a start date and a number of weeks. The book is split
-- into weekly checkpoints, and members get a reminder the day before each one
-- if they're behind.
--
-- Book clubs: private groups of up to 10, reading one book at a time, with a
-- discussion per chapter. A post is locked for a member until they reach the
-- place the poster was at when they wrote it (the same spoiler rule as notes).
--
-- Push notifications: phones that turned them on get a notification for each
-- new bell item. The database hands them to the app's /api/push route, which
-- sends them with standard (free) web push.

------------------------------------------------------------------ activity

alter table public.activity drop constraint activity_kind_check;
alter table public.activity add constraint activity_kind_check check (kind in (
  'like', 'reply', 'friend_request', 'friend_accepted', 'invite', 'started', 'finished',
  'buddy_invite', 'club_invite', 'checkpoint'
));

------------------------------------------------------------------ buddy reads

create table public.buddy_reads (
  id         uuid primary key default gen_random_uuid(),
  book_id    uuid not null references public.books (id) on delete cascade,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  starts_on  date not null,
  weeks      integer not null check (weeks between 1 and 26),
  created_at timestamptz not null default now()
);

create table public.buddy_members (
  buddy_id   uuid not null references public.buddy_reads (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  joined     boolean not null default false,  -- false while it's still an invite
  created_at timestamptz not null default now(),
  primary key (buddy_id, user_id)
);

create index buddy_members_user_idx on public.buddy_members (user_id);

alter table public.activity
  add column buddy_id uuid references public.buddy_reads (id) on delete cascade,
  add column detail   text check (detail is null or char_length(detail) <= 80);

create function public.is_buddy(p_buddy uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.buddy_members where buddy_id = p_buddy and user_id = p_user);
$$;

alter table public.buddy_reads enable row level security;
alter table public.buddy_members enable row level security;

create policy "Members see their buddy reads"
  on public.buddy_reads for select to authenticated
  using (public.is_buddy(id, (select auth.uid())));

create policy "The starter can end a buddy read"
  on public.buddy_reads for delete to authenticated
  using ((select auth.uid()) = created_by);

create policy "Members see who's in"
  on public.buddy_members for select to authenticated
  using (public.is_buddy(buddy_id, (select auth.uid())));

create policy "People can leave or turn down a buddy read"
  on public.buddy_members for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Start a buddy read and invite friends (up to 9 others).
create function public.start_buddy_read(p_book uuid, p_starts date, p_weeks integer, p_friends uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); new_id uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if p_weeks not between 1 and 26 or cardinality(coalesce(p_friends, '{}')) > 9
     or p_starts < current_date - 30 or p_starts > current_date + 180 then
    raise exception 'Invalid buddy read';
  end if;
  insert into public.buddy_reads (book_id, created_by, starts_on, weeks) values (p_book, me, p_starts, p_weeks) returning id into new_id;
  insert into public.buddy_members (buddy_id, user_id, joined) values (new_id, me, true);
  perform public.invite_to_buddy_read(new_id, p_friends);
  return new_id;
end; $$;

-- Invite more friends. Anyone who has joined can invite their own friends.
create function public.invite_to_buddy_read(p_buddy uuid, p_friends uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); f uuid; n integer := 0; br public.buddy_reads;
begin
  if not exists (select 1 from public.buddy_members where buddy_id = p_buddy and user_id = me and joined) then
    raise exception 'Not a member';
  end if;
  select * into br from public.buddy_reads where id = p_buddy;
  foreach f in array coalesce(p_friends, '{}') loop
    exit when (select count(*) from public.buddy_members where buddy_id = p_buddy) >= 10;
    if f <> me and public.are_friends(me, f) and not public.is_blocked(me, f) then
      insert into public.buddy_members (buddy_id, user_id) values (p_buddy, f) on conflict do nothing;
      if found then
        insert into public.activity (user_id, actor_id, kind, book_id, buddy_id) values (f, me, 'buddy_invite', br.book_id, p_buddy);
        n := n + 1;
      end if;
    end if;
  end loop;
  return n;
end; $$;

create function public.join_buddy_read(p_buddy uuid)
returns boolean language sql security definer set search_path = '' as $$
  update public.buddy_members set joined = true where buddy_id = p_buddy and user_id = auth.uid() returning true;
$$;

-- Everyone in a buddy read, with how far they are. A member who hid the book
-- from friends still shows, without their progress.
create function public.buddy_people(p_buddy uuid)
returns table (
  user_id uuid, name text, username text, avatar_url text, joined boolean,
  status text, current_page integer, current_percent numeric, progress_mode text
)
language sql stable security definer set search_path = '' as $$
  select m.user_id, p.name, p.username, p.avatar_url, m.joined,
         case when ub.hidden and m.user_id <> auth.uid() then null else ub.status end,
         case when ub.hidden and m.user_id <> auth.uid() then null else ub.current_page end,
         case when ub.hidden and m.user_id <> auth.uid() then null else ub.current_percent end,
         ub.progress_mode
    from public.buddy_members m
    join public.buddy_reads br on br.id = m.buddy_id
    join public.profiles p on p.id = m.user_id
    left join public.user_books ub on ub.user_id = m.user_id and ub.book_id = br.book_id
   where m.buddy_id = p_buddy
     and public.is_buddy(p_buddy, auth.uid())
     and not public.is_blocked(auth.uid(), m.user_id)
   order by m.joined desc, m.created_at;
$$;

------------------------------------------------------------------ book clubs

create table public.clubs (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 60),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id    uuid references public.books (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.club_members (
  club_id    uuid not null references public.clubs (id) on delete cascade,
  user_id    uuid not null references auth.users (id) on delete cascade,
  joined     boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (club_id, user_id)
);

create index club_members_user_idx on public.club_members (user_id);

alter table public.activity add column club_id uuid references public.clubs (id) on delete cascade;

create function public.is_club_member(p_club uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.club_members where club_id = p_club and user_id = p_user);
$$;

alter table public.clubs enable row level security;
alter table public.club_members enable row level security;

create policy "Members see their clubs"
  on public.clubs for select to authenticated
  using (public.is_club_member(id, (select auth.uid())));

create policy "The starter can rename a club"
  on public.clubs for update to authenticated
  using ((select auth.uid()) = created_by)
  with check ((select auth.uid()) = created_by);

create policy "The starter can close a club"
  on public.clubs for delete to authenticated
  using ((select auth.uid()) = created_by);

create policy "Members see who's in the club"
  on public.club_members for select to authenticated
  using (public.is_club_member(club_id, (select auth.uid())));

create policy "People can leave a club or turn down an invite"
  on public.club_members for delete to authenticated
  using ((select auth.uid()) = user_id);

create function public.create_club(p_name text, p_book uuid, p_friends uuid[])
returns uuid language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); new_id uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  insert into public.clubs (name, created_by, book_id) values (trim(p_name), me, p_book) returning id into new_id;
  insert into public.club_members (club_id, user_id, joined) values (new_id, me, true);
  perform public.invite_to_club(new_id, p_friends);
  return new_id;
end; $$;

-- Up to 10 people per club, invites included.
create function public.invite_to_club(p_club uuid, p_friends uuid[])
returns integer language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); f uuid; n integer := 0; c public.clubs;
begin
  if not exists (select 1 from public.club_members where club_id = p_club and user_id = me and joined) then
    raise exception 'Not a member';
  end if;
  select * into c from public.clubs where id = p_club;
  foreach f in array coalesce(p_friends, '{}') loop
    exit when (select count(*) from public.club_members where club_id = p_club) >= 10;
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

create function public.join_club(p_club uuid)
returns boolean language sql security definer set search_path = '' as $$
  update public.club_members set joined = true where club_id = p_club and user_id = auth.uid() returning true;
$$;

-- The starter picks the book the club is reading.
create function public.set_club_book(p_club uuid, p_book uuid)
returns void language sql security definer set search_path = '' as $$
  update public.clubs set book_id = p_book where id = p_club and created_by = auth.uid();
$$;

create function public.club_people(p_club uuid)
returns table (
  user_id uuid, name text, username text, avatar_url text, joined boolean,
  status text, current_page integer, current_percent numeric, progress_mode text
)
language sql stable security definer set search_path = '' as $$
  select m.user_id, p.name, p.username, p.avatar_url, m.joined,
         case when ub.hidden and m.user_id <> auth.uid() then null else ub.status end,
         case when ub.hidden and m.user_id <> auth.uid() then null else ub.current_page end,
         case when ub.hidden and m.user_id <> auth.uid() then null else ub.current_percent end,
         ub.progress_mode
    from public.club_members m
    join public.clubs c on c.id = m.club_id
    join public.profiles p on p.id = m.user_id
    left join public.user_books ub on ub.user_id = m.user_id and ub.book_id = c.book_id
   where m.club_id = p_club
     and public.is_club_member(p_club, auth.uid())
     and not public.is_blocked(auth.uid(), m.user_id)
   order by m.joined desc, m.created_at;
$$;

-- Discussion. Each post remembers where its writer was in the book.
create table public.club_posts (
  id         uuid primary key default gen_random_uuid(),
  club_id    uuid not null references public.clubs (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id    uuid not null references public.books (id) on delete cascade,
  chapter    integer check (chapter is null or chapter between 1 and 1000),
  text       text not null check (char_length(text) between 1 and 2000),
  at_page    integer,
  at_percent numeric(5, 2),
  created_at timestamptz not null default now()
);

create index club_posts_club_idx on public.club_posts (club_id, book_id);

alter table public.club_posts enable row level security;

-- Reading goes through club_feed() so locked posts never reach the phone.
create policy "People see their own club posts"
  on public.club_posts for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Members post about the club's book"
  on public.club_posts for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.club_members m join public.clubs c on c.id = m.club_id
       where m.club_id = club_posts.club_id and m.user_id = (select auth.uid()) and m.joined and c.book_id = club_posts.book_id
    )
  );

create policy "People delete their own club posts"
  on public.club_posts for delete to authenticated
  using ((select auth.uid()) = user_id);

create function public.club_post_set_position()
returns trigger language plpgsql security definer set search_path = '' as $$
declare ub public.user_books;
begin
  select * into ub from public.user_books where user_id = new.user_id and book_id = new.book_id;
  if ub.user_id is null then
    raise exception 'Add the book to your shelf first';
  elsif ub.status = 'read' then
    new.at_page := null;
    new.at_percent := 100;
  elsif ub.progress_mode = 'percent' then
    new.at_page := null;
    new.at_percent := ub.current_percent;
  else
    new.at_page := ub.current_page;
    new.at_percent := null;
  end if;
  return new;
end; $$;

create trigger club_posts_set_position before insert on public.club_posts
  for each row execute function public.club_post_set_position();

-- A club's discussion for its current book. Locked posts come back without
-- their words or time: only who wrote it, the chapter, and where to reach.
create function public.club_feed(p_club uuid)
returns table (
  id uuid, user_id uuid, chapter integer, text text, locked boolean,
  at_page integer, at_percent numeric, book_pages integer, created_at timestamptz
)
language sql stable security definer set search_path = '' as $$
  with c as (
    select * from public.clubs
     where id = p_club
       and exists (select 1 from public.club_members m where m.club_id = p_club and m.user_id = auth.uid() and m.joined)
  )
  select cp.id, cp.user_id, cp.chapter,
         case when o.open then cp.text end,
         not o.open,
         cp.at_page, cp.at_percent, b.pages,
         case when o.open then cp.created_at end
    from c
    join public.club_posts cp on cp.club_id = c.id and cp.book_id = c.book_id
    join public.books b on b.id = cp.book_id
    cross join lateral (
      select cp.user_id = auth.uid() or public.has_reached(auth.uid(), cp.book_id, cp.at_page, cp.at_percent) as open
    ) o
   where not public.is_blocked(auth.uid(), cp.user_id)
   order by cp.chapter nulls first, coalesce(cp.at_percent / 100.0, cp.at_page::numeric / nullif(b.pages, 0), cp.at_page), cp.created_at;
$$;

------------------------------------------------------------------ home list

-- Your buddy reads and clubs (and invites to them), for Home.
create function public.my_together()
returns table (kind text, id uuid, book_id uuid, name text, starts_on date, weeks integer, joined boolean, members integer, invited_by uuid)
language sql stable security definer set search_path = '' as $$
  select 'buddy', br.id, br.book_id, null, br.starts_on, br.weeks, m.joined,
         (select count(*)::int from public.buddy_members x where x.buddy_id = br.id and x.joined), br.created_by
    from public.buddy_members m join public.buddy_reads br on br.id = m.buddy_id
   where m.user_id = auth.uid() and br.starts_on + br.weeks * 7 >= current_date - 14
  union all
  select 'club', c.id, c.book_id, c.name, null, null, m.joined,
         (select count(*)::int from public.club_members x where x.club_id = c.id and x.joined), c.created_by
    from public.club_members m join public.clubs c on c.id = m.club_id
   where m.user_id = auth.uid();
$$;

------------------------------------------------------------------ reminders

-- Runs once a day. The day before each checkpoint, members who are behind get
-- a bell item (and a push, if they turned those on).
create function public.buddy_reminders()
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  with due as (
    select br.id, br.book_id, br.created_by, b.pages,
           ((current_date + 1) - br.starts_on + 1) / 7 as week, br.weeks
      from public.buddy_reads br join public.books b on b.id = br.book_id
     where ((current_date + 1) - br.starts_on + 1) % 7 = 0
       and ((current_date + 1) - br.starts_on + 1) / 7 between 1 and br.weeks
  ),
  behind as (
    select d.*, m.user_id,
           case when d.pages is not null then 'p. ' || ceil(d.pages * d.week::numeric / d.weeks)::int
                else round(100.0 * d.week / d.weeks)::int || '%' end as target
      from due d
      join public.buddy_members m on m.buddy_id = d.id and m.joined
      left join public.user_books ub on ub.user_id = m.user_id and ub.book_id = d.book_id
     where coalesce(ub.status, '') <> 'read'
       and not public.has_reached(m.user_id, d.book_id,
             case when d.pages is not null then ceil(d.pages * d.week::numeric / d.weeks)::int end,
             case when d.pages is null then round(100.0 * d.week / d.weeks, 2) end)
  )
  insert into public.activity (user_id, actor_id, kind, book_id, buddy_id, detail)
  select b.user_id, b.created_by, 'checkpoint', b.book_id, b.id, b.target
    from behind b
   where not exists (
     select 1 from public.activity a
      where a.user_id = b.user_id and a.buddy_id = b.id and a.kind = 'checkpoint' and a.detail = b.target
   );
  get diagnostics n = row_count;
  return n;
end; $$;

------------------------------------------------------------------ push

create table public.push_subscriptions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint   text not null unique check (char_length(endpoint) <= 1000 and endpoint ~ '^https://'),
  p256dh     text not null check (char_length(p256dh) <= 200),
  auth       text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);

alter table public.push_subscriptions enable row level security;

create policy "People see their own devices"
  on public.push_subscriptions for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "People add their own devices"
  on public.push_subscriptions for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "People remove their own devices"
  on public.push_subscriptions for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Settings the app's API can't read: where to send pushes, and the shared secret.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table private.settings (key text primary key, value text not null);
-- No policies: only the database's own functions (which own the table) can read it.
alter table private.settings enable row level security;

-- Hands each new bell item to /api/push for the person's devices. Does
-- nothing until push is set up, and never stops the bell item being saved.
create function public.activity_push()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  url text; secret text; subs jsonb; who text; title text; club text; msg text; link text;
begin
  select value into url from private.settings where key = 'push_url';
  select value into secret from private.settings where key = 'push_secret';
  if url is null or secret is null then return new; end if;
  select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'keys', jsonb_build_object('p256dh', s.p256dh, 'auth', s.auth)))
    into subs from public.push_subscriptions s where s.user_id = new.user_id;
  if subs is null then return new; end if;

  select coalesce(nullif(p.name, ''), p.username, 'Someone') into who from public.profiles p where p.id = new.actor_id;
  select b.title into title from public.books b where b.id = new.book_id;
  select c.name into club from public.clubs c where c.id = new.club_id;
  title := coalesce(title, 'a book');
  msg := case new.kind
    when 'like' then who || ' liked your note on ' || title
    when 'reply' then who || ' replied to your note on ' || title
    when 'friend_request' then who || ' wants to be friends'
    when 'friend_accepted' then who || ' is now your friend'
    when 'invite' then who || ' invited you to read ' || title || ' together'
    when 'started' then who || ' started ' || title
    when 'finished' then who || ' finished ' || title
    when 'buddy_invite' then who || ' invited you to a buddy read of ' || title
    when 'club_invite' then who || ' invited you to the book club ' || coalesce(club, '')
    when 'checkpoint' then 'Buddy read checkpoint tomorrow: reach ' || coalesce(new.detail, 'the next stop') || ' in ' || title
  end;
  link := case
    when new.buddy_id is not null then '/buddy/' || new.buddy_id
    when new.club_id is not null then '/club/' || new.club_id
    when new.book_id is not null then '/book/' || new.book_id
    else '/'
  end;

  perform net.http_post(
    url := url,
    body := jsonb_build_object('secret', secret, 'title', 'Dog-ear', 'body', msg, 'url', link, 'subscriptions', subs),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  return new;
exception when others then
  return new;  -- push is a nice-to-have; never lose the bell item over it
end; $$;

create trigger activity_push after insert on public.activity
  for each row execute function public.activity_push();

-- /api/push calls this to forget devices that have unsubscribed.
create function public.drop_push_subscriptions(p_secret text, p_endpoints text[])
returns integer language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if p_secret is null or p_secret is distinct from (select value from private.settings where key = 'push_secret') then
    raise exception 'Not allowed';
  end if;
  delete from public.push_subscriptions where endpoint = any(p_endpoints);
  get diagnostics n = row_count;
  return n;
end; $$;

------------------------------------------------------------------ access

grant select, delete on public.buddy_reads, public.buddy_members to authenticated;
grant select, update (name), delete on public.clubs to authenticated;
grant select, delete on public.club_members to authenticated;
grant select, insert (club_id, user_id, book_id, chapter, text), delete on public.club_posts to authenticated;
grant select, insert (user_id, endpoint, p256dh, auth), delete on public.push_subscriptions to authenticated;
revoke all on public.buddy_reads, public.buddy_members, public.clubs, public.club_members, public.club_posts, public.push_subscriptions from anon;

revoke execute on function
  public.is_buddy(uuid, uuid), public.start_buddy_read(uuid, date, integer, uuid[]), public.invite_to_buddy_read(uuid, uuid[]),
  public.join_buddy_read(uuid), public.buddy_people(uuid), public.is_club_member(uuid, uuid), public.create_club(text, uuid, uuid[]),
  public.invite_to_club(uuid, uuid[]), public.join_club(uuid), public.set_club_book(uuid, uuid), public.club_people(uuid),
  public.club_feed(uuid), public.my_together(), public.buddy_reminders(), public.drop_push_subscriptions(text, text[])
  from public, anon;
grant execute on function
  public.is_buddy(uuid, uuid), public.start_buddy_read(uuid, date, integer, uuid[]), public.invite_to_buddy_read(uuid, uuid[]),
  public.join_buddy_read(uuid), public.buddy_people(uuid), public.is_club_member(uuid, uuid), public.create_club(text, uuid, uuid[]),
  public.invite_to_club(uuid, uuid[]), public.join_club(uuid), public.set_club_book(uuid, uuid), public.club_people(uuid),
  public.club_feed(uuid), public.my_together()
  to authenticated;
-- Only /api/push (with the secret) uses this one.
grant execute on function public.drop_push_subscriptions(text, text[]) to anon;

------------------------------------------------------------------ extensions

-- pg_net sends the push requests; pg_cron runs the daily reminders at 07:00
-- UTC (8am in Lagos). Both are free and built into Supabase.
do $$
begin
  create extension if not exists pg_net;
exception when others then
  raise notice 'pg_net is not available; push notifications stay off';
end $$;

do $$
begin
  create extension if not exists pg_cron;
  perform cron.schedule('dogear-buddy-reminders', '0 7 * * *', 'select public.buddy_reminders()');
exception when others then
  raise notice 'pg_cron is not available; buddy read reminders stay off';
end $$;

commit;
