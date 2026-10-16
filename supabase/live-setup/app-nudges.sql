-- Pagecove: reading nudges from the app itself (up to 3 a week per person).
-- Paste all of this into Supabase > SQL Editor > New query and press Run, once.
begin;

-- Nudges from Pagecove itself (not from friends): a short, useful note about
-- your own reading, sent once a day at most and no more than 3 times a week.
-- They land in the bell and, if notifications are on, as a push. Each one is
-- built from your own shelf, so it's never generic:
--   - your streak ends tonight,
--   - a friend's note is just ahead of you (spoiler safe: who and how far, never what),
--   - only a few pages left in a book,
--   - your month in books (on the 1st),
--   - a year ago today you finished a book,
--   - a friend just started a book on your Up next,
--   - you're ahead of your yearly goal (mid-month),
--   - a book you put down a while ago is waiting.
-- Anyone can turn them off in Settings. Free: pg_cron runs it inside Supabase.

alter table public.profiles add column app_nudges boolean not null default true;
grant select (app_nudges), update (app_nudges) on public.profiles to authenticated;

alter table public.activity add column link text;   -- where a nudge opens
alter table public.activity add column nudge text;  -- which nudge it was, so it isn't repeated

alter table public.activity drop constraint activity_kind_check;
alter table public.activity add constraint activity_kind_check check (kind in (
  'like', 'reply', 'friend_request', 'friend_accepted', 'invite', 'started', 'finished',
  'buddy_invite', 'club_invite', 'checkpoint',
  'club_like', 'club_comment', 'club_announcement', 'buddy_message', 'buddy_like', 'buddy_comment',
  'nudge'
));

