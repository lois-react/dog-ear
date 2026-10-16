-- Pagecove: catch-up for club-roles.sql (run this, then together-social.sql).
-- Paste all of this into Supabase > SQL Editor > New query and press Run, once.
begin;

-- Catch-up for club-roles.sql, if an earlier copy of it was run (before likes
-- and comments were added to it). Adds: likes and comments on club posts,
-- editing your own posts, moderators removing members.

create or replace function public.remove_club_member(p_club uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare me text := coalesce(public.club_role(p_club, auth.uid()), 'none');
        them text := coalesce(public.club_role(p_club, p_user), 'none');
begin
  -- Owner: anyone. Admins: moderators and members. Moderators: members.
  if me not in ('owner', 'admin', 'moderator') then raise exception 'Only admins and moderators can do that'; end if;
  if them = 'owner' then raise exception 'The person who started the club can''t be removed'; end if;
  if them = 'admin' and me <> 'owner' then raise exception 'Only the person who started the club can remove an admin'; end if;
  if them = 'moderator' and me not in ('owner', 'admin') then raise exception 'Only admins can remove a moderator'; end if;
  delete from public.club_members where club_id = p_club and user_id = p_user;
end; $$;

-- Likes and comments on club posts. A comment remembers where its writer was,
-- and stays locked (its words never sent) for anyone who hasn't got there.
create table public.club_post_likes (
  post_id    uuid not null references public.club_posts (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

create table public.club_post_replies (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.club_posts (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text       text not null check (char_length(text) between 1 and 1000),
  at_page    integer,
  at_percent numeric(5, 2),
  created_at timestamptz not null default now()
);
create index club_post_replies_post_idx on public.club_post_replies (post_id, created_at);

alter table public.club_post_likes enable row level security;
alter table public.club_post_replies enable row level security;

create function public.club_of_post(p_post uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select club_id from public.club_posts where id = p_post;
$$;

create policy "Members see likes in their clubs"
  on public.club_post_likes for select to authenticated
  using (public.is_club_member(public.club_of_post(post_id), (select auth.uid())));
create policy "Members like posts in their clubs"
  on public.club_post_likes for insert to authenticated
  with check ((select auth.uid()) = user_id and public.club_role(public.club_of_post(post_id), (select auth.uid())) <> 'none');
create policy "People take back their own likes"
  on public.club_post_likes for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Reading comments goes through club_post_comments() so locked ones never reach the phone.
create policy "People see their own comments"
  on public.club_post_replies for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "Members comment in their clubs"
  on public.club_post_replies for insert to authenticated
  with check ((select auth.uid()) = user_id and public.club_role(public.club_of_post(post_id), (select auth.uid())) <> 'none');
create policy "People edit their own comments"
  on public.club_post_replies for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "People delete their own comments"
  on public.club_post_replies for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Where the commenter is in the book (never earlier than the post itself).
create function public.club_reply_set_position()
returns trigger language plpgsql security definer set search_path = '' as $$
declare p public.club_posts; ub public.user_books;
begin
  select * into p from public.club_posts where id = new.post_id;
  select * into ub from public.user_books where user_id = new.user_id and book_id = p.book_id;
  if ub.user_id is null then
    new.at_page := p.at_page; new.at_percent := p.at_percent;
  elsif ub.status = 'read' then
    new.at_page := null; new.at_percent := 100;
  elsif ub.progress_mode = 'percent' then
    new.at_page := null; new.at_percent := greatest(ub.current_percent, coalesce(p.at_percent, 0));
  else
    new.at_page := greatest(ub.current_page, coalesce(p.at_page, 0)); new.at_percent := null;
  end if;
  return new;
end; $$;
create trigger club_post_replies_set_position before insert on public.club_post_replies
  for each row execute function public.club_reply_set_position();

create function public.club_post_comments(p_post uuid)
returns table (id uuid, user_id uuid, text text, locked boolean, at_page integer, at_percent numeric, book_pages integer, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.id, r.user_id, case when o.open then r.text end, not o.open, r.at_page, r.at_percent, b.pages, r.created_at
    from public.club_post_replies r
    join public.club_posts cp on cp.id = r.post_id
    join public.books b on b.id = cp.book_id
    cross join lateral (
      select r.user_id = auth.uid() or public.has_reached(auth.uid(), cp.book_id, r.at_page, r.at_percent) as open
    ) o
   where r.post_id = p_post
     and public.is_club_member(cp.club_id, auth.uid())
     and not public.is_blocked(auth.uid(), r.user_id)
   order by r.created_at
   limit 300;
$$;

-- Moderators (and admins) can remove anyone's comment.
create function public.remove_club_comment(p_reply uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.club_post_replies;
begin
  select * into r from public.club_post_replies where id = p_reply;
  if r.id is null then return; end if;
  if r.user_id <> auth.uid() and coalesce(public.club_role(public.club_of_post(r.post_id), auth.uid()), 'none') not in ('owner', 'admin', 'moderator') then
    raise exception 'Not allowed';
  end if;
  delete from public.club_post_replies where id = p_reply;
end; $$;

-- Editing your own words (club posts and buddy read messages).
create policy "People edit their own club posts"
  on public.club_posts for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "People edit their own buddy messages"
  on public.buddy_messages for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

grant select, insert (post_id, user_id), delete on public.club_post_likes to authenticated;
grant select, insert (post_id, user_id, text), update (text), delete on public.club_post_replies to authenticated;
grant update (text) on public.club_posts to authenticated;
grant update (text) on public.buddy_messages to authenticated;
revoke all on public.club_post_likes, public.club_post_replies from anon;

-- Posts now say whether they're pinned or an announcement.
drop function public.club_feed(uuid);
create function public.club_feed(p_club uuid)
returns table (
  id uuid, user_id uuid, chapter integer, text text, locked boolean,
  at_page integer, at_percent numeric, book_pages integer, created_at timestamptz,
  pinned boolean, announcement boolean, likes integer, liked boolean, replies integer
)
language sql stable security definer set search_path = '' as $$
  with c as (
    select * from public.clubs
     where id = p_club
       and exists (select 1 from public.club_members m where m.club_id = p_club and m.user_id = auth.uid() and m.joined)
  )
  select cp.id, cp.user_id, cp.chapter,
         case when o.open then cp.text end,
         not o.open,
         cp.at_page, cp.at_percent, b.pages,
         cp.created_at, cp.pinned, cp.announcement,
         case when o.open then (select count(*)::int from public.club_post_likes l where l.post_id = cp.id) else 0 end,
         o.open and exists (select 1 from public.club_post_likes l where l.post_id = cp.id and l.user_id = auth.uid()),
         case when o.open then (select count(*)::int from public.club_post_replies r where r.post_id = cp.id) else 0 end
    from c
    join public.club_posts cp on cp.club_id = c.id and cp.book_id = c.book_id
    join public.books b on b.id = cp.book_id
    cross join lateral (
      select cp.announcement or cp.user_id = auth.uid() or public.has_reached(auth.uid(), cp.book_id, cp.at_page, cp.at_percent) as open
    ) o
   where not public.is_blocked(auth.uid(), cp.user_id)
   order by cp.chapter nulls first, coalesce(cp.at_percent / 100.0, cp.at_page::numeric / nullif(b.pages, 0), cp.at_page), cp.created_at;
$$;

revoke execute on function public.club_feed(uuid), public.club_of_post(uuid), public.club_post_comments(uuid), public.remove_club_comment(uuid) from public, anon;
grant execute on function public.club_feed(uuid), public.club_of_post(uuid), public.club_post_comments(uuid), public.remove_club_comment(uuid) to authenticated;

commit;
