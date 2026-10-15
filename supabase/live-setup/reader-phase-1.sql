-- Pagecove: reader upgrade, Phase 1 (your exact place in an ebook, synced).
-- Paste all of this into Supabase > SQL Editor > New query and press Run, once.
begin;


create table public.reading_places (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  book_id    uuid not null references public.books(id) on delete cascade,
  cfi        text not null check (length(cfi) <= 2000),
  percent    numeric(5,2) check (percent is null or percent between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_id)
);

alter table public.reading_places enable row level security;

create policy "Read your own places" on public.reading_places
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Save your own places" on public.reading_places
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Update your own places" on public.reading_places
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "Remove your own places" on public.reading_places
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.reading_places to authenticated;

commit;
