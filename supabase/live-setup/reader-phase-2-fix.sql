-- Pagecove: fix for Phase 2. Lets people save their handwriting (and friends see it).
-- Paste into Supabase > SQL Editor > New query and press Run, once.
grant select (handwriting), update (handwriting) on public.profiles to authenticated;
