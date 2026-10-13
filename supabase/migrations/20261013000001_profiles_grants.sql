-- Give signed-in people permission to use the profiles table.
-- Newer Supabase projects don't grant this automatically. Without it, saving
-- your name and username fails. The Row Level Security rules from the first
-- file still decide WHICH rows each person can touch (only their own).
grant select, insert, update on table public.profiles to authenticated;

-- Signed-out visitors never need profiles.
revoke all on table public.profiles from anon;
