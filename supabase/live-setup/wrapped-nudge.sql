-- Pagecove: tell people when their Wrapped is ready.
-- Paste all of this into Supabase > SQL Editor > New query and press Run, once.
begin;

-- Wrapped nudges: on 1 December (and 1 January) "Your year Wrapped is here",
-- and on the 1st after each quarter "Your Q3 Wrapped is ready", for anyone
-- who read in that time. They open the Wrapped itself. Same limits as the
-- other nudges (one a day, three a week).

create or replace function public.nudge_candidates(p_user uuid)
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

  union all
  -- A Wrapped is ready: the year on 1 December and 1 January, a quarter on the 1st after it ends.
  select 0, 'wrapped:' || w.key,
         case when w.key like '%-q%' then 'Your Q' || right(w.key, 1) || ' ' || left(w.key, 4) || ' Wrapped is ready. Your books, your hours, your reading personality.'
              else 'Your ' || w.key || ' Wrapped is here. Come and see your year in books.' end,
         null, '/wrapped/' || w.key
    from today t,
         lateral (
           select case
             when extract(month from t.d) = 12 then extract(year from t.d)::text
             when extract(month from t.d) = 1 then (extract(year from t.d) - 1)::text
             else extract(year from t.d)::text || '-q' || ((extract(month from t.d)::int - 1) / 3)::text
           end as key,
           case when extract(month from t.d) = 12 then date_trunc('year', t.d)::date
                when extract(month from t.d) = 1 then (date_trunc('year', t.d) - interval '1 year')::date
                else (date_trunc('month', t.d) - interval '3 months')::date end as since,
           case when extract(month from t.d) = 12 then t.d
                else date_trunc('month', t.d)::date end as until
         ) w
   where extract(day from t.d) = 1 and extract(month from t.d) in (1, 4, 7, 10, 12)
     and (exists (select 1 from public.sessions s where s.user_id = p_user and s.started_at >= w.since and s.started_at < w.until)
       or exists (select 1 from mine m where m.status = 'read' and m.finished_at >= w.since and m.finished_at < w.until))
$$;

commit;
