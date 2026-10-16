-- Pagecove: ebooks saved to your account (3 per person, free-plan safe).
-- Paste all of this into Supabase > SQL Editor > New query and press Run, once.
begin;

-- Ebook files saved to your account, so they follow you to a new phone or
-- survive clearing the browser. Free-plan friendly, so it can never cost money:
--   - up to 3 books per person (remove one to add another),
--   - up to 25 MB per book (bigger files stay on the device, like before),
--   - a safety stop when all stored files (covers and voice notes included)
--     reach 900 MB of the free 1 GB: new books then stay on the device only.
-- Files are private: only their owner can read them.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ebooks', 'ebooks', false, 26214400, array['application/epub+zip', 'application/pdf', 'application/octet-stream'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create table public.ebook_files (
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  book_id    uuid not null references public.books (id) on delete cascade,
  kind       text not null check (kind in ('epub', 'pdf')),
  name       text not null check (char_length(name) between 1 and 300),
  size       bigint not null check (size between 1 and 26214400),
  path       text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, book_id),
  check (path = user_id::text || '/' || book_id::text || '.' || kind)
);

alter table public.ebook_files enable row level security;

create policy "People see their own saved ebooks"
  on public.ebook_files for select to authenticated using ((select auth.uid()) = user_id);
create policy "People save their own ebooks"
  on public.ebook_files for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "People remove their own saved ebooks"
  on public.ebook_files for delete to authenticated using ((select auth.uid()) = user_id);

-- The limits, checked in the database so the app can't get round them.
create function public.ebook_files_limits()
returns trigger language plpgsql security definer set search_path = '' as $$
declare used bigint;
begin
  if (select count(*) from public.ebook_files where user_id = new.user_id and book_id <> new.book_id) >= 3 then
    raise exception 'ebook_limit: you can keep 3 books in your account';
  end if;
  select coalesce(sum((metadata ->> 'size')::bigint), 0) into used from storage.objects;
  if used + new.size > 900 * 1024 * 1024 then
    raise exception 'ebook_storage_full';
  end if;
  return new;
end; $$;
create trigger ebook_files_limits before insert on public.ebook_files
  for each row execute function public.ebook_files_limits();

-- The files themselves: only in your own folder, and only once a slot is reserved above.
create policy "People read their own ebook files"
  on storage.objects for select to authenticated
  using (bucket_id = 'ebooks' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "People upload their own ebook files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'ebooks' and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (select 1 from public.ebook_files f where f.user_id = (select auth.uid()) and f.path = objects.name)
  );
create policy "People replace their own ebook files"
  on storage.objects for update to authenticated
  using (bucket_id = 'ebooks' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'ebooks' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "People delete their own ebook files"
  on storage.objects for delete to authenticated
  using (bucket_id = 'ebooks' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Admin: how much of the free storage is used.
create function public.admin_storage()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return jsonb_build_object(
    'used', (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects),
    'ebooks', (select coalesce(sum(size), 0) from public.ebook_files),
    'files', (select count(*) from public.ebook_files),
    'people', (select count(distinct user_id) from public.ebook_files),
    'limit', 1024 * 1024 * 1024,
    'stop', 900 * 1024 * 1024
  );
end; $$;

grant select, insert (book_id, kind, name, size, path), delete on public.ebook_files to authenticated;
revoke all on public.ebook_files from anon;
revoke execute on function public.admin_storage(), public.ebook_files_limits() from public, anon;
grant execute on function public.admin_storage() to authenticated;

commit;
