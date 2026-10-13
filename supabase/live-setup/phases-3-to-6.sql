-- Dog-ear: database steps for Phases 3 to 6, in one go.
-- Paste all of this into Supabase > SQL Editor > New query, then press Run, once.
-- (The same steps live in supabase/migrations; this file just joins them.)

-- ==================================================== 20261014000001_notes_and_friends

-- Phase 3: friends, notes in the margins, likes, replies, Read together.
--
-- THE SPOILER RULE lives here, on the server. A friend's note is locked for
-- you when your status for that book is not "read" AND the note's page is
-- past your current page. Notes are never readable straight from the table:
-- the app gets them through book_notes() and feed_notes(), which blank out
-- the quote, text and audio of locked notes. Voice files for locked notes
-- can't be downloaded either (see the storage rules at the bottom).

------------------------------------------------------------------ friends

-- A private code for each person's invite link. Not readable by others.
alter table public.profiles
  add column invite_code text not null unique default substr(md5(random()::text || clock_timestamp()::text), 1, 12);

-- Everyone signed in can see names, usernames and photos, but not invite codes.
revoke select, insert, update on public.profiles from authenticated;
grant select (id, name, username, avatar_url, yearly_goal, theme, created_at, updated_at) on public.profiles to authenticated;
grant insert (id) on public.profiles to authenticated;
grant update (name, username, avatar_url, yearly_goal, theme) on public.profiles to authenticated;

create table public.friendships (
  user_id    uuid not null references auth.users (id) on delete cascade, -- who asked
  friend_id  uuid not null references auth.users (id) on delete cascade, -- who was asked
  status     text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id),
  check (user_id <> friend_id)
);

-- One friendship per pair, whichever way round it was asked.
create unique index friendships_pair_idx on public.friendships (least(user_id, friend_id), greatest(user_id, friend_id));
create index friendships_friend_idx on public.friendships (friend_id);

alter table public.friendships enable row level security;

create policy "People see their own friendships"
  on public.friendships for select to authenticated
  using ((select auth.uid()) in (user_id, friend_id));

create policy "People accept requests sent to them"
  on public.friendships for update to authenticated
  using ((select auth.uid()) = friend_id)
  with check ((select auth.uid()) = friend_id and status = 'accepted');

create policy "Either person can end a friendship or request"
  on public.friendships for delete to authenticated
  using ((select auth.uid()) in (user_id, friend_id));
-- New requests go through add_friend() and accept_invite() below.

create function public.are_friends(a uuid, b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.friendships f
     where f.status = 'accepted'
       and ((f.user_id = a and f.friend_id = b) or (f.user_id = b and f.friend_id = a))
  );
$$;

