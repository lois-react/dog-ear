-- Pagecove: small security tidy-up (no change for real users).
-- Paste all of this into Supabase > SQL Editor > New query and press Run, once.
begin;

-- Defence in depth: these two tables are already protected by Row Level
-- Security (every policy is "to authenticated", so a signed-out caller matches
-- no rows and can write nothing). This simply removes the unused anon grant as
-- well, so they match every other table and a signed-out request is refused
-- outright instead of returning an empty list. No behaviour changes for real users.
revoke all on public.reading_places from anon;
revoke all on public.dog_ears from anon;

commit;
