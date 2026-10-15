-- Profiles grant columns one by one: let people read and change their handwriting.
grant select (handwriting), update (handwriting) on public.profiles to authenticated;
