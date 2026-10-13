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

create policy "Voice notes play for their owner and for friends who reached the page"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'voice'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or public.can_hear(name))
  );

create policy "People delete their own voice notes"
  on storage.objects for delete to authenticated
  using (bucket_id = 'voice' and (storage.foldername(name))[1] = (select auth.uid())::text);
