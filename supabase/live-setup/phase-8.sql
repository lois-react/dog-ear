-- Dog-ear: database step for Phase 8 (first-run setup and spotlights).
-- Paste all of this into Supabase > SQL Editor > New query, then press Run, once.

-- Phase 8: first-run setup and the spotlight.
--
-- New people pick up to 3 favourite books, favourite tropes, favourite genres
-- and any spotlights they'd like (for example "African writers & stories").
-- Discover only shows spotlights each person chose themselves.

alter table public.profiles
  add column favourite_books uuid[] not null default '{}' check (cardinality(favourite_books) <= 3),
  add column fav_tropes      text[] not null default '{}' check (cardinality(fav_tropes) <= 20),
  add column fav_genres      text[] not null default '{}' check (cardinality(fav_genres) <= 20),
  add column spotlights      text[] not null default '{}' check (cardinality(spotlights) <= 12),
  add column onboarded       boolean not null default false;

grant select (favourite_books, fav_tropes, fav_genres, spotlights, onboarded) on public.profiles to authenticated;
grant update (favourite_books, fav_tropes, fav_genres, spotlights, onboarded) on public.profiles to authenticated;

-- Subjects from the catalogues (places, themes), used to match spotlights.
alter table public.books
  add column subjects text[] not null default '{}' check (cardinality(subjects) <= 30);

-- Books matching a spotlight: catalogue subjects, readers' tropes, or genre.
-- p_words are lowercase words to look for, e.g. '{nigeria,ghana,africa}'.
create function public.spotlight_books(p_words text[], p_genre text default null)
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
    select book_id, count(*)::int as n, avg(swoon) as swoon, avg(spice) as spice, avg(laughs) as laughs, avg(tears) as tears
      from public.vibes group by book_id
  )
  select b.id, b.source, b.source_id, b.title, b.author, b.pages, b.cover_url, b.genre, b.created_by,
         coalesce(v.n, 0), round(v.swoon, 1), round(v.spice, 1), round(v.laughs, 1), round(v.tears, 1)
    from public.books b
    left join v on v.book_id = b.id
   where cardinality(p_words) <= 40
     and not exists (
       select 1 from public.user_books ub where ub.book_id = b.id and ub.user_id = auth.uid() and ub.status = 'read'
     )
     and (
       (p_genre is not null and b.genre = p_genre)
       or exists (select 1 from unnest(b.subjects) s, unnest(p_words) w where lower(s) like '%' || w || '%')
       or exists (
         select 1 from public.book_tropes t, unnest(p_words) w
          where t.book_id = b.id and lower(t.trope) like '%' || w || '%'
       )
     )
   order by coalesce(v.n, 0) desc, b.created_at desc
   limit 20;
$$;

-- "Picked for you": books sharing your favourite tropes or genres, or the
-- genres of your favourite books. Not ones already on your shelf.
create function public.for_you()
returns table (
  id uuid, source text, source_id text, title text, author text, pages integer, cover_url text, genre text, created_by uuid,
  readers integer, swoon numeric, spice numeric, laughs numeric, tears numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select p.fav_tropes, p.fav_genres,
           array(select fb.genre from public.books fb where fb.id = any(p.favourite_books) and fb.genre is not null) as fav_book_genres,
           p.favourite_books
      from public.profiles p where p.id = auth.uid()
  ),
  v as (
    select book_id, count(*)::int as n, avg(swoon) as swoon, avg(spice) as spice, avg(laughs) as laughs, avg(tears) as tears
      from public.vibes group by book_id
  )
  select b.id, b.source, b.source_id, b.title, b.author, b.pages, b.cover_url, b.genre, b.created_by,
         coalesce(v.n, 0), round(v.swoon, 1), round(v.spice, 1), round(v.laughs, 1), round(v.tears, 1)
    from public.books b
    cross join me
    left join v on v.book_id = b.id
   where not exists (select 1 from public.user_books ub where ub.book_id = b.id and ub.user_id = auth.uid())
     and not (b.id = any(me.favourite_books))
     and (
       b.genre = any(me.fav_genres)
       or b.genre = any(me.fav_book_genres)
       or exists (
         select 1 from public.book_tropes t
          where t.book_id = b.id and lower(t.trope) in (select lower(x) from unnest(me.fav_tropes) x)
       )
     )
   order by
     (select count(*) from public.book_tropes t where t.book_id = b.id and lower(t.trope) in (select lower(x) from unnest(me.fav_tropes) x)) desc,
     coalesce(v.n, 0) desc,
     b.created_at desc
   limit 20;
$$;

revoke execute on function public.spotlight_books(text[], text), public.for_you() from public, anon;
grant execute on function public.spotlight_books(text[], text), public.for_you() to authenticated;
