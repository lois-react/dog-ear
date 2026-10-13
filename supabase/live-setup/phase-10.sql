-- Dog-ear: database step for Phase 10 (public shelf page, featured quotes).
-- Paste all of this into Supabase > SQL Editor > New query, then press Run, once.

-- Phase 10: show it off.
--
-- A public page per person (dog-ear.app/@lois) with their current reads,
-- favourite books, recently finished books and any quotes they chose to
-- feature. Private profiles show nothing. Hidden books never appear.

alter table public.notes add column featured boolean not null default false;

-- Only quotes can be featured, and at most 6 per person.
create function public.notes_check_featured()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.featured and (new.kind <> 'quote'
     or (select count(*) from public.notes where user_id = new.user_id and featured and id <> new.id) >= 6) then
    raise exception 'You can feature up to 6 quotes';
  end if;
  return new;
end; $$;

create trigger notes_check_featured before insert or update of featured on public.notes
  for each row execute function public.notes_check_featured();

-- Everything the public page shows, in one call. Anyone can call it, signed in
-- or not. Returns null for an unknown username and {"private": true} for a
-- private profile.
create function public.public_profile(p_username text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where username = lower(p_username);
  if p.id is null then return null; end if;
  if p.is_private then return jsonb_build_object('private', true); end if;

  return jsonb_build_object(
    'private', false,
    'id', p.id,
    'name', p.name,
    'username', p.username,
    'avatar_url', p.avatar_url,
    'yearly_goal', p.yearly_goal,
    'finished_this_year', (
      select count(*) from public.user_books ub
       where ub.user_id = p.id and ub.status = 'read' and not ub.hidden
         and date_part('year', ub.finished_at) = date_part('year', now())
    ),
    'finished_total', (select count(*) from public.user_books ub where ub.user_id = p.id and ub.status = 'read' and not ub.hidden),
    'reading', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'author', b.author, 'cover_url', b.cover_url) order by ub.updated_at desc)
        from public.user_books ub join public.books b on b.id = ub.book_id
       where ub.user_id = p.id and ub.status = 'reading' and not ub.hidden
    ), '[]'::jsonb),
    'favourites', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'author', b.author, 'cover_url', b.cover_url) order by array_position(p.favourite_books, b.id))
        from public.books b
       where b.id = any(p.favourite_books)
         and not exists (select 1 from public.user_books h where h.user_id = p.id and h.book_id = b.id and h.hidden)
    ), '[]'::jsonb),
    'finished', coalesce((
      select jsonb_agg(x.j order by x.finished_at desc nulls last)
        from (
          select jsonb_build_object('id', b.id, 'title', b.title, 'author', b.author, 'cover_url', b.cover_url, 'rating', ub.rating) as j, ub.finished_at
            from public.user_books ub join public.books b on b.id = ub.book_id
           where ub.user_id = p.id and ub.status = 'read' and not ub.hidden
           order by ub.finished_at desc nulls last
           limit 12
        ) x
    ), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(jsonb_build_object('quote', n.quote, 'title', b.title, 'author', b.author) order by n.created_at desc)
        from public.notes n join public.books b on b.id = n.book_id
       where n.user_id = p.id and n.featured and n.kind = 'quote'
         and not exists (select 1 from public.user_books h where h.user_id = p.id and h.book_id = n.book_id and h.hidden)
    ), '[]'::jsonb)
  );
end; $$;

revoke execute on function public.public_profile(text) from public;
grant execute on function public.public_profile(text) to anon, authenticated;
