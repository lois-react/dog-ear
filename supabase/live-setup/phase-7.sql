-- Dog-ear: database steps for Phase 7 (trust and safety).
-- Run AFTER phases-3-to-6.sql. Paste into Supabase > SQL Editor > New query, then Run, once.

-- Phase 7: before launch, trust and safety.
--
-- 1. Track by percent as well as pages. Positions are compared as a share of
--    the book, so "p. 200 of 400" and "50%" mean the same place.
-- 2. Spoiler-safe replies: each reply remembers where its writer was, and is
--    locked until you get there too.
-- 3. Privacy and safety: private profiles, hiding a book from friends,
--    blocking, and reporting notes or replies.
-- 4. Importing from Goodreads and StoryGraph.

------------------------------------------------------------------ 1. percent

alter table public.user_books
  add column progress_mode   text not null default 'pages' check (progress_mode in ('pages', 'percent')),
  add column current_percent numeric(5, 2) not null default 0 check (current_percent between 0 and 100),
  add column hidden          boolean not null default false;

alter table public.notes
  alter column page drop not null,
  add column percent numeric(5, 2) check (percent is null or percent between 0 and 100),
  add constraint notes_position_check check (page is not null or percent is not null);

-- Has this viewer reached this point (a page or a percent) in this book?
-- Finished books count as reached everywhere.
create function public.has_reached(p_viewer uuid, p_book uuid, p_page integer, p_percent numeric)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.user_books ub
      join public.books b on b.id = ub.book_id
     where ub.user_id = p_viewer
       and ub.book_id = p_book
       and (
         ub.status = 'read'
         or (
           -- Where the point is, and where the viewer is, as a share of the book.
           coalesce(p_percent / 100.0, p_page::numeric / nullif(b.pages, 0))
             <= coalesce(
                  case when ub.progress_mode = 'percent' then ub.current_percent / 100.0 end,
                  ub.current_page::numeric / nullif(b.pages, 0)
                )
         )
         or (
           -- No page count known: compare pages directly when both use pages.
           b.pages is null and p_page is not null and ub.progress_mode = 'pages' and p_page <= ub.current_page
         )
       )
  );
$$;

------------------------------------------------------------------ 3. privacy and safety

alter table public.profiles add column is_private boolean not null default false;
grant select (is_private) on public.profiles to authenticated;
grant update (is_private) on public.profiles to authenticated;

create table public.blocks (
  blocker_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  blocked_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

alter table public.blocks enable row level security;

create policy "People see who they blocked"
  on public.blocks for select to authenticated
  using ((select auth.uid()) = blocker_id);

create policy "People unblock"
  on public.blocks for delete to authenticated
  using ((select auth.uid()) = blocker_id);
-- Blocking goes through block_user() so the friendship ends at the same time.

create function public.is_blocked(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.blocks
     where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a)
  );
$$;

create function public.block_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare me uuid := auth.uid();
begin
  if p_user is null or p_user = me then return; end if;
  insert into public.blocks (blocker_id, blocked_id) values (me, p_user) on conflict do nothing;
  delete from public.friendships
   where (user_id = me and friend_id = p_user) or (user_id = p_user and friend_id = me);
  delete from public.read_invites
   where (from_user = me and to_user = p_user) or (from_user = p_user and to_user = me);
  delete from public.activity
   where (user_id = me and actor_id = p_user) or (user_id = p_user and actor_id = me);
end;
$$;

-- A reply someone can see (and so may report): on a note they can see.
create function public.reply_is_reportable(p_reply uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.replies r where r.id = p_reply and public.note_is_visible(r.note_id, p_viewer));
$$;

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  note_id     uuid references public.notes (id) on delete cascade,
  reply_id    uuid references public.replies (id) on delete cascade,
  reason      text not null check (reason in ('spoiler', 'mean', 'spam', 'other')),
  details     text check (details is null or char_length(details) <= 500),
  created_at  timestamptz not null default now(),
  check ((note_id is null) <> (reply_id is null))
);

alter table public.reports enable row level security;

-- Reports are read by Lois in the Supabase dashboard. People only see their own.
create policy "People see their own reports"
  on public.reports for select to authenticated
  using ((select auth.uid()) = reporter_id);

create policy "People report what they can see"
  on public.reports for insert to authenticated
  with check (
    (select auth.uid()) = reporter_id
    and (
      (note_id is not null and public.note_is_visible(note_id, (select auth.uid())))
      or (reply_id is not null and public.reply_is_reportable(reply_id, (select auth.uid())))
    )
  );