-- Send a friend request by username. If they already asked you, you become friends.
create function public.add_friend(p_username text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  them uuid;
  existing public.friendships;
begin
  select id into them from public.profiles where username = lower(trim(leading '@' from p_username));
  if them is null then return 'not_found'; end if;
  if them = me then return 'self'; end if;

  select * into existing from public.friendships
   where (user_id = me and friend_id = them) or (user_id = them and friend_id = me);

  if existing.user_id is null then
    insert into public.friendships (user_id, friend_id) values (me, them);
    return 'requested';
  elsif existing.status = 'accepted' then
    return 'already_friends';
  elsif existing.user_id = them then
    update public.friendships set status = 'accepted' where user_id = them and friend_id = me;
    return 'accepted';
  else
    return 'already_requested';
  end if;
end;
$$;

create function public.my_invite_code()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select invite_code from public.profiles where id = auth.uid();
$$;

-- Who an invite link belongs to (name and photo only).
create function public.invite_owner(p_code text)
returns table (id uuid, name text, username text, avatar_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.name, p.username, p.avatar_url from public.profiles p where p.invite_code = p_code;
$$;

-- Opening someone's invite link and tapping Add makes you friends straight away.
create function public.accept_invite(p_code text)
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
  if them is null then return 'not_found'; end if;
  if them = me then return 'self'; end if;
  insert into public.friendships (user_id, friend_id, status) values (them, me, 'accepted')
  on conflict ((least(user_id, friend_id)), (greatest(user_id, friend_id)))
  do update set status = 'accepted';
  return 'accepted';
end;
$$;

-- Friends can see each other's shelves (which books, status and page).
create policy "Friends can see each other's shelves"
  on public.user_books for select to authenticated
  using (public.are_friends((select auth.uid()), user_id));

------------------------------------------------------------------ notes

create table public.notes (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id    uuid not null references public.books (id) on delete cascade,
  page       integer not null check (page between 1 and 20000),
  kind       text not null check (kind in ('quote', 'thought', 'voice')),
  quote      text check (quote is null or char_length(quote) between 1 and 2000),
  text       text check (text is null or char_length(text) <= 2000),
  audio_path text check (audio_path is null or char_length(audio_path) <= 300),
  duration   integer check (duration is null or duration between 1 and 600),
  wave       smallint[] check (wave is null or cardinality(wave) <= 64),
  created_at timestamptz not null default now(),
  check (
    (kind = 'quote' and quote is not null)
    or (kind = 'thought' and text is not null and char_length(text) >= 1)
    or (kind = 'voice' and audio_path is not null and duration is not null)
  ),
  -- Voice files must sit in your own folder.
  check (audio_path is null or audio_path like user_id::text || '/%')
);

create index notes_book_idx on public.notes (book_id, page);
create index notes_user_idx on public.notes (user_id);

alter table public.notes enable row level security;

-- Only your own notes can be read directly. Friends' notes come through the
-- functions below, which apply the spoiler rule.
create policy "People see their own notes"
  on public.notes for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "People write their own notes"
  on public.notes for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "People edit their own notes"
  on public.notes for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "People delete their own notes"
  on public.notes for delete to authenticated
  using ((select auth.uid()) = user_id);

-- The spoiler rule. True when the viewer may read this note in full.
create function public.note_is_open(p_note uuid, p_viewer uuid)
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
           and exists (
             select 1 from public.user_books ub
              where ub.user_id = p_viewer
                and ub.book_id = n.book_id
                and (ub.status = 'read' or n.page <= ub.current_page)
           )
         )
       )
  );
$$;

-- Notes you can see at all (open or locked): yours and your friends'.
create function public.note_is_visible(p_note uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.notes n
     where n.id = p_note and (n.user_id = p_viewer or public.are_friends(n.user_id, p_viewer))
  );
$$;

------------------------------------------------------------------ likes & replies

