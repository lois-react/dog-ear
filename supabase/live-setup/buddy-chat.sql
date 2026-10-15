-- Pagecove: chat in buddy reads (spoiler-safe).
-- Paste all of this into Supabase > SQL Editor > New query and press Run, once.
-- Run demo-account.sql first if you haven't.
begin;

-- Buddy read chat. Each message remembers where its writer was in the book,
-- and stays locked (no words sent to the phone) for anyone who hasn't got
-- there yet, like notes and club posts.

create table public.buddy_messages (
  id         uuid primary key default gen_random_uuid(),
  buddy_id   uuid not null references public.buddy_reads (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text       text not null check (char_length(text) between 1 and 1000),
  at_page    integer,
  at_percent numeric(5, 2),
  created_at timestamptz not null default now()
);

create index buddy_messages_buddy_idx on public.buddy_messages (buddy_id, created_at);

alter table public.buddy_messages enable row level security;

-- Reading goes through buddy_chat() so locked messages never reach the phone.
create policy "People see their own buddy messages"
  on public.buddy_messages for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Members write in their buddy read"
  on public.buddy_messages for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.buddy_members m where m.buddy_id = buddy_messages.buddy_id and m.user_id = (select auth.uid()) and m.joined)
  );

create policy "People delete their own buddy messages"
  on public.buddy_messages for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Where the writer is in the book right now.
create function public.buddy_message_set_position()
returns trigger language plpgsql security definer set search_path = '' as $$
declare ub public.user_books;
begin
  select u.* into ub from public.user_books u join public.buddy_reads br on br.book_id = u.book_id
   where br.id = new.buddy_id and u.user_id = new.user_id;
  if ub.user_id is null then
    new.at_page := 0;  -- not started: nothing to give away
    new.at_percent := null;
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

create trigger buddy_messages_set_position before insert on public.buddy_messages
  for each row execute function public.buddy_message_set_position();

-- The chat, oldest first. Locked messages come back without their words.
create function public.buddy_chat(p_buddy uuid)
returns table (id uuid, user_id uuid, text text, locked boolean, at_page integer, at_percent numeric, book_pages integer, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select m.id, m.user_id,
         case when o.open then m.text end,
         not o.open,
         m.at_page, m.at_percent, b.pages, m.created_at
    from public.buddy_reads br
    join public.buddy_messages m on m.buddy_id = br.id
    join public.books b on b.id = br.book_id
    cross join lateral (
      select m.user_id = auth.uid() or public.has_reached(auth.uid(), br.book_id, m.at_page, m.at_percent) as open
    ) o
   where br.id = p_buddy
     and exists (select 1 from public.buddy_members x where x.buddy_id = p_buddy and x.user_id = auth.uid() and x.joined)
     and not public.is_blocked(auth.uid(), m.user_id)
   order by m.created_at
   limit 500;
$$;

grant select, insert (buddy_id, user_id, text), delete on public.buddy_messages to authenticated;
revoke all on public.buddy_messages from anon;
revoke execute on function public.buddy_chat(uuid) from public, anon;
grant execute on function public.buddy_chat(uuid) to authenticated;

-- The demo account gets a buddy read chat too (same as before, plus the chat).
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
  insert into public.buddy_messages (buddy_id, user_id, text, created_at) values
    (buddy, ada,  'Welcome to our Fourth Wing read! About a quarter a week, no rushing.', now() - interval '10 days'),
    (buddy, tomi, 'I already have so many questions about the Codex.', now() - interval '9 days'),
    (buddy, lulu, 'Just met Violet. I love her already.', now() - interval '8 days'),
    (buddy, ada,  'Tell me when you reach the Threshing. I need to know what you think.', now() - interval '6 days'),
    (buddy, tomi, 'The end of this chapter. I need to talk about it with someone right now.', now() - interval '1 day'),
    (buddy, lulu, 'On my way! Reading more tonight.', now() - interval '3 hours');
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
      (kemi, 18, 'This chapter changed everything for me. Tell me when you get here.', 20)
    ) s(who, ch, txt, hrs);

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
