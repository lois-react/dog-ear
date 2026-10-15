-- Pagecove: reader upgrade, Phase 3 (dog-ear a page).
-- Paste all of this into Supabase > SQL Editor > New query and press Run, once.
begin;


create table public.dog_ears (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  book_id    uuid not null references public.books(id) on delete cascade,
  cfi        text not null check (char_length(cfi) <= 2000),
  percent    numeric(5,2) check (percent is null or percent between 0 and 100),
  chapter    text check (chapter is null or char_length(chapter) <= 200),
  excerpt    text check (excerpt is null or char_length(excerpt) <= 300),
  created_at timestamptz not null default now(),
  unique (user_id, book_id, cfi)
);

create index dog_ears_user_book_idx on public.dog_ears (user_id, book_id);

alter table public.dog_ears enable row level security;

create policy "See your own dog-ears" on public.dog_ears
  for select to authenticated using (user_id = (select auth.uid()));
create policy "Fold your own pages" on public.dog_ears
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Unfold your own pages" on public.dog_ears
  for delete to authenticated using (user_id = (select auth.uid()));

grant select, insert, delete on public.dog_ears to authenticated;

commit;
