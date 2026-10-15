-- Pagecove: reader upgrade, Phase 2 (annotate on the book).
-- Close Pagecove first, then paste all of this into Supabase > SQL Editor > New query and press Run, once.
begin;
lock table public.notes in access exclusive mode;

-- Reader upgrade, Phase 2: annotate right on the book.
-- Highlights, underlines, margin notes, voice notes and Apple Pencil ink are
-- notes too, pinned to a passage (an EPUB CFI range). Ones made in the reader
-- are private unless you share them; shared ones follow the same spoiler rule
-- as every other note. Ink stays private.

alter table public.notes
  add column shared boolean not null default true,
  add column cfi    text check (cfi is null or char_length(cfi) <= 2000),
  add column tab    text check (tab is null or tab in ('swoon', 'funny', 'sad', 'quotable', 'twist')),
  add column mark   text check (mark is null or mark in ('highlight', 'underline')),
  add column ink    jsonb check (ink is null or pg_column_size(ink) <= 200000);

alter table public.notes drop constraint notes_kind_check;
alter table public.notes add constraint notes_kind_check check (kind in ('quote', 'thought', 'voice', 'ink'));
alter table public.notes drop constraint notes_check;
alter table public.notes add constraint notes_check check (
  (kind = 'quote' and quote is not null)
  or (kind = 'thought' and text is not null and char_length(text) >= 1)
  or (kind = 'voice' and audio_path is not null and duration is not null)
  or (kind = 'ink' and ink is not null and cfi is not null and not shared)
);

-- Your handwriting, for notes in the margins (friends see your notes in it too).
alter table public.profiles
  add column handwriting text check (handwriting is null or handwriting in ('caveat', 'kalam', 'patrick', 'gochi', 'reenie', 'homemade'));

-- Friends only ever see notes you've shared (and never ink).
create or replace function public.note_is_visible(p_note uuid, p_viewer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.notes n
     where n.id = p_note
       and (
         n.user_id = p_viewer
         or (
           n.shared
           and n.kind <> 'ink'
           and public.are_friends(n.user_id, p_viewer)
           and not exists (select 1 from public.user_books h where h.user_id = n.user_id and h.book_id = n.book_id and h.hidden)
           and not exists (select 1 from public.reports r where r.note_id = n.id and r.reporter_id = p_viewer)
         )
       )
  );
$$;

-- A book's notes, now with where each one sits in the text. A locked note
-- still sends nothing but its author, page and kind.
drop function public.book_notes(uuid);
create function public.book_notes(p_book uuid)
returns table (
  id uuid, user_id uuid, book_id uuid, page integer, percent numeric, kind text, locked boolean,
  quote text, text text, audio_path text, duration integer, wave smallint[],
  created_at timestamptz, likes integer, liked boolean, replies integer,
  cfi text, tab text, mark text, shared boolean, ink jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.user_id, n.book_id, n.page, n.percent, n.kind, not o.open,
         case when o.open then n.quote end,
         case when o.open then n.text end,
         case when o.open then n.audio_path end,
         case when o.open then n.duration end,
         case when o.open then n.wave end,
         case when o.open then n.created_at end,
         case when o.open then (select count(*)::int from public.likes l where l.note_id = n.id) else 0 end,
         o.open and exists (select 1 from public.likes l where l.note_id = n.id and l.user_id = auth.uid()),
         case when o.open then (select count(*)::int from public.replies r where r.note_id = n.id) else 0 end,
         case when o.open then n.cfi end,
         case when o.open then n.tab end,
         case when o.open then n.mark end,
         n.shared,
         case when n.user_id = auth.uid() then n.ink end
    from public.notes n
    cross join lateral (select public.note_is_open(n.id, auth.uid()) as open) o
   where n.book_id = p_book
     and public.note_is_visible(n.id, auth.uid())
   order by coalesce(n.percent / 100.0, n.page::numeric / nullif((select pages from public.books where id = p_book), 0), n.page), n.created_at;
$$;
revoke execute on function public.book_notes(uuid) from public, anon;
grant execute on function public.book_notes(uuid) to authenticated;

commit;
