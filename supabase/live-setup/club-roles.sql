-- Pagecove: book club admins and moderators, pinned announcements, likes and comments, editing your posts.
-- Paste all of this into Supabase > SQL Editor > New query and press Run, once.
-- Run conversations.sql first if you haven't.
begin;

-- Book club roles and pinned announcements.
--   owner (whoever started the club): everything, and can't be removed.
--   admin: change the book, rename, remove members, make admins and moderators.
--   moderator: pin and unpin posts, post announcements, remove posts.
-- Announcements are pinned and open to everyone wherever they are in the book.

alter table public.club_members
  add column role text not null default 'member' check (role in ('admin', 'moderator', 'member'));

alter table public.club_posts
  add column pinned boolean not null default false,
  add column announcement boolean not null default false;

-- Someone's role in a club: owner, admin, moderator, member, or none.
create function public.club_role(p_club uuid, p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select case
           when c.created_by = p_user then 'owner'
           when m.user_id is null then 'none'
           else m.role
         end
    from public.clubs c
    left join public.club_members m on m.club_id = c.id and m.user_id = p_user and m.joined
   where c.id = p_club;
$$;

create function public.set_club_role(p_club uuid, p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.club_role(p_club, auth.uid()), 'none') not in ('owner', 'admin') then raise exception 'Only admins can do that'; end if;
  if p_role not in ('admin', 'moderator', 'member') then raise exception 'Unknown role'; end if;
  if public.club_role(p_club, p_user) = 'owner' then raise exception 'The person who started the club is always in charge'; end if;
  -- Admins can't change each other; only the owner can.
  if public.club_role(p_club, p_user) = 'admin' and public.club_role(p_club, auth.uid()) <> 'owner' then
    raise exception 'Only the person who started the club can change an admin';
  end if;
  update public.club_members set role = p_role where club_id = p_club and user_id = p_user and joined;
end; $$;

create function public.remove_club_member(p_club uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare me text := coalesce(public.club_role(p_club, auth.uid()), 'none');
        them text := coalesce(public.club_role(p_club, p_user), 'none');
begin
  -- Owner: anyone. Admins: moderators and members. Moderators: members.
  if me not in ('owner', 'admin', 'moderator') then raise exception 'Only admins and moderators can do that'; end if;
  if them = 'owner' then raise exception 'The person who started the club can''t be removed'; end if;
  if them = 'admin' and me <> 'owner' then raise exception 'Only the person who started the club can remove an admin'; end if;
  if them = 'moderator' and me not in ('owner', 'admin') then raise exception 'Only admins can remove a moderator'; end if;
  delete from public.club_members where club_id = p_club and user_id = p_user;
end; $$;

-- Admins change the book too, not just the owner.
create or replace function public.set_club_book(p_club uuid, p_book uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(public.club_role(p_club, auth.uid()), 'none') not in ('owner', 'admin') then raise exception 'Only admins can do that'; end if;
  update public.clubs set book_id = p_book where id = p_club;
end; $$;

drop policy "The starter can rename a club" on public.clubs;
create policy "Admins can rename a club"
  on public.clubs for update to authenticated
  using (public.club_role(id, (select auth.uid())) in ('owner', 'admin'))
  with check (public.club_role(id, (select auth.uid())) in ('owner', 'admin'));

create function public.pin_club_post(p_post uuid, p_pin boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare club uuid;
begin
  select club_id into club from public.club_posts where id = p_post;
  if coalesce(public.club_role(club, auth.uid()), 'none') not in ('owner', 'admin', 'moderator') then raise exception 'Only admins and moderators can pin'; end if;
  update public.club_posts set pinned = p_pin where id = p_post;
end; $$;

-- Moderators (and admins) can remove anyone's post; everyone can remove their own.
create function public.remove_club_post(p_post uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.club_posts;
begin
  select * into p from public.club_posts where id = p_post;
  if p.id is null then return; end if;
  if p.user_id <> auth.uid() and coalesce(public.club_role(p.club_id, auth.uid()), 'none') not in ('owner', 'admin', 'moderator') then
    raise exception 'Not allowed';
  end if;
  delete from public.club_posts where id = p_post;
end; $$;

-- An announcement: pinned, and open to everyone (it's about the club, not the plot).
create function public.club_announce(p_club uuid, p_text text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c public.clubs; new_id uuid;
begin
  if coalesce(public.club_role(p_club, auth.uid()), 'none') not in ('owner', 'admin', 'moderator') then raise exception 'Only admins and moderators can post announcements'; end if;
  if char_length(trim(coalesce(p_text, ''))) not between 1 and 2000 then raise exception 'Write something first'; end if;
  select * into c from public.clubs where id = p_club;
  if c.book_id is null then raise exception 'Pick the club''s book first'; end if;
  insert into public.club_posts (club_id, user_id, book_id, text, pinned, announcement)
  values (p_club, auth.uid(), c.book_id, trim(p_text), true, true)
  returning id into new_id;
  return new_id;
end; $$;

create or replace function public.club_post_set_position()
returns trigger language plpgsql security definer set search_path = '' as $$
declare ub public.user_books;
begin
  if new.announcement then
    new.at_page := 0;  -- open to everyone
    new.at_percent := null;
    return new;
  end if;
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

-- Likes and comments on club posts. A comment remembers where its writer was,
-- and stays locked (its words never sent) for anyone who hasn't got there.
create table public.club_post_likes (
  post_id    uuid not null references public.club_posts (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.club_post_replies (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.club_posts (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text       text not null check (char_length(text) between 1 and 1000),
  at_page    integer,
  at_percent numeric(5, 2),
  created_at timestamptz not null default now()
);
create index club_post_replies_post_idx on public.club_post_replies (post_id, created_at);

alter table public.club_post_likes enable row level security;
alter table public.club_post_replies enable row level security;

create function public.club_of_post(p_post uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select club_id from public.club_posts where id = p_post;
$$;

create policy "Members see likes in their clubs"
  on public.club_post_likes for select to authenticated
  using (public.is_club_member(public.club_of_post(post_id), (select auth.uid())));
create policy "Members like posts in their clubs"
  on public.club_post_likes for insert to authenticated
  with check ((select auth.uid()) = user_id and public.club_role(public.club_of_post(post_id), (select auth.uid())) <> 'none');
create policy "People take back their own likes"
  on public.club_post_likes for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Reading comments goes through club_post_comments() so locked ones never reach the phone.
create policy "People see their own comments"
  on public.club_post_replies for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Members comment in their clubs"
  on public.club_post_replies for insert to authenticated
  with check ((select auth.uid()) = user_id and public.club_role(public.club_of_post(post_id), (select auth.uid())) <> 'none');
create policy "People edit their own comments"
  on public.club_post_replies for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "People delete their own comments"
  on public.club_post_replies for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Where the commenter is in the book (never earlier than the post itself).
create function public.club_reply_set_position()
returns trigger language plpgsql security definer set search_path = '' as $$
declare p public.club_posts; ub public.user_books;
begin
  select * into p from public.club_posts where id = new.post_id;
  select * into ub from public.user_books where user_id = new.user_id and book_id = p.book_id;
  if ub.user_id is null then
    new.at_page := p.at_page; new.at_percent := p.at_percent;
  elsif ub.status = 'read' then
    new.at_page := null; new.at_percent := 100;
  elsif ub.progress_mode = 'percent' then
    new.at_page := null; new.at_percent := greatest(ub.current_percent, coalesce(p.at_percent, 0));
  else
    new.at_page := greatest(ub.current_page, coalesce(p.at_page, 0)); new.at_percent := null;
  end if;
  return new;
end; $$;
create trigger club_post_replies_set_position before insert on public.club_post_replies
  for each row execute function public.club_reply_set_position();

create function public.club_post_comments(p_post uuid)
returns table (id uuid, user_id uuid, text text, locked boolean, at_page integer, at_percent numeric, book_pages integer, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.user_id, case when o.open then r.text end, not o.open, r.at_page, r.at_percent, b.pages, r.created_at
    from public.club_post_replies r
    join public.club_posts cp on cp.id = r.post_id
    join public.books b on b.id = cp.book_id
    cross join lateral (
      select r.user_id = auth.uid() or public.has_reached(auth.uid(), cp.book_id, r.at_page, r.at_percent) as open
    ) o
   where r.post_id = p_post
     and public.is_club_member(cp.club_id, auth.uid())
     and not public.is_blocked(auth.uid(), r.user_id)
   order by r.created_at
   limit 300;
$$;

-- Moderators (and admins) can remove anyone's comment.
create function public.remove_club_comment(p_reply uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.club_post_replies;
begin
  select * into r from public.club_post_replies where id = p_reply;
  if r.id is null then return; end if;
  if r.user_id <> auth.uid() and coalesce(public.club_role(public.club_of_post(r.post_id), auth.uid()), 'none') not in ('owner', 'admin', 'moderator') then
    raise exception 'Not allowed';
  end if;
  delete from public.club_post_replies where id = p_reply;
end; $$;

-- Editing your own words (club posts and buddy read messages).
create policy "People edit their own club posts"
  on public.club_posts for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "People edit their own buddy messages"
  on public.buddy_messages for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert (post_id, user_id), delete on public.club_post_likes to authenticated;
grant select, insert (post_id, user_id, text), update (text), delete on public.club_post_replies to authenticated;
grant update (text) on public.club_posts to authenticated;
grant update (text) on public.buddy_messages to authenticated;
revoke all on public.club_post_likes, public.club_post_replies from anon;

-- Members now come back with their role.
drop function public.club_people(uuid);
create function public.club_people(p_club uuid)
returns table (user_id uuid, name text, username text, avatar_url text, joined boolean, status text, current_page integer, current_percent numeric, progress_mode text, role text)
language sql stable security definer set search_path = '' as $$
  select m.user_id, p.name, p.username, p.avatar_url, m.joined,
         case when ub.hidden and m.user_id <> auth.uid() then null else ub.status end,
         case when ub.hidden and m.user_id <> auth.uid() then null else ub.current_page end,
         case when ub.hidden and m.user_id <> auth.uid() then null else ub.current_percent end,
         ub.progress_mode,
         case when m.user_id = c.created_by then 'owner' else m.role end
    from public.club_members m
    join public.clubs c on c.id = m.club_id
    join public.profiles p on p.id = m.user_id
    left join public.user_books ub on ub.user_id = m.user_id and ub.book_id = c.book_id
   where m.club_id = p_club
     and public.is_club_member(p_club, auth.uid())
     and not public.is_blocked(auth.uid(), m.user_id)
   order by m.joined desc, m.created_at;
$$;

-- Posts now say whether they're pinned or an announcement.
drop function public.club_feed(uuid);
create function public.club_feed(p_club uuid)
returns table (
  id uuid, user_id uuid, chapter integer, text text, locked boolean,
  at_page integer, at_percent numeric, book_pages integer, created_at timestamptz,
  pinned boolean, announcement boolean, likes integer, liked boolean, replies integer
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
         cp.created_at, cp.pinned, cp.announcement,
         case when o.open then (select count(*)::int from public.club_post_likes l where l.post_id = cp.id) else 0 end,
         o.open and exists (select 1 from public.club_post_likes l where l.post_id = cp.id and l.user_id = auth.uid()),
         case when o.open then (select count(*)::int from public.club_post_replies r where r.post_id = cp.id) else 0 end
    from c
    join public.club_posts cp on cp.club_id = c.id and cp.book_id = c.book_id
    join public.books b on b.id = cp.book_id
    cross join lateral (
      select cp.announcement or cp.user_id = auth.uid() or public.has_reached(auth.uid(), cp.book_id, cp.at_page, cp.at_percent) as open
    ) o
   where not public.is_blocked(auth.uid(), cp.user_id)
   order by cp.chapter nulls first, coalesce(cp.at_percent / 100.0, cp.at_page::numeric / nullif(b.pages, 0), cp.at_page), cp.created_at;
$$;

revoke execute on function
  public.club_role(uuid, uuid), public.set_club_role(uuid, uuid, text), public.remove_club_member(uuid, uuid),
  public.pin_club_post(uuid, boolean), public.remove_club_post(uuid), public.club_announce(uuid, text),
  public.club_people(uuid), public.club_feed(uuid), public.club_of_post(uuid), public.club_post_comments(uuid), public.remove_club_comment(uuid)
  from public, anon;
grant execute on function
  public.club_role(uuid, uuid), public.set_club_role(uuid, uuid, text), public.remove_club_member(uuid, uuid),
  public.pin_club_post(uuid, boolean), public.remove_club_post(uuid), public.club_announce(uuid, text),
  public.club_people(uuid), public.club_feed(uuid), public.club_of_post(uuid), public.club_post_comments(uuid), public.remove_club_comment(uuid)
  to authenticated;

-- The demo club gets an admin (Kemi), a moderator (Adaeze) and a pinned announcement.
create or replace function public.admin_demo_create(p_books jsonb, p_password text)
returns text language plpgsql security definer set search_path = '' as $$
declare
  invite_only text;
  v_k text;
  v_b jsonb;
  bid uuid;
  lulu uuid; ada uuid; tomi uuid; kemi uuid; zara uuid; ife uuid;
  club uuid; buddy uuid;
  n_fw_quote uuid; n_fw_violet uuid; n_tt uuid; n_am uuid; n_ada_rhi uuid; n_bl uuid;
  v_email text;
begin
  perform public.require_admin();
  if char_length(coalesce(p_password, '')) < 8 then raise exception 'The password needs at least 8 characters'; end if;
  if p_books is null or jsonb_typeof(p_books) <> 'object' then raise exception 'No books'; end if;

  -- Start fresh, so tapping again moves all the dates to today.
  perform private.demo_clear();

  -- Demo logins are made here, not through sign-up, so the invite-only beta lets them through.
  select value into invite_only from private.settings where key = 'invite_only';
  update private.settings set value = 'off' where key = 'invite_only';

  /* ---------- Books: catalogue entries the admin's phone looked up ---------- */
  create temp table demo_b (k text primary key, id uuid, pages integer) on commit drop;
  for v_k, v_b in select * from jsonb_each(p_books) loop
    bid := null;
    if v_b ->> 'source' in ('openlibrary', 'google') and v_b ->> 'source_id' is not null then
      insert into public.books (source, source_id, title, author, pages, cover_url, genre, subjects, created_by)
      values (v_b ->> 'source', left(v_b ->> 'source_id', 100), left(v_b ->> 'title', 300), left(v_b ->> 'author', 200),
              (v_b ->> 'pages')::integer, v_b ->> 'cover_url', left(v_b ->> 'genre', 40),
              coalesce((select array_agg(left(x, 80)) from (select jsonb_array_elements_text(v_b -> 'subjects') x limit 30) s), '{}'), null)
      on conflict (source, source_id) do update
        set cover_url = coalesce(public.books.cover_url, excluded.cover_url),
            pages = coalesce(public.books.pages, excluded.pages),
            genre = coalesce(public.books.genre, excluded.genre)
      returning id into bid;
    else
      -- Not found in the catalogues: reuse an earlier demo copy, or add it plainly.
      select x.id into bid from public.books x where x.source = 'manual' and x.title = v_b ->> 'title' and x.created_by is null limit 1;
      if bid is null then
        insert into public.books (source, title, author, pages, genre, created_by)
        values ('manual', left(v_b ->> 'title', 300), left(v_b ->> 'author', 200), (v_b ->> 'pages')::integer, left(v_b ->> 'genre', 40), null)
        returning id into bid;
      end if;
    end if;
    insert into demo_b values (v_k, bid, coalesce((select x.pages from public.books x where x.id = bid), (v_b ->> 'pages')::integer, 300));
  end loop;
  -- Every book the demo uses must be there.
  if (select count(*) from demo_b where k in ('fw','am','fs','os','wo','ba','ja','yf','rb','bl','tt','eh','sw','ms','cb','lc','lh','hy','hm','np','sp','ek','tf','if','hp','ac')) < 26 then
    raise exception 'Some demo books are missing';
  end if;

  /* ---------- People ---------- */
  lulu := private.demo_person('lulu@example.com', 'Lulu', 'lulu', 'dog:5', p_password, 290);
  ada  := private.demo_person('adaeze.demo@example.com', 'Adaeze', 'adaeze_reads', 'dog:2', null, 400);
  tomi := private.demo_person('tomi.demo@example.com', 'Tomi', 'tomi_pages', 'dog:6', null, 350);
  kemi := private.demo_person('kemi.demo@example.com', 'Kemi', 'kemi_b', 'dog:1', null, 320);
  zara := private.demo_person('zara.demo@example.com', 'Zara', 'zara_reads', 'dog:7', null, 300);
  ife  := private.demo_person('ife.demo@example.com', 'Ife', 'ife_reads', 'dog:3', null, 20);

  update public.profiles set
    yearly_goal = 30, handwriting = 'caveat',
    favourite_books = array[(select id from demo_b where k = 'tt'), (select id from demo_b where k = 'bl'), (select id from demo_b where k = 'hy')],
    fav_tropes = array['Enemies to lovers', 'Slow burn', 'Found family', 'Diaspora'],
    fav_genres = array['Romance', 'Fantasy', 'Literary'],
    spotlights = array['african']
  where id = lulu;
  update public.profiles set yearly_goal = 40 where id in (ada, tomi, kemi, zara, ife);

  insert into public.friendships (user_id, friend_id, status, created_at) values
    (lulu, ada,  'accepted', now() - interval '200 days'),
    (kemi, lulu, 'accepted', now() - interval '180 days'),
    (lulu, tomi, 'accepted', now() - interval '120 days'),
    (zara, lulu, 'accepted', now() - interval '90 days'),
    (ada,  tomi, 'accepted', now() - interval '300 days'),
    (kemi, zara, 'accepted', now() - interval '200 days'),
    (ife,  lulu, 'pending',  now() - interval '3 hours');

  /* ---------- Shelves ---------- */
  -- Lulu: reading three, a finished pile this year with ratings, an Up next pile, one DNF.
  insert into public.user_books (user_id, book_id, status, current_page, progress_mode, current_percent, rating, started_at, finished_at, created_at)
  select lulu, d.id, s.status,
         case when s.status = 'reading' and s.mode = 'pages' then round(d.pages * s.at)::int else 0 end,
         s.mode, case when s.mode = 'percent' then s.at * 100 else 0 end,
         s.rating,
         case when s.status <> 'want' then now() - make_interval(days => s.days + 12) end,
         case when s.status = 'read' then now() - make_interval(days => s.days) end,
         now() - make_interval(days => s.days + 20)
    from (values
      ('fw', 'reading', 'pages',   0.40, null::numeric, 9),
      ('am', 'reading', 'percent', 0.46, null, 20),
      ('fs', 'reading', 'pages',   0.30, null, 4),
      ('bl', 'read', 'pages', 1, 4.5, 6),
      ('tt', 'read', 'pages', 1, 5,   24),
      ('eh', 'read', 'pages', 1, 4.5, 41),
      ('sw', 'read', 'pages', 1, 4,   60),
      ('ms', 'read', 'pages', 1, 4,   75),
      ('cb', 'read', 'pages', 1, 4,   98),
      ('lc', 'read', 'pages', 1, 3.5, 120),
      ('lh', 'read', 'pages', 1, 3.5, 140),
      ('hy', 'read', 'pages', 1, 5,   165),
      ('hm', 'read', 'pages', 1, 4,   190),
      ('np', 'read', 'pages', 1, 3,   215),
      ('sp', 'read', 'pages', 1, 4,   240),
      ('ek', 'dnf',  'pages', 0, null, 50),
      ('os', 'want', 'pages', 0, null, 2),
      ('wo', 'want', 'pages', 0, null, 8),
      ('ba', 'want', 'pages', 0, null, 30),
      ('ja', 'want', 'pages', 0, null, 14),
      ('yf', 'want', 'pages', 0, null, 45),
      ('rb', 'want', 'pages', 0, null, 70),
      ('ac', 'want', 'pages', 0, null, 100)
    ) s(k, status, mode, at, rating, days)
    join demo_b d on d.k = s.k;
  update public.user_books ub set current_page = round(d.pages * 0.5)::int
    from demo_b d where ub.user_id = lulu and ub.book_id = d.id and d.k = 'ek';

  -- Friends: what they're reading and loved (this fills "Your friends loved").
  insert into public.user_books (user_id, book_id, status, current_page, progress_mode, current_percent, rating, started_at, finished_at)
  select s.who, d.id, s.status,
         case when s.status = 'reading' then round(d.pages * s.at)::int else 0 end,
         'pages', 0, s.rating,
         now() - make_interval(days => s.days + 14),
         case when s.status = 'read' then now() - make_interval(days => s.days) end
    from (values
      (ada,  'fw', 'read', 1, 5::numeric, 30),
      (ada,  'os', 'read', 1, 5, 12),
      (ada,  'if', 'read', 1, 4.5, 25),
      (ada,  'ba', 'read', 1, 5, 80),
      (ada,  'ac', 'read', 1, 4, 150),
      (ada,  'fs', 'reading', 0.2, null, 3),
      (tomi, 'fw', 'reading', 0.75, null, 10),
      (tomi, 'ja', 'read', 1, 4.5, 20),
      (tomi, 'yf', 'read', 1, 4, 60),
      (tomi, 'am', 'read', 1, 4, 200),
      (kemi, 'am', 'read', 1, 5, 100),
      (kemi, 'wo', 'read', 1, 5, 1),
      (kemi, 'tf', 'read', 1, 5, 130),
      (kemi, 'hy', 'read', 1, 5, 160),
      (kemi, 'sw', 'read', 1, 4.5, 70),
      (kemi, 'fs', 'reading', 0.8, null, 6),
      (zara, 'fs', 'read', 1, 4.5, 15),
      (zara, 'rb', 'read', 1, 5, 40),
      (zara, 'hp', 'read', 1, 4, 90),
      (zara, 'bl', 'read', 1, 5, 110),
      (zara, 'lh', 'read', 1, 4, 140)
    ) s(who, k, status, at, rating, days)
    join demo_b d on d.k = s.k;

  /* ---------- Taste: vibes and tropes ---------- */
  insert into public.vibes (user_id, book_id, swoon, spice, laughs, tears)
  select lulu, d.id, v.sw, v.sp, v.la, v.te
    from (values ('bl', 5, 3, 5, 1), ('tt', 2, 0, 2, 5), ('eh', 4, 2, 1, 4), ('lh', 5, 4, 4, 0),
                 ('hy', 1, 0, 0, 5), ('ms', 0, 0, 4, 1), ('sw', 2, 1, 0, 5), ('cb', 2, 0, 1, 2))
         v(k, sw, sp, la, te)
    join demo_b d on d.k = v.k;
  insert into public.vibes (user_id, book_id, swoon, spice, laughs, tears)
  select ada, d.id, 5, 4, 2, 3 from demo_b d where d.k = 'fw';

  insert into public.book_tropes (book_id, trope, added_by)
  select d.id, t.trope, lulu
    from (values ('bl', 'Enemies to lovers'), ('bl', 'Grumpy and sunshine'), ('bl', 'Small town'),
                 ('fw', 'Enemies to lovers'), ('fw', 'Found family'), ('fw', 'Slow burn'),
                 ('lh', 'Fake dating'), ('fs', 'Fake dating'), ('fs', 'Small town'),
                 ('am', 'Diaspora'), ('am', 'Second chance'), ('hy', 'Family saga'), ('hy', 'Political intrigue'),
                 ('tt', 'Found family'), ('tt', 'Coming of age'), ('sw', 'Polygamy'), ('eh', 'Forbidden love'),
                 ('ac', 'Enemies to lovers'), ('cb', 'Found family'), ('ms', 'Unreliable narrator'))
         t(k, trope)
    join demo_b d on d.k = t.k
  on conflict do nothing;

  /* ---------- Notes: friends' (some locked for Lulu), and Lulu's own ---------- */
  -- Fourth Wing: Lulu is 40% in, so notes past that stay locked for her.
  insert into public.notes (user_id, book_id, page, kind, quote, text, shared, created_at)
  select s.who, d.id, greatest(1, round(d.pages * s.at)::int), s.kind, s.quote, s.txt, true, now() - make_interval(hours => s.hrs)
    from (values
      (ada,  'fw', 0.05, 'thought', null, 'The first chapter on the parapet had my heart in my throat.', 700),
      (tomi, 'fw', 0.22, 'thought', null, 'Xaden walks in and the whole room goes quiet. Okay, I see the hype.', 190),
      (ada,  'fw', 0.55, 'thought', null, 'THE END OF THIS CHAPTER. I had to put the book down and walk around.', 600),
      (tomi, 'fw', 0.68, 'thought', null, 'I did not see that coming. Messaging the group chat immediately.', 30),
      (ada,  'fw', 0.92, 'thought', null, 'I need Iron Flame right now. Right now.', 560),
      (zara, 'fs', 0.20, 'thought', null, 'Miles is a disaster and I love him.', 400),
      (zara, 'fs', 0.72, 'thought', null, 'The lake chapter. That is all I am saying.', 380),
      (zara, 'bl', 0.40, 'thought', null, 'Nora and Charlie arguing about books is my love language.', 2500),
      (kemi, 'tf', 0.25, 'quote', 'Whenever you see a toad jumping in broad daylight, then know that something is after its life.', null, 3000)
    ) s(who, k, at, kind, quote, txt, hrs)
    join demo_b d on d.k = s.k;
  insert into public.notes (user_id, book_id, page, kind, text, shared, created_at)
  select ada, d.id, greatest(1, round(d.pages * 0.33)::int), 'thought', 'Rhiannon is the best friend everyone deserves.', true, now() - interval '26 days'
    from demo_b d where d.k = 'fw'
  returning id into n_ada_rhi;

  -- Americanah is tracked by percent (an ebook), so its notes are placed by percent.
  insert into public.notes (user_id, book_id, percent, kind, quote, text, shared, created_at)
  select s.who, d.id, s.at, s.kind, s.quote, s.txt, true, now() - make_interval(hours => s.hrs)
    from (values
      (kemi, 'am', 15, 'thought', null, 'Ifemelu''s blog posts are my favourite parts. Sharp and so funny.', 2200),
      (tomi, 'am', 30, 'thought', null, 'Obinze in London is so heavy. The waiting, the papers, all of it.', 4000),
      (kemi, 'am', 62, 'quote', 'You can''t write an honest novel about race in this country.', null, 2100),
      (kemi, 'am', 88, 'thought', null, 'That ending. I have so many feelings about coming home to Lagos.', 2000)
    ) s(who, k, at, kind, quote, txt, hrs)
    join demo_b d on d.k = s.k;

  -- Lulu's own: shared quotes (some featured on her public page), thoughts, one private note.
  insert into public.notes (user_id, book_id, page, kind, quote, shared, featured, created_at)
  select lulu, d.id, greatest(1, round(d.pages * 0.08)::int), 'quote',
         'A dragon without its rider is a tragedy. A rider without their dragon is dead.', true, true, now() - interval '8 days'
    from demo_b d where d.k = 'fw' returning id into n_fw_quote;
  insert into public.notes (user_id, book_id, page, kind, text, shared, created_at)
  select lulu, d.id, greatest(1, round(d.pages * 0.30)::int), 'thought',
         'Violet''s brain is the best weapon in this whole book.', true, now() - interval '3 days'
    from demo_b d where d.k = 'fw' returning id into n_fw_violet;
  insert into public.notes (user_id, book_id, page, kind, text, shared, created_at)
  select lulu, d.id, greatest(1, round(d.pages * 0.36)::int), 'thought',
         'Look up how many dragons there are in each quadrant before book two.', false, now() - interval '1 day'
    from demo_b d where d.k = 'fw';
  insert into public.notes (user_id, book_id, page, kind, quote, shared, featured, created_at)
  select lulu, d.id, greatest(1, round(d.pages * 0.70)::int), 'quote',
         'What is a game? It''s tomorrow, and tomorrow, and tomorrow. It''s the possibility of infinite rebirth, infinite redemption.',
         true, true, now() - interval '25 days'
    from demo_b d where d.k = 'tt' returning id into n_tt;
  insert into public.notes (user_id, book_id, page, kind, quote, shared, featured, created_at)
  select lulu, d.id, greatest(1, round(d.pages * 0.55)::int), 'quote',
         'Courage is the root of change, and change is what we''re chemically designed to do.', true, true, now() - interval '121 days'
    from demo_b d where d.k = 'lc';
  insert into public.notes (user_id, book_id, page, kind, text, shared, created_at)
  select lulu, d.id, greatest(1, round(d.pages * 0.50)::int), 'thought',
         'Charlie and Nora on the phone at midnight. I am not okay.', true, now() - interval '9 days'
    from demo_b d where d.k = 'bl' returning id into n_bl;
  insert into public.notes (user_id, book_id, percent, kind, text, shared, created_at)
  select lulu, d.id, 25, 'thought', 'Reading this alongside Kemi. The hair salon chapters feel like home.', true, now() - interval '12 days'
    from demo_b d where d.k = 'am' returning id into n_am;

  /* ---------- Likes and replies ---------- */
  insert into public.likes (note_id, user_id, created_at) values
    (n_fw_quote, ada, now() - interval '2 hours'), (n_fw_quote, tomi, now() - interval '6 days'),
    (n_tt, zara, now() - interval '20 days'), (n_tt, kemi, now() - interval '22 days'),
    (n_am, kemi, now() - interval '11 days'), (n_bl, zara, now() - interval '8 days'),
    (n_ada_rhi, lulu, now() - interval '5 days');
  -- Zara hasn't started Fourth Wing, so her reply sits at the note's page (open);
  -- Adaeze has finished it, so hers stays locked until Lulu finishes too.
  insert into public.replies (note_id, user_id, text, created_at) values
    (n_fw_violet, zara, 'Okay, you have convinced me. Adding it to my list.', now() - interval '5 hours'),
    (n_fw_violet, ada, 'Just wait until you see what she does with that brain later on.', now() - interval '2 days'),
    (n_am, kemi, 'Aunty Mariama''s salon! I could smell the relaxer.', now() - interval '11 days'),
    (n_bl, zara, 'That phone call ruined me for every other book.', now() - interval '8 days');

  /* ---------- Reading sessions: a nine-day streak and a busy few weeks ---------- */
  insert into public.sessions (user_id, book_id, minutes, pages, started_at)
  select lulu, (select id from demo_b where k = case when d % 3 = 2 then 'am' when d < 6 then 'fw' else 'bl' end),
         m, round(m * 0.9)::int,
         date_trunc('day', now()) - make_interval(days => d) + interval '19 hours' + make_interval(mins => (d * 7) % 50)
    from (select d, 15 + (d * 13) % 45 as m from generate_series(1, 8) d
          union all select d, 20 + (d * 11) % 40 from generate_series(10, 60) d where d % 4 <> 0) x;
  -- Today: one earlier on, so the streak and the 7-day chart include today.
  insert into public.sessions (user_id, book_id, minutes, pages, started_at)
  select lulu, id, 32, 28, least(now() - interval '1 hour', date_trunc('day', now()) + interval '8 hours') from demo_b where k = 'fw';
  insert into public.sessions (user_id, book_id, minutes, pages, started_at)
  select who, (select id from demo_b where k = bk), 40, 35, now() - make_interval(days => d)
    from (values (ada, 'fs', 1), (tomi, 'fw', 1), (kemi, 'fs', 2), (zara, 'rb', 3)) s(who, bk, d);

  /* ---------- Reading together: a buddy read and a book club ---------- */
  insert into public.buddy_reads (book_id, created_by, starts_on, weeks, created_at)
  select id, ada, current_date - 10, 4, now() - interval '12 days' from demo_b where k = 'fw'
  returning id into buddy;
  insert into public.buddy_members (buddy_id, user_id, joined) values (buddy, ada, true), (buddy, lulu, true), (buddy, tomi, true);
  -- A chat, each message placed where its writer was then (Tomi's latest is past Lulu, so it's locked for her).
  insert into public.buddy_messages (buddy_id, user_id, chapter, text, created_at) values
    (buddy, ada,  null, 'Welcome to our Fourth Wing read! About a quarter a week, no rushing.', now() - interval '10 days'),
    (buddy, tomi, 3,    'I already have so many questions about the Codex.', now() - interval '9 days'),
    (buddy, lulu, 2,    'Just met Violet. I love her already.', now() - interval '8 days'),
    (buddy, ada,  12,   'Tell me when you reach the Threshing. I need to know what you think.', now() - interval '6 days'),
    (buddy, tomi, 26,   'The end of this chapter. I need to talk about it with someone right now.', now() - interval '1 day'),
    (buddy, lulu, null, 'On my way! Reading more tonight.', now() - interval '3 hours');
  update public.buddy_messages m set at_page = greatest(1, round(d.pages * x.at)::int), at_percent = null
    from (values ('Welcome%', 0.01), ('I already%', 0.08), ('Just met%', 0.06), ('Tell me%', 0.25), ('The end of this%', 0.7), ('On my way%', 0.4)) x(t, at),
         demo_b d
   where m.buddy_id = buddy and m.text like x.t and d.k = 'fw';

  insert into public.clubs (name, created_by, book_id, invite_code, created_at)
  select 'Soft Sunday Readers', zara, id, left(md5(gen_random_uuid()::text), 16), now() - interval '20 days' from demo_b where k = 'fs'
  returning id into club;
  insert into public.club_members (club_id, user_id, joined) values (club, zara, true), (club, lulu, true), (club, ada, true), (club, kemi, true);
  -- Each post is placed where its writer was, so Kemi's later chapter stays locked for Lulu.
  insert into public.club_posts (club_id, user_id, book_id, chapter, text, created_at)
  select club, s.who, (select id from demo_b where k = 'fs'), s.ch, s.txt, now() - make_interval(hours => s.hrs)
    from (values
      (zara, 1, 'Welcome in! Funny Story for October. Post by chapter so nobody gets spoiled.', 470),
      (ada,  2, 'Daphne writing her own story hour books for the library is so sweet.', 300),
      (lulu, 3, 'The way Miles shows up with snacks. I see what you all mean now.', 50),
      (kemi, 18, 'This chapter changed everything for me. Tell me when you get here.', 20),
      (zara, null, 'Who is reading this weekend? I have tea and a blanket ready.', 30),
      (ada,  null, 'Me! Saturday morning is reading time.', 28)
    ) s(who, ch, txt, hrs);
  -- Each post sits where its writer was when they wrote it (Zara has finished
  -- the book now, but her welcome was written at the start).
  update public.club_posts p set at_page = round(d.pages * x.at)::int, at_percent = null
    from (values ('Welcome in%', 0.0), ('Daphne%', 0.12), ('The way Miles%', 0.28), ('This chapter changed%', 0.8),
                 ('Who is reading%', 0.05), ('Me! Saturday%', 0.2)) x(t, at),
         demo_b d
   where p.club_id = club and p.text like x.t and d.k = 'fs';
  -- Roles, and a pinned announcement from the club's starter.
  update public.club_members set role = 'admin' where club_id = club and user_id = kemi;
  update public.club_members set role = 'moderator' where club_id = club and user_id = ada;
  insert into public.club_posts (club_id, user_id, book_id, text, pinned, announcement, created_at)
  select club, zara, id, 'We meet on video this Sunday at 7pm to talk about the first half. Bring snacks!', true, true, now() - interval '2 days'
    from demo_b where k = 'fs';
  -- Likes and comments in the club (Kemi is further ahead, so her comment stays locked for Lulu).
  insert into public.club_post_likes (post_id, user_id)
  select p.id, x from public.club_posts p, unnest(array[ada, kemi, lulu]) x where p.club_id = club and p.text like 'Who is reading%';
  insert into public.club_post_likes (post_id, user_id)
  select p.id, x from public.club_posts p, unnest(array[lulu, ada]) x where p.club_id = club and p.text like 'Welcome in%';
  insert into public.club_post_likes (post_id, user_id)
  select p.id, x from public.club_posts p, unnest(array[zara, kemi]) x where p.club_id = club and p.text like 'The way Miles%';
  insert into public.club_post_replies (post_id, user_id, text, created_at)
  select p.id, ada, 'Same! See you all on Sunday.', now() - interval '27 hours' from public.club_posts p where p.club_id = club and p.text like 'Who is reading%';
  insert into public.club_post_replies (post_id, user_id, text, created_at)
  select p.id, kemi, 'Wait until you get to the wedding chapter. That is all.', now() - interval '20 hours' from public.club_posts p where p.club_id = club and p.text like 'The way Miles%';

  insert into public.read_invites (from_user, to_user, book_id, created_at)
  select kemi, lulu, id, now() - interval '20 hours' from demo_b where k = 'wo';

  /* ---------- The bell: rebuilt with natural times (the triggers above all said "now") ---------- */
  delete from public.activity where user_id in (lulu, ada, tomi, kemi, zara, ife);
  insert into public.activity (user_id, actor_id, kind, book_id, note_id, buddy_id, club_id, created_at, read_at) values
    (lulu, ada,  'like',           (select id from demo_b where k = 'fw'), n_fw_quote, null, null, now() - interval '2 hours', null),
    (lulu, ife,  'friend_request', null, null, null, null, now() - interval '3 hours', null),
    (lulu, zara, 'reply',          (select id from demo_b where k = 'fw'), n_fw_violet, null, null, now() - interval '5 hours', null),
    (lulu, kemi, 'invite',         (select id from demo_b where k = 'wo'), null, null, null, now() - interval '20 hours', null),
    (lulu, kemi, 'finished',       (select id from demo_b where k = 'wo'), null, null, null, now() - interval '1 day', now() - interval '20 hours'),
    (lulu, ada,  'reply',          (select id from demo_b where k = 'fw'), n_fw_violet, null, null, now() - interval '2 days', now() - interval '1 day'),
    (lulu, ada,  'finished',       (select id from demo_b where k = 'os'), null, null, null, now() - interval '12 days', now() - interval '11 days'),
    (lulu, ada,  'buddy_invite',   (select id from demo_b where k = 'fw'), null, buddy, null, now() - interval '12 days', now() - interval '11 days'),
    (lulu, zara, 'club_invite',    (select id from demo_b where k = 'fs'), null, null, club, now() - interval '20 days', now() - interval '19 days');

  -- Back to how the beta was.
  update private.settings set value = invite_only where key = 'invite_only' and invite_only is not null;

  select u.email into v_email from auth.users u where u.id = lulu;
  return v_email;
end; $$;

commit;