create table public.likes (
  note_id    uuid not null references public.notes (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (note_id, user_id)
);

alter table public.likes enable row level security;

create policy "People see their own likes"
  on public.likes for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "People like notes they can read"
  on public.likes for insert to authenticated
  with check ((select auth.uid()) = user_id and public.note_is_open(note_id, (select auth.uid())));

create policy "People unlike"
  on public.likes for delete to authenticated
  using ((select auth.uid()) = user_id);

create table public.replies (
  id         uuid primary key default gen_random_uuid(),
  note_id    uuid not null references public.notes (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text       text not null check (char_length(text) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index replies_note_idx on public.replies (note_id, created_at);

alter table public.replies enable row level security;

create policy "Replies are visible to people who can read the note"
  on public.replies for select to authenticated
  using (public.note_is_open(note_id, (select auth.uid())));

create policy "People reply to notes they can read"
  on public.replies for insert to authenticated
  with check ((select auth.uid()) = user_id and public.note_is_open(note_id, (select auth.uid())));

create policy "People delete their own replies"
  on public.replies for delete to authenticated
  using ((select auth.uid()) = user_id);

------------------------------------------------------------------ reading notes

-- Every note on one book that you can see: yours and your friends'.
-- Locked notes come back with only the author, page and kind.
create function public.book_notes(p_book uuid)
returns table (
  id uuid, user_id uuid, book_id uuid, page integer, kind text, locked boolean,
  quote text, text text, audio_path text, duration integer, wave smallint[],
  created_at timestamptz, likes integer, liked boolean, replies integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.user_id, n.book_id, n.page, n.kind, not o.open,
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
     and (n.user_id = auth.uid() or public.are_friends(n.user_id, auth.uid()))
   order by n.page, n.created_at;
$$;

-- Friends' notes on books you have on your shelf, for the Home deck.
-- Readable notes first, quotes before thoughts, newest first.
create function public.feed_notes()
returns table (
  id uuid, user_id uuid, book_id uuid, page integer, kind text, locked boolean,
  quote text, text text, audio_path text, duration integer, wave smallint[],
  created_at timestamptz, likes integer, liked boolean, replies integer,
  book_title text, book_author text, book_cover text
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.user_id, n.book_id, n.page, n.kind, not o.open,
         case when o.open then n.quote end,
         case when o.open then n.text end,
         case when o.open then n.audio_path end,
         case when o.open then n.duration end,
         case when o.open then n.wave end,
         case when o.open then n.created_at end,
         case when o.open then (select count(*)::int from public.likes l where l.note_id = n.id) else 0 end,
         o.open and exists (select 1 from public.likes l where l.note_id = n.id and l.user_id = auth.uid()),
         case when o.open then (select count(*)::int from public.replies r where r.note_id = n.id) else 0 end,
         b.title, b.author, b.cover_url
    from public.notes n
    join public.books b on b.id = n.book_id
    join public.user_books mine on mine.book_id = n.book_id and mine.user_id = auth.uid()
    cross join lateral (select public.note_is_open(n.id, auth.uid()) as open) o
   where n.user_id <> auth.uid()
     and public.are_friends(n.user_id, auth.uid())
   order by o.open desc, (n.kind = 'quote') desc, n.created_at desc
   limit 60;
$$;

-- Your own quotes plus quotes you liked, for "Lines you saved" on You.
create function public.saved_lines()
returns table (
  id uuid, user_id uuid, book_id uuid, page integer, kind text, locked boolean,
  quote text, text text, audio_path text, duration integer, wave smallint[],
  created_at timestamptz, likes integer, liked boolean, replies integer,
  book_title text, book_author text, book_cover text
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.user_id, n.book_id, n.page, n.kind, false,
         n.quote, n.text, null::text, null::int, null::smallint[], n.created_at,
         (select count(*)::int from public.likes l where l.note_id = n.id),
         exists (select 1 from public.likes l where l.note_id = n.id and l.user_id = auth.uid()),
         (select count(*)::int from public.replies r where r.note_id = n.id),
         b.title, b.author, b.cover_url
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

------------------------------------------------------------------ read together

create table public.read_invites (
  id         uuid primary key default gen_random_uuid(),
  from_user  uuid not null default auth.uid() references auth.users (id) on delete cascade,
  to_user    uuid not null references auth.users (id) on delete cascade,
  book_id    uuid not null references public.books (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (from_user, to_user, book_id)
);

alter table public.read_invites enable row level security;

create policy "People see invites they sent or got"
  on public.read_invites for select to authenticated
  using ((select auth.uid()) in (from_user, to_user));

create policy "People invite their friends"
  on public.read_invites for insert to authenticated
  with check ((select auth.uid()) = from_user and public.are_friends(from_user, to_user));

create policy "Either side can clear an invite"
  on public.read_invites for delete to authenticated
  using ((select auth.uid()) in (from_user, to_user));

------------------------------------------------------------------ access

grant select, update, delete on public.friendships to authenticated;
grant select, insert, update, delete on public.notes to authenticated;
grant select, insert, delete on public.likes to authenticated;
grant select, insert, delete on public.replies to authenticated;
grant select, insert, delete on public.read_invites to authenticated;
revoke all on public.friendships, public.notes, public.likes, public.replies, public.read_invites from anon;

revoke execute on function
  public.are_friends(uuid, uuid), public.add_friend(text), public.my_invite_code(),
  public.invite_owner(text), public.accept_invite(text), public.note_is_open(uuid, uuid),
  public.note_is_visible(uuid, uuid), public.book_notes(uuid), public.feed_notes(), public.saved_lines()
  from public, anon;
grant execute on function
  public.are_friends(uuid, uuid), public.add_friend(text), public.my_invite_code(),
  public.invite_owner(text), public.accept_invite(text), public.note_is_open(uuid, uuid),
  public.note_is_visible(uuid, uuid), public.book_notes(uuid), public.feed_notes(), public.saved_lines()
  to authenticated;

------------------------------------------------------------------ voice notes

-- Private: a voice file can only be played by its owner, or by a friend who
-- has reached the note's page (the same spoiler rule). Max 5 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice', 'voice', false, 5242880, array['audio/webm', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/aac', 'audio/x-m4a']);

create policy "People upload their own voice notes"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'voice' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- True when the signed-in person may play this voice file.
create function public.can_hear(p_path text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.notes n
     where n.audio_path = p_path and public.note_is_open(n.id, auth.uid())
  );
$$;
revoke execute on function public.can_hear(text) from public, anon;
grant execute on function public.can_hear(text) to authenticated;

create policy "Voice notes play for owner and friends past the page"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'voice'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or public.can_hear(name))
  );

create policy "People delete their own voice notes"
  on storage.objects for delete to authenticated
  using (bucket_id = 'voice' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ==================================================== 20261014000002_sessions

-- Phase 4: reading sessions (the timer), used for your streak, minutes,
-- pages and the 12-week reading calendar. Private to you.

create table public.sessions (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id    uuid not null references public.books (id) on delete cascade,
  minutes    integer not null check (minutes between 1 and 720),
  pages      integer not null default 0 check (pages between 0 and 5000),
  started_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index sessions_user_idx on public.sessions (user_id, started_at desc);

alter table public.sessions enable row level security;

create policy "People see their own sessions"
  on public.sessions for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "People log their own sessions"
  on public.sessions for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "People delete their own sessions"
  on public.sessions for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, delete on public.sessions to authenticated;
revoke all on public.sessions from anon;

-- ==================================================== 20261014000003_taste

-- Phase 5: vibes, tropes and Discover.
--
-- vibes        How a book made you feel: swoon, spice, laughs, tears (0 to 5).
--              Your own vibes are private; books show the average across
--              everyone who added vibes, without names.
-- book_tropes  Tags like "Enemies to lovers", added by readers, visible to all.
-- Ratings (half stars) already live in user_books.rating.

create table public.vibes (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id    uuid not null references public.books (id) on delete cascade,
  swoon      smallint not null default 0 check (swoon between 0 and 5),
  spice      smallint not null default 0 check (spice between 0 and 5),
  laughs     smallint not null default 0 check (laughs between 0 and 5),
  tears      smallint not null default 0 check (tears between 0 and 5),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_id)
);

create index vibes_book_idx on public.vibes (book_id);

alter table public.vibes enable row level security;

create policy "People see their own vibes"
  on public.vibes for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "People add their own vibes"
  on public.vibes for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "People change their own vibes"
  on public.vibes for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "People remove their own vibes"
  on public.vibes for delete to authenticated
  using ((select auth.uid()) = user_id);

create trigger vibes_set_updated_at
  before update on public.vibes
  for each row execute function public.set_updated_at();

create table public.book_tropes (
  book_id    uuid not null references public.books (id) on delete cascade,
  trope      text not null check (char_length(trope) between 2 and 40),
  added_by   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

-- One of each trope per book, however it's capitalised.
create unique index book_tropes_unique_idx on public.book_tropes (book_id, lower(trope));
create index book_tropes_trope_idx on public.book_tropes (lower(trope));

alter table public.book_tropes enable row level security;

create policy "Signed-in people can see tropes"
  on public.book_tropes for select to authenticated
  using (true);

create policy "People add tropes"
  on public.book_tropes for insert to authenticated
  with check ((select auth.uid()) = added_by);

create policy "People remove tropes they added"
  on public.book_tropes for delete to authenticated
  using ((select auth.uid()) = added_by);

------------------------------------------------------------------ reading taste

-- The average vibes for one book, across everyone.
create function public.book_vibes(p_book uuid)
returns table (readers integer, swoon numeric, spice numeric, laughs numeric, tears numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int,
         round(avg(swoon), 1), round(avg(spice), 1), round(avg(laughs), 1), round(avg(tears), 1)
    from public.vibes
   where book_id = p_book;
$$;

-- Books with their average vibes, for Discover rows.
create function public.discover_books(p_mood text default null, p_trope text default null)
returns table (
  id uuid, source text, source_id text, title text, author text, pages integer, cover_url text, genre text, created_by uuid,
  readers integer, swoon numeric, spice numeric, laughs numeric, tears numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with v as (
    select book_id, count(*)::int as n,
           avg(swoon) as swoon, avg(spice) as spice, avg(laughs) as laughs, avg(tears) as tears
      from public.vibes group by book_id
  )
  select b.id, b.source, b.source_id, b.title, b.author, b.pages, b.cover_url, b.genre, b.created_by,
         coalesce(v.n, 0), round(v.swoon, 1), round(v.spice, 1), round(v.laughs, 1), round(v.tears, 1)
    from public.books b
    left join v on v.book_id = b.id
   where
     -- Not books you've already finished.
     not exists (
       select 1 from public.user_books ub
        where ub.book_id = b.id and ub.user_id = auth.uid() and ub.status = 'read'
     )
     and (p_trope is null or exists (
       select 1 from public.book_tropes t where t.book_id = b.id and lower(t.trope) = lower(p_trope)
     ))
     and (
       p_mood is null
       or (p_mood = 'swoony' and v.swoon >= 3.5)
       or (p_mood = 'funny' and v.laughs >= 3.5)
       or (p_mood = 'cry' and v.tears >= 3)
       or (p_mood = 'dark' and (b.genre in ('Horror', 'Thriller', 'Mystery') or exists (
             select 1 from public.book_tropes t where t.book_id = b.id
                and lower(t.trope) in ('dark academia', 'gothic', 'vampires', 'ghosts', 'haunted house'))))
       or (p_mood = 'cozy' and exists (
             select 1 from public.book_tropes t where t.book_id = b.id
                and lower(t.trope) in ('found family', 'small town', 'holiday romance', 'cozy', 'slice of life')))
       or (p_mood = 'short' and b.pages <= 260)
     )
   order by coalesce(v.n, 0) desc, b.created_at desc
   limit 20;
$$;

-- Tropes on at least one book, most used first.
create function public.popular_tropes()
returns table (trope text, books integer)
language sql
stable
security definer
set search_path = ''
as $$
  select min(trope), count(distinct book_id)::int
    from public.book_tropes
   group by lower(trope)
   order by 2 desc, 1
   limit 30;
$$;

-- Books your friends rated 4+ or loved (swoon + laughs of 7+) that aren't on your shelf.
create function public.friends_loved()
returns table (
  id uuid, source text, source_id text, title text, author text, pages integer, cover_url text, genre text, created_by uuid,
  readers integer, swoon numeric, spice numeric, laughs numeric, tears numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.source, b.source_id, b.title, b.author, b.pages, b.cover_url, b.genre, b.created_by,
         (select count(*)::int from public.vibes x where x.book_id = b.id),
         (select round(avg(x.swoon), 1) from public.vibes x where x.book_id = b.id),
         (select round(avg(x.spice), 1) from public.vibes x where x.book_id = b.id),
         (select round(avg(x.laughs), 1) from public.vibes x where x.book_id = b.id),
         (select round(avg(x.tears), 1) from public.vibes x where x.book_id = b.id)
    from public.books b
   where exists (
           select 1 from public.user_books ub
            where ub.book_id = b.id
              and public.are_friends(ub.user_id, auth.uid())
              and (
                ub.rating >= 4
                or exists (
                  select 1 from public.vibes fv
                   where fv.book_id = b.id and fv.user_id = ub.user_id and fv.swoon + fv.laughs >= 7
                )
              )
         )
     and not exists (select 1 from public.user_books mine where mine.book_id = b.id and mine.user_id = auth.uid())
   limit 20;
$$;

grant select, insert, update, delete on public.vibes to authenticated;
grant select, insert, delete on public.book_tropes to authenticated;
revoke all on public.vibes, public.book_tropes from anon;

revoke execute on function public.book_vibes(uuid), public.discover_books(text, text), public.popular_tropes(), public.friends_loved()
  from public, anon;
grant execute on function public.book_vibes(uuid), public.discover_books(text, text), public.popular_tropes(), public.friends_loved()
  to authenticated;

-- ==================================================== 20261015000001_activity

-- Phase 6: the activity bell.
-- Rows are written automatically by the database when something happens to
-- you: a like or reply on your note, a friend request or acceptance, a Read
-- together invite, or a friend starting or finishing a book. Each person only
-- ever sees their own activity. No note or reply text is copied in here, so
-- the bell can never spoil anything.

create table public.activity (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,  -- who it's for
  actor_id   uuid not null references auth.users (id) on delete cascade,  -- who did it
  kind       text not null check (kind in ('like', 'reply', 'friend_request', 'friend_accepted', 'invite', 'started', 'finished')),
  book_id    uuid references public.books (id) on delete cascade,
  note_id    uuid references public.notes (id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);

create index activity_user_idx on public.activity (user_id, created_at desc);

alter table public.activity enable row level security;

create policy "People see their own activity"
  on public.activity for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "People mark their own activity as read"
  on public.activity for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "People clear their own activity"
  on public.activity for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, update (read_at), delete on public.activity to authenticated;
revoke all on public.activity from anon;

------------------------------------------------------------------ triggers

create function public.activity_on_like()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner uuid; book uuid;
begin
  select user_id, book_id into owner, book from public.notes where id = new.note_id;
  if owner is not null and owner <> new.user_id then
    insert into public.activity (user_id, actor_id, kind, book_id, note_id) values (owner, new.user_id, 'like', book, new.note_id);
  end if;
  return new;
end; $$;

create trigger likes_activity after insert on public.likes
  for each row execute function public.activity_on_like();

create function public.activity_on_reply()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner uuid; book uuid;
begin
  select user_id, book_id into owner, book from public.notes where id = new.note_id;
  if owner is not null and owner <> new.user_id then
    insert into public.activity (user_id, actor_id, kind, book_id, note_id) values (owner, new.user_id, 'reply', book, new.note_id);
  end if;
  return new;
end; $$;

create trigger replies_activity after insert on public.replies
  for each row execute function public.activity_on_reply();

create function public.activity_on_friendship()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    insert into public.activity (user_id, actor_id, kind) values (new.friend_id, new.user_id, 'friend_request');
  elsif new.status = 'accepted' and (tg_op = 'INSERT' or old.status = 'pending') then
    -- The person who asked (or who shared the invite link) hears that it's done.
    insert into public.activity (user_id, actor_id, kind) values (new.user_id, new.friend_id, 'friend_accepted');
    delete from public.activity where kind = 'friend_request' and user_id = new.friend_id and actor_id = new.user_id;
  end if;
  return new;
end; $$;

create trigger friendships_activity after insert or update on public.friendships
  for each row execute function public.activity_on_friendship();

create function public.activity_on_invite()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.activity (user_id, actor_id, kind, book_id) values (new.to_user, new.from_user, 'invite', new.book_id);
  return new;
end; $$;

create trigger read_invites_activity after insert on public.read_invites
  for each row execute function public.activity_on_invite();

-- Tell friends when you start or finish a book.
create function public.activity_on_shelf()
returns trigger language plpgsql security definer set search_path = '' as $$
declare k text;
begin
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

create trigger user_books_activity after insert or update of status on public.user_books
  for each row execute function public.activity_on_shelf();
