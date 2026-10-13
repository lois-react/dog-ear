-- Phase 2: books and your shelf. Run this BEFORE phases-3-to-6.sql.

-- Phase 2: books and your shelf.
--
-- books       One shared catalogue. A row is added the first time anyone opens
--             a search result or adds a book by hand, and everyone can see it.
-- user_books  Your shelf: which books you have, their status and your page.
--             Only you can see or change your own shelf for now (friends come
--             in Phase 3).

create table public.books (
  id         uuid primary key default gen_random_uuid(),
  source     text not null check (source in ('openlibrary', 'google', 'manual')),
  source_id  text check (source_id is null or char_length(source_id) <= 100),
  title      text not null check (char_length(title) between 1 and 300),
  author     text not null default '' check (char_length(author) <= 200),
  pages      integer check (pages is null or pages between 1 and 20000),
  -- Only real covers from the catalogues or Dog-ear's own cover photo storage.
  cover_url  text check (
    cover_url is null
    or cover_url ~ '^https://covers\.openlibrary\.org/'
    or cover_url ~ '^https://books\.google(usercontent)?\.com/'
    or cover_url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/covers/'
    or cover_url ~ '^http://(127\.0\.0\.1|localhost):54321/storage/v1/object/public/covers/'
  ),
  genre      text check (genre is null or char_length(genre) <= 40),
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  -- The same catalogue book is only stored once. Hand-added books have no source_id.
  unique (source, source_id)
);

alter table public.books enable row level security;

create policy "Signed-in people can see books"
  on public.books for select
  to authenticated
  using (true);

create policy "Signed-in people can add books"
  on public.books for insert
  to authenticated
  with check ((select auth.uid()) = created_by);

create policy "People can edit books they added by hand"
  on public.books for update
  to authenticated
  using ((select auth.uid()) = created_by and source = 'manual')
  with check ((select auth.uid()) = created_by and source = 'manual');

create table public.user_books (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id      uuid not null references public.books (id) on delete cascade,
  status       text not null check (status in ('reading', 'want', 'read', 'dnf')),
  current_page integer not null default 0 check (current_page between 0 and 20000),
  -- Half stars from 0.5 to 5 (used from Phase 5).
  rating       numeric(2, 1) check (rating is null or (rating between 0.5 and 5 and rating * 2 = floor(rating * 2))),
  started_at   timestamptz,
  finished_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  primary key (user_id, book_id)
);

create index user_books_book_idx on public.user_books (book_id);

alter table public.user_books enable row level security;

create policy "People can see their own shelf"
  on public.user_books for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "People can add to their own shelf"
  on public.user_books for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy "People can update their own shelf"
  on public.user_books for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "People can remove books from their own shelf"
  on public.user_books for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create trigger user_books_set_updated_at
  before update on public.user_books
  for each row execute function public.set_updated_at();

-- Catalogues sometimes don't know a book's page count. Anyone who has the book
-- on their shelf can fill it in once; after that it stays as set.
create function public.set_book_pages(p_book uuid, p_pages integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.books
     set pages = p_pages
   where id = p_book
     and pages is null
     and p_pages between 1 and 20000
     and exists (
       select 1 from public.user_books
        where book_id = p_book and user_id = (select auth.uid())
     );
$$;

-- Newer Supabase projects don't grant table access automatically.
-- Row Level Security above still decides which rows each person can touch.
grant select, insert, update on table public.books to authenticated;
grant select, insert, update, delete on table public.user_books to authenticated;
revoke all on table public.books from anon;
revoke all on table public.user_books from anon;
revoke execute on function public.set_book_pages(uuid, integer) from public, anon;
grant execute on function public.set_book_pages(uuid, integer) to authenticated;

-- Cover photos for books added by hand: public to view, but you can only
-- upload into your own folder (covers/<your user id>/...). Max 3 MB, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('covers', 'covers', true, 3145728, array['image/jpeg', 'image/png', 'image/webp']);

create policy "People can upload their own covers"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "People can see their own cover files"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "People can delete their own cover files"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
