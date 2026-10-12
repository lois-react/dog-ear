-- Phase 1: profiles and avatar storage.
-- Each signed-in person gets exactly one profile row, created automatically
-- when they first sign in. Everyone signed in can read profiles (needed to
-- find friends by username later); only you can change your own.

create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  name        text not null default '' check (char_length(name) <= 60),
  username    text unique check (username ~ '^[a-z0-9_]{3,20}$'),
  avatar_url  text check (avatar_url is null or char_length(avatar_url) <= 500),
  yearly_goal integer not null default 24 check (yearly_goal between 1 and 999),
  theme       text not null default 'system' check (theme in ('system', 'light', 'dark')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on column public.profiles.username is 'Lowercase letters, numbers and underscores, 3 to 20 characters. Null until the person finishes the welcome step.';

alter table public.profiles enable row level security;

create policy "Signed-in people can read profiles"
  on public.profiles for select
  to authenticated
  using (true);

create policy "People can update their own profile"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Rows are normally created by the trigger below. This lets the app repair a
-- missing row for yourself, and only yourself.
create policy "People can create their own profile"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Create a profile when someone signs up. Google sign-ups bring a name and photo.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name, avatar_url)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 60),
    left(new.raw_user_meta_data ->> 'avatar_url', 500)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Profile photos: public to view, but you can only upload into your own folder
-- (avatars/<your user id>/...). Max 2 MB, images only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp']);

create policy "People can upload their own avatar"
  on storage.objects for insert
  to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "People can see their own avatar files"
  on storage.objects for select
  to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "People can replace their own avatar"
  on storage.objects for update
  to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "People can delete their own avatar"
  on storage.objects for delete
  to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