-- Everything worth saying to one person today, most interesting first.
-- Days are counted in Lagos time for now (the app's home); the job runs at
-- 17:00 UTC, early evening there.
create function public.nudge_candidates(p_user uuid)
returns table (priority integer, key text, msg text, book_id uuid, link text)
language sql stable security definer set search_path = '' as $$
  with today as (select (now() at time zone 'Africa/Lagos')::date as d),
  read_days as (
    select distinct (s.started_at at time zone 'Africa/Lagos')::date as d
      from public.sessions s
     where s.user_id = p_user and s.started_at > now() - interval '400 days'
  ),
  streak as (
    select count(*)::int as n
      from (select r.d, row_number() over (order by r.d desc) as rn from read_days r, today t where r.d < t.d) x, today t
     where x.d = t.d - x.rn::int
  ),
  mine as (
    select ub.*, b.title, b.pages as total,
           coalesce(case when ub.progress_mode = 'percent' then ub.current_percent / 100.0 end,
                    ub.current_page::numeric / nullif(b.pages, 0)) as at
      from public.user_books ub join public.books b on b.id = ub.book_id
     where ub.user_id = p_user
  ),
  last_month as (
    select coalesce(sum(s.minutes), 0)::int as minutes, count(distinct s.book_id)::int as books
      from public.sessions s, today t
     where s.user_id = p_user
       and (s.started_at at time zone 'Africa/Lagos')::date >= (date_trunc('month', t.d) - interval '1 month')::date
       and (s.started_at at time zone 'Africa/Lagos')::date < date_trunc('month', t.d)::date
  )

  -- Your streak ends tonight.
  select 5, 'streak:' || t.d, 'Your ' || st.n || '-day reading streak ends tonight. Ten minutes keeps it going.', null::uuid, '/'
    from streak st, today t
   where st.n >= 3 and not exists (select 1 from read_days r where r.d = t.d)

  union all
  -- Your month in books, on the 1st.
  select 1, 'recap:' || to_char(t.d, 'YYYY-MM'),
         'Your ' || trim(to_char(t.d - 1, 'Month')) || ' in books: '
           || case when lm.minutes >= 60 then (lm.minutes / 60) || ' h ' || (lm.minutes % 60) || ' min' else lm.minutes || ' min' end
           || ' with ' || lm.books || case when lm.books = 1 then ' book' else ' books' end || '. Take a look.',
         null, '/you/goals'
    from last_month lm, today t
   where extract(day from t.d) = 1 and lm.minutes > 0

  union all
  -- A friend's note just ahead of you. Only who and how far, never what it says.
  (select 10, 'ahead:' || n.id,
          coalesce(nullif(p.name, ''), p.username, 'A friend') || ' left a note '
            || case when m.progress_mode = 'pages' and n.percent is null and n.page > m.current_page
                    then (n.page - m.current_page) || case when n.page - m.current_page = 1 then ' page' else ' pages' end || ' ahead'
                    else 'just ahead of you' end
            || ' in ' || m.title || '. Read on to unlock it.',
          m.book_id, null
     from mine m
     join public.notes n on n.book_id = m.book_id and n.user_id <> p_user
     join public.profiles p on p.id = n.user_id
    where m.status = 'reading'
      and public.note_is_visible(n.id, p_user)
      and not public.has_reached(p_user, m.book_id, n.page, n.percent)
      and coalesce(n.percent / 100.0, n.page::numeric / nullif(m.total, 0)) - m.at <= 0.08
    order by coalesce(n.percent / 100.0, n.page::numeric / nullif(m.total, 0))
    limit 1)

  union all
  -- Nearly finished.
  (select 20, 'almost:' || m.book_id,
          case when m.progress_mode = 'pages'
               then 'Only ' || (m.total - m.current_page) || case when m.total - m.current_page = 1 then ' page' else ' pages' end || ' left in ' || m.title || '. Finish it tonight?'
               else 'You''re ' || round(m.current_percent) || '% through ' || m.title || '. The ending is close.' end,
          m.book_id, null
     from mine m
    where m.status = 'reading' and m.updated_at > now() - interval '30 days'
      and ((m.progress_mode = 'pages' and m.current_page > 0 and m.total - m.current_page between 1 and 30)
        or (m.progress_mode = 'percent' and m.current_percent between 90 and 99.9))
    limit 1)

  union all
  -- A year ago today.
  (select 30, 'year:' || m.book_id || ':' || extract(year from t.d), 'A year ago today you finished ' || m.title || '.', m.book_id, null
     from mine m, today t
    where m.status = 'read' and (m.finished_at at time zone 'Africa/Lagos')::date = (t.d - interval '1 year')::date
    limit 1)

  union all
  -- A friend just started a book on your Up next.
  (select 35, 'together:' || m.book_id,
          coalesce(nullif(p.name, ''), p.username, 'A friend') || ' just started ' || m.title || ', which is on your Up next. Read it together?',
          m.book_id, null
     from mine m
     join public.user_books f on f.book_id = m.book_id and f.user_id <> p_user
     join public.profiles p on p.id = f.user_id
    where m.status = 'want' and f.status = 'reading' and not f.hidden
      and f.started_at > now() - interval '3 days'
      and public.are_friends(p_user, f.user_id)
    limit 1)

  union all
  -- Ahead of your yearly goal, said mid-month (never a telling-off when behind).
  select 40, 'goal:' || to_char(t.d, 'YYYY-MM'),
         'You''re ' || g.ahead || case when g.ahead = 1 then ' book' else ' books' end || ' ahead of your ' || extract(year from t.d) || ' goal. Lovely pace.',
         null, '/you/goals'
    from today t,
         lateral (
           select floor((select count(*) from mine m where m.status = 'read' and extract(year from m.finished_at) = extract(year from t.d))
                        - pr.yearly_goal * extract(doy from t.d) / 365.0)::int as ahead
             from public.profiles pr where pr.id = p_user and pr.yearly_goal > 0
         ) g
   where extract(day from t.d) = 15 and g.ahead >= 1

  union all
  -- A book you put down a while ago.
  (select 50, 'back:' || m.book_id,
          m.title || ' is waiting for you'
            || case when m.progress_mode = 'pages' and m.current_page > 0 then ' on page ' || m.current_page else '' end
            || '. Pick up where you left off?',
          m.book_id, null
     from mine m
    where m.status = 'reading' and m.current_page + m.current_percent > 0
      and m.updated_at between now() - interval '45 days' and now() - interval '7 days'
      and not exists (select 1 from public.sessions s where s.user_id = p_user and s.started_at > now() - interval '7 days')
    order by m.updated_at desc
    limit 1)
$$;

-- Sends today's nudges: at most one a day and three a week per person, and the
-- same nudge never twice in a month. p_user/p_force let an admin try it on themselves.
create function public.app_nudges(p_user uuid default null, p_force boolean default false)
returns integer language plpgsql security definer set search_path = '' as $$
declare u record; c record; sent integer := 0;
begin
  for u in
    select p.id from public.profiles p
     where p.app_nudges and (p_user is null or p.id = p_user)
       and exists (select 1 from public.user_books ub where ub.user_id = p.id)
  loop
    if not p_force and (
      exists (select 1 from public.activity a where a.user_id = u.id and a.kind = 'nudge' and a.created_at > now() - interval '20 hours')
      or (select count(*) from public.activity a where a.user_id = u.id and a.kind = 'nudge' and a.created_at > now() - interval '7 days') >= 3
    ) then continue; end if;
    for c in select * from public.nudge_candidates(u.id) order by priority loop
      if not exists (select 1 from public.activity a where a.user_id = u.id and a.kind = 'nudge' and a.nudge = c.key and a.created_at > now() - interval '30 days') then
        insert into public.activity (user_id, actor_id, kind, book_id, detail, link, nudge)
        values (u.id, u.id, 'nudge', c.book_id, c.msg, c.link, c.key);
        sent := sent + 1;
        exit;
      end if;
    end loop;
  end loop;
  return sent;
end; $$;

-- Admin page: "Send me a nudge now", to see what one looks like.
create function public.admin_nudge_me()
returns integer language plpgsql security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return public.app_nudges((select auth.uid()), true);
end; $$;

revoke execute on function public.nudge_candidates(uuid), public.app_nudges(uuid, boolean), public.admin_nudge_me() from public, anon, authenticated;
grant execute on function public.admin_nudge_me() to authenticated;

-- The push for a nudge says what the nudge says, and opens where it points.
create or replace function public.activity_push()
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
    when 'club_like' then who || ' liked your post in ' || coalesce(club, 'your book club')
    when 'club_comment' then who || ' commented on your post in ' || coalesce(club, 'your book club')
    when 'club_announcement' then who || ' posted an announcement in ' || coalesce(club, 'your book club')
    when 'buddy_message' then who || ' wrote in your buddy read of ' || title
    when 'buddy_like' then who || ' liked your message in the buddy read of ' || title
    when 'buddy_comment' then who || ' commented on your message in the buddy read of ' || title
    when 'nudge' then new.detail
  end;
  link := case
    when new.link is not null then new.link
    when new.buddy_id is not null then '/buddy/' || new.buddy_id
    when new.club_id is not null then '/club/' || new.club_id
    when new.book_id is not null then '/book/' || new.book_id
    else '/'
  end;

  perform net.http_post(
    url := url,
    body := jsonb_build_object('secret', secret, 'title', 'Pagecove', 'body', msg, 'url', link, 'subscriptions', subs),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  return new;
exception when others then
  return new;  -- push is a nice-to-have; never lose the bell item over it
end; $$;

-- Every day at 17:00 UTC (6pm in Lagos).
do $$
begin
  perform cron.unschedule('pagecove-nudges') where exists (select 1 from cron.job where jobname = 'pagecove-nudges');
  perform cron.schedule('pagecove-nudges', '0 17 * * *', 'select public.app_nudges()');
exception when others then
  raise notice 'pg_cron is not available; app nudges stay off';
end $$;

commit;
