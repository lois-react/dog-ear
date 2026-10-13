-- Dog-ear: admin page (sign-ups, activity, reports to review).
-- Paste all of this into Supabase > SQL Editor > New query and press Run, once.
-- It runs as one transaction: if anything fails, nothing is changed and you can simply run it again.

begin;

-- Admin page for Lois: how Dog-ear is doing, who joined, and reports to review.
-- Everything here only answers the admin (see am_admin()); anyone else gets an error.

alter table public.reports
  add column resolved_at timestamptz,
  add column resolution  text check (resolution is null or resolution in ('removed', 'dismissed'));

create function public.require_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.am_admin() then raise exception 'Not allowed'; end if;
end; $$;

-- Headline numbers.
create function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return jsonb_build_object(
    'people', (select count(*) from public.profiles where username is not null),
    'joined_week', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'active_week', (
      select count(distinct uid) from (
        select user_id as uid from public.user_books where updated_at > now() - interval '7 days'
        union all select user_id from public.notes where created_at > now() - interval '7 days'
        union all select user_id from public.sessions where started_at > now() - interval '7 days'
      ) a
    ),
    'books_on_shelves', (select count(*) from public.user_books),
    'notes', (select count(*) from public.notes),
    'notes_week', (select count(*) from public.notes where created_at > now() - interval '7 days'),
    'friendships', (select count(*) from public.friendships where status = 'accepted'),
    'clubs', (select count(*) from public.clubs),
    'buddy_reads', (select count(*) from public.buddy_reads),
    'open_reports', (select count(*) from public.reports where resolved_at is null),
    'codes_used', (select count(*) from public.invite_codes where used_by is not null),
    'invite_only', public.beta_status()
  );
end; $$;

-- Who joined lately, and whose invite code they used.
create function public.admin_signups()
returns table (name text, username text, joined timestamptz, invited_by text, books integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
    select p.name, p.username, u.created_at,
           (select coalesce(nullif(o.name, ''), o.username) from public.invite_codes c join public.profiles o on o.id = c.owner where c.used_by = u.id limit 1),
           (select count(*)::int from public.user_books ub where ub.user_id = u.id)
      from auth.users u
      join public.profiles p on p.id = u.id
     order by u.created_at desc
     limit 30;
end; $$;

-- Reports waiting for a decision, with what was reported.
create function public.admin_reports()
returns table (id uuid, reason text, details text, reported_at timestamptz, reporter text, author text, kind text, content text, book text, reports integer)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.require_admin();
  return query
    select r.id, r.reason, r.details, r.created_at,
           coalesce(nullif(rp.name, ''), rp.username),
           coalesce(nullif(ap.name, ''), ap.username),
           case when r.note_id is not null then 'note' else 'reply' end,
           case when r.note_id is not null then coalesce(n.quote || coalesce(' / ' || n.text, ''), n.text, '(voice note)') else rp2.text end,
           b.title,
           (select count(*)::int from public.reports x where (x.note_id = r.note_id or x.reply_id = r.reply_id) and x.resolved_at is null)
      from public.reports r
      join public.profiles rp on rp.id = r.reporter_id
      left join public.notes n on n.id = r.note_id
      left join public.replies rp2 on rp2.id = r.reply_id
      left join public.notes n2 on n2.id = rp2.note_id
      left join public.books b on b.id = coalesce(n.book_id, n2.book_id)
      left join public.profiles ap on ap.id = coalesce(n.user_id, rp2.user_id)
     where r.resolved_at is null
     order by r.created_at;
end; $$;

-- Remove the reported note or reply (closing every report about it), or dismiss the report.
create function public.admin_resolve_report(p_report uuid, p_remove boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare r public.reports;
begin
  perform public.require_admin();
  select * into r from public.reports where id = p_report;
  if r.id is null then return; end if;
  if p_remove then
    -- Deleting the content also deletes its reports (they reference it).
    if r.note_id is not null then delete from public.notes where id = r.note_id;
    else delete from public.replies where id = r.reply_id; end if;
  else
    update public.reports set resolved_at = now(), resolution = 'dismissed' where id = p_report;
  end if;
end; $$;

revoke execute on function
  public.require_admin(), public.admin_overview(), public.admin_signups(), public.admin_reports(), public.admin_resolve_report(uuid, boolean)
  from public, anon;
grant execute on function
  public.admin_overview(), public.admin_signups(), public.admin_reports(), public.admin_resolve_report(uuid, boolean)
  to authenticated;

commit;
