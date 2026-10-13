-- Phase 6: the activity bell.
-- Rows are written automatically by the database when something happens to
-- you: a like or reply on your note, a friend request or acceptance, a Read
-- together invite, or a friend starting or finishing a book. Each person only
-- ever sees their own activity. No note or reply text is copied in here, so
-- the bell can never spoil anything.

create table public.activity (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,  -- who it's for
  actor_id   uuid not null references auth.users (id) on delete cascade,  -- who did it
  kind       text not null check (kind in ('like', 'reply', 'friend_request', 'friend_accepted', 'invite', 'started', 'finished')),
  book_id    uuid references public.books (id) on delete cascade,
  note_id    uuid references public.notes (id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at    timestamptz
);

create index activity_user_idx on public.activity (user_id, created_at desc);

alter table public.activity enable row level security;

create policy "People see their own activity"
  on public.activity for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "People mark their own activity as read"
  on public.activity for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "People clear their own activity"
  on public.activity for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, update (read_at), delete on public.activity to authenticated;
revoke all on public.activity from anon;

------------------------------------------------------------------ triggers

create function public.activity_on_like()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner uuid; book uuid;
begin
  select user_id, book_id into owner, book from public.notes where id = new.note_id;
  if owner is not null and owner <> new.user_id then
    insert into public.activity (user_id, actor_id, kind, book_id, note_id) values (owner, new.user_id, 'like', book, new.note_id);
  end if;
  return new;
end; $$;

create trigger likes_activity after insert on public.likes
  for each row execute function public.activity_on_like();

create function public.activity_on_reply()
returns trigger language plpgsql security definer set search_path = '' as $$
declare owner uuid; book uuid;
begin
  select user_id, book_id into owner, book from public.notes where id = new.note_id;
  if owner is not null and owner <> new.user_id then
    insert into public.activity (user_id, actor_id, kind, book_id, note_id) values (owner, new.user_id, 'reply', book, new.note_id);
  end if;
  return new;
end; $$;

create trigger replies_activity after insert on public.replies
  for each row execute function public.activity_on_reply();

create function public.activity_on_friendship()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    insert into public.activity (user_id, actor_id, kind) values (new.friend_id, new.user_id, 'friend_request');
  elsif new.status = 'accepted' and (tg_op = 'INSERT' or old.status = 'pending') then
    -- The person who asked (or who shared the invite link) hears that it's done.
    insert into public.activity (user_id, actor_id, kind) values (new.user_id, new.friend_id, 'friend_accepted');
    delete from public.activity where kind = 'friend_request' and user_id = new.friend_id and actor_id = new.user_id;
  end if;
  return new;
end; $$;

create trigger friendships_activity after insert or update on public.friendships
  for each row execute function public.activity_on_friendship();

create function public.activity_on_invite()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.activity (user_id, actor_id, kind, book_id) values (new.to_user, new.from_user, 'invite', new.book_id);
  return new;
end; $$;

create trigger read_invites_activity after insert on public.read_invites
  for each row execute function public.activity_on_invite();

-- Tell friends when you start or finish a book.
create function public.activity_on_shelf()
returns trigger language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  if new.status = 'reading' and (tg_op = 'INSERT' or old.status is distinct from 'reading') then k := 'started';
  elsif new.status = 'read' and (tg_op = 'INSERT' or old.status is distinct from 'read') then k := 'finished';
  else return new;
  end if;
  insert into public.activity (user_id, actor_id, kind, book_id)
  select case when f.user_id = new.user_id then f.friend_id else f.user_id end, new.user_id, k, new.book_id
    from public.friendships f
   where f.status = 'accepted' and new.user_id in (f.user_id, f.friend_id);
  return new;
end; $$;

create trigger user_books_activity after insert or update of status on public.user_books
  for each row execute function public.activity_on_shelf();
