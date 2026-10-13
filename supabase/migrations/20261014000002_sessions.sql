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