-- Friend requests: private profiles can only be added through their invite
-- link, and blocks stop requests both ways.
create or replace function public.add_friend(p_username text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  them uuid;
  priv boolean;
  existing public.friendships;
begin
  select id, is_private into them, priv from public.profiles where username = lower(trim(leading '@' from p_username));
  if them is null or public.is_blocked(me, them) then return 'not_found'; end if;
  if them = me then return 'self'; end if;

  select * into existing from public.friendships
   where (user_id = me and friend_id = them) or (user_id = them and friend_id = me);

  if existing.user_id is not null and existing.status = 'accepted' then return 'already_friends'; end if;
  if existing.user_id = them then
    update public.friendships set status = 'accepted' where user_id = them and friend_id = me;
    return 'accepted';
  end if;
  if existing.user_id = me then return 'already_requested'; end if;
  if priv then return 'not_found'; end if;
  insert into public.friendships (user_id, friend_id) values (me, them);
  return 'requested';
end;
$$;

create or replace function public.accept_invite(p_code text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  them uuid;
begin
  select id into them from public.profiles where invite_code = p_code;
  if them is null or public.is_blocked(me, them) then return 'not_found'; end if;
  if them = me then return 'self'; end if;
  insert into public.friendships (user_id, friend_id, status) values (them, me, 'accepted')
  on conflict ((least(user_id, friend_id)), (greatest(user_id, friend_id)))
  do update set status = 'accepted';
  return 'accepted';
end;
$$;

-- Hidden books stay off friends' view of your shelf.
drop policy "Friends can see each other's shelves" on public.user_books;
create policy "Friends can see each other's shelves"
  on public.user_books for select to authenticated
  using (not hidden and public.are_friends((select auth.uid()), user_id));

------------------------------------------------------------------ the spoiler rule, updated

-- Can the viewer see that this note exists at all? Their own notes, and
-- friends' notes on books the friend hasn't hidden, minus any they reported.
create or replace function public.note_is_visible(p_note uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.notes n
     where n.id = p_note
       and (
         n.user_id = p_viewer
         or (
           public.are_friends(n.user_id, p_viewer)
           and not exists (select 1 from public.user_books h where h.user_id = n.user_id and h.book_id = n.book_id and h.hidden)
           and not exists (select 1 from public.reports r where r.note_id = n.id and r.reporter_id = p_viewer)
         )
       )
  );
$$;

-- May the viewer read it in full?
create or replace function public.note_is_open(p_note uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.notes n
     where n.id = p_note
       and (
         n.user_id = p_viewer
         or (public.note_is_visible(n.id, p_viewer) and public.has_reached(p_viewer, n.book_id, n.page, n.percent))
       )
  );
$$;

drop function public.book_notes(uuid);
create function public.book_notes(p_book uuid)
returns table (
  id uuid, user_id uuid, book_id uuid, page integer, percent numeric, kind text, locked boolean,
  quote text, text text, audio_path text, duration integer, wave smallint[],
  created_at timestamptz, likes integer, liked boolean, replies integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.user_id, n.book_id, n.page, n.percent, n.kind, not o.open,
         case when o.open then n.quote end,
         case when o.open then n.text end,
         case when o.open then n.audio_path end,
         case when o.open then n.duration end,
         case when o.open then n.wave end,
         case when o.open then n.created_at end,
         case when o.open then (select count(*)::int from public.likes l where l.note_id = n.id) else 0 end,
         o.open and exists (select 1 from public.likes l where l.note_id = n.id and l.user_id = auth.uid()),
         case when o.open then (select count(*)::int from public.replies r where r.note_id = n.id) else 0 end
    from public.notes n
    cross join lateral (select public.note_is_open(n.id, auth.uid()) as open) o
   where n.book_id = p_book
     and public.note_is_visible(n.id, auth.uid())
   order by coalesce(n.percent / 100.0, n.page::numeric / nullif((select pages from public.books where id = p_book), 0), n.page), n.created_at;
$$;

drop function public.feed_notes();
create function public.feed_notes()
returns table (
  id uuid, user_id uuid, book_id uuid, page integer, percent numeric, kind text, locked boolean,
  quote text, text text, audio_path text, duration integer, wave smallint[],
  created_at timestamptz, likes integer, liked boolean, replies integer,
  book_title text, book_author text, book_cover text, book_pages integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.user_id, n.book_id, n.page, n.percent, n.kind, not o.open,
         case when o.open then n.quote end,
         case when o.open then n.text end,
         case when o.open then n.audio_path end,
         case when o.open then n.duration end,
         case when o.open then n.wave end,
         case when o.open then n.created_at end,
         case when o.open then (select count(*)::int from public.likes l where l.note_id = n.id) else 0 end,
         o.open and exists (select 1 from public.likes l where l.note_id = n.id and l.user_id = auth.uid()),
         case when o.open then (select count(*)::int from public.replies r where r.note_id = n.id) else 0 end,
         b.title, b.author, b.cover_url, b.pages
    from public.notes n
    join public.books b on b.id = n.book_id
    join public.user_books mine on mine.book_id = n.book_id and mine.user_id = auth.uid()
    cross join lateral (select public.note_is_open(n.id, auth.uid()) as open) o
   where n.user_id <> auth.uid()
     and public.note_is_visible(n.id, auth.uid())
   order by o.open desc, (n.kind = 'quote') desc, n.created_at desc
   limit 60;
$$;

drop function public.saved_lines();
create function public.saved_lines()
returns table (
  id uuid, user_id uuid, book_id uuid, page integer, percent numeric, kind text, locked boolean,
  quote text, text text, audio_path text, duration integer, wave smallint[],
  created_at timestamptz, likes integer, liked boolean, replies integer,
  book_title text, book_author text, book_cover text, book_pages integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.user_id, n.book_id, n.page, n.percent, n.kind, false,
         n.quote, n.text, null::text, null::int, null::smallint[], n.created_at,
         (select count(*)::int from public.likes l where l.note_id = n.id),
         exists (select 1 from public.likes l where l.note_id = n.id and l.user_id = auth.uid()),
         (select count(*)::int from public.replies r where r.note_id = n.id),
         b.title, b.author, b.cover_url, b.pages
    from public.notes n
    join public.books b on b.id = n.book_id
   where n.kind = 'quote'
     and (
       n.user_id = auth.uid()
       or exists (select 1 from public.likes l where l.note_id = n.id and l.user_id = auth.uid())
     )
     and public.note_is_open(n.id, auth.uid())
   order by n.created_at desc
   limit 100;
$$;

------------------------------------------------------------------ 2. spoiler-safe replies

alter table public.replies
  add column at_page    integer check (at_page is null or at_page between 0 and 20000),
  add column at_percent numeric(5, 2) check (at_percent is null or at_percent between 0 and 100);

-- Before a reply is saved, note where its writer is in the book.
create function public.reply_set_position()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ub public.user_books;
  n public.notes;
begin
  select * into n from public.notes where id = new.note_id;
  select * into ub from public.user_books where user_id = new.user_id and book_id = n.book_id;
  if ub.user_id is null then
    -- Not on their shelf (e.g. replying to their own note): use the note's place.
    new.at_page := n.page;
    new.at_percent := n.percent;
  elsif ub.status = 'read' then
    new.at_page := null;
    new.at_percent := 100; -- they've finished, so they could mention anything
  elsif ub.progress_mode = 'percent' then
    new.at_page := null;
    new.at_percent := ub.current_percent;
  else
    new.at_page := ub.current_page;
    new.at_percent := null;
  end if;
  -- A reply is never earlier in the book than the note it answers.
  if n.percent is not null and coalesce(new.at_percent, 0) < n.percent and new.at_page is null then
    new.at_percent := n.percent;
  end if;
  if n.page is not null and new.at_page is not null and new.at_page < n.page then
    new.at_page := n.page;
  end if;
  return new;
end;
$$;

create trigger replies_set_position
  before insert on public.replies
  for each row execute function public.reply_set_position();

create function public.reply_is_open(p_reply uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.replies r
      join public.notes n on n.id = r.note_id
     where r.id = p_reply
       and (
         r.user_id = p_viewer
         or (
           public.note_is_open(n.id, p_viewer)
           and not public.is_blocked(r.user_id, p_viewer)
           and not exists (select 1 from public.reports x where x.reply_id = r.id and x.reporter_id = p_viewer)
           and public.has_reached(p_viewer, n.book_id, r.at_page, r.at_percent)
         )
       )
  );
$$;

-- Replies are read through note_replies() only.
drop policy "Replies are visible to people who can read the note" on public.replies;
create policy "People see their own replies"
  on public.replies for select to authenticated
  using ((select auth.uid()) = user_id);

-- The replies on a note you can read. Locked replies come back with only
-- who wrote them and where they were; never the words.
create function public.note_replies(p_note uuid)
returns table (id uuid, user_id uuid, locked boolean, text text, at_page integer, at_percent numeric, created_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.user_id, not o.open,
         case when o.open then r.text end,
         r.at_page, r.at_percent,
         r.created_at
    from public.replies r
    cross join lateral (select public.reply_is_open(r.id, auth.uid()) as open) o
   where r.note_id = p_note
     and public.note_is_open(p_note, auth.uid())
     and not public.is_blocked(r.user_id, auth.uid())
     and not exists (select 1 from public.reports x where x.reply_id = r.id and x.reporter_id = auth.uid())
   order by r.created_at;
$$;

------------------------------------------------------------------ activity: quiet for hidden books and imports

create or replace function public.activity_on_shelf()
returns trigger language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  if new.hidden or coalesce(current_setting('dogear.importing', true), '') = 'on' then return new; end if;
  if new.status = 'reading' and (tg_op = 'INSERT' or old.status is distinct from 'reading') then k := 'started';
  elsif new.status = 'read' and (tg_op = 'INSERT' or old.status is distinct from 'read') then k := 'finished';
  else return new;
  end if;
  insert into public.activity (user_id, actor_id, kind, book_id)
  select case when f.user_id = new.user_id then f.friend_id else f.user_id end, new.user_id, k, new.book_id
    from public.friendships f
   where f.status = 'accepted' and new.user_id in (f.user_id, f.friend_id);
  return new;
end; $$;

------------------------------------------------------------------ 4. import

-- Books from Goodreads or StoryGraph. Books with an ISBN are shared between
-- everyone who imports them (source 'isbn'); the rest are added by hand.
alter table public.books drop constraint books_source_check;
alter table public.books add constraint books_source_check check (source in ('openlibrary', 'google', 'manual', 'isbn'));

-- Imports up to 200 books at a time onto your shelf, quietly (friends aren't
-- told about each one). Books already on your shelf are left as they are.
-- p_rows: [{title, author, pages, isbn, cover_url, status, rating, finished_at}]
create function public.import_books(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  r jsonb;
  bid uuid;
  isbn text;
  st text;
  pg integer;
  rt numeric;
  added integer := 0;
begin
  if me is null then raise exception 'not signed in'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then raise exception 'send up to 200 books at a time'; end if;
  perform set_config('dogear.importing', 'on', true);

  for r in select * from jsonb_array_elements(p_rows) loop
    continue when coalesce(trim(r ->> 'title'), '') = '';
    isbn := nullif(regexp_replace(coalesce(r ->> 'isbn', ''), '[^0-9Xx]', '', 'g'), '');
    pg := nullif(r ->> 'pages', '')::integer;
    if pg is not null and (pg < 1 or pg > 20000) then pg := null; end if;
    st := case r ->> 'status' when 'reading' then 'reading' when 'read' then 'read' when 'dnf' then 'dnf' else 'want' end;
    rt := nullif(r ->> 'rating', '')::numeric;
    if rt is not null then rt := round(rt * 2) / 2; if rt < 0.5 or rt > 5 then rt := null; end if; end if;

    bid := null;
    if isbn is not null then
      insert into public.books (source, source_id, title, author, pages, cover_url, created_by)
      values ('isbn', isbn, left(trim(r ->> 'title'), 300), left(coalesce(r ->> 'author', ''), 200), pg, r ->> 'cover_url', me)
      on conflict (source, source_id) do nothing;
      select id into bid from public.books where source = 'isbn' and source_id = isbn;
    else
      insert into public.books (source, title, author, pages, created_by)
      values ('manual', left(trim(r ->> 'title'), 300), left(coalesce(r ->> 'author', ''), 200), pg, me)
      returning id into bid;
    end if;

    insert into public.user_books (user_id, book_id, status, current_page, current_percent, rating, finished_at, started_at)
    values (
      me, bid, st,
      case when st = 'read' then coalesce(pg, 0) else 0 end,
      case when st = 'read' then 100 else 0 end,
      case when st = 'read' then rt end,
      case when st = 'read' then nullif(r ->> 'finished_at', '')::timestamptz end,
      case when st in ('reading', 'read') then nullif(r ->> 'finished_at', '')::timestamptz end
    )
    on conflict (user_id, book_id) do nothing;
    if found then added := added + 1; end if;
  end loop;
  return added;
end;
$$;

------------------------------------------------------------------ access

grant select, delete on public.blocks to authenticated;
grant select, insert on public.reports to authenticated;
revoke all on public.blocks, public.reports from anon;

revoke execute on function
  public.has_reached(uuid, uuid, integer, numeric), public.is_blocked(uuid, uuid), public.block_user(uuid),
  public.book_notes(uuid), public.feed_notes(), public.saved_lines(), public.reply_is_open(uuid, uuid),
  public.note_replies(uuid), public.import_books(jsonb), public.reply_is_reportable(uuid, uuid)
  from public, anon;
grant execute on function
  public.has_reached(uuid, uuid, integer, numeric), public.is_blocked(uuid, uuid), public.block_user(uuid),
  public.book_notes(uuid), public.feed_notes(), public.saved_lines(), public.reply_is_open(uuid, uuid),
  public.note_replies(uuid), public.import_books(jsonb), public.reply_is_reportable(uuid, uuid)
  to authenticated;
