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
