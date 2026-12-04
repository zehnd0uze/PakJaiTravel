-- ════════════════════════════════════════════════════════════════════
-- PakJai — Security monitor
-- Run in the Supabase SQL Editor AFTER security_hardening.sql, then run
-- image_url_hardening.sql. Safe to re-run.
--
-- Records three kinds of events in public.security_events, which the admin
-- Security page shows live:
--
--   blocked  Someone tried something the website never does by itself
--            (making themselves admin, taking over a stay, faking likes,
--            publishing without review, unsafe image links …). Normal
--            visitors cannot cause these, so each one means a person is
--            sending requests to the database by hand.
--   admin    Changes made by admins: roles, verified badges, claim
--            decisions, deleted users, stays, posts and comments.
--   sign_in  Every admin sign-in (flagged when it comes from a new IP), and
--            bursts of new sign-ups.
--
-- A refused write normally rolls back everything in it, including a log
-- line. So the protect_* rules from security_hardening.sql are redefined
-- here to log the attempt and quietly drop the write instead of raising
-- an error. The website never hits these paths, so normal users see no
-- difference.
-- ════════════════════════════════════════════════════════════════════


-- ── 1. The events table (admins can read; nobody can write directly) ─
create table if not exists public.security_events (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  kind         text not null check (kind in ('blocked', 'admin', 'sign_in')),
  severity     text not null check (severity in ('high', 'medium', 'low')),
  action       text not null,
  actor_id     uuid,
  actor_name   text,
  actor_email  text,
  target_table text,
  target_id    text,
  detail       jsonb not null default '{}'::jsonb,
  ip           text,
  user_agent   text,
  reviewed_at  timestamptz,
  reviewed_by  uuid
);

create index if not exists security_events_created_idx on public.security_events (created_at desc);
create index if not exists security_events_actor_idx on public.security_events (actor_id, action, created_at desc);

alter table public.security_events enable row level security;

drop policy if exists "Admins read security events" on public.security_events;
create policy "Admins read security events"
  on public.security_events for select
  using (public.is_admin());

revoke insert, update, delete on public.security_events from anon, authenticated;
grant select on public.security_events to authenticated;

-- live updates on the admin page (Realtime respects the policy above)
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'security_events'
  ) then
    alter publication supabase_realtime add table public.security_events;
  end if;
end $$;


-- ── 2. Writing an event (only from inside the database) ─────────────
create or replace function public.log_security_event(
  p_kind     text,
  p_severity text,
  p_action   text,
  p_table    text  default null,
  p_target   text  default null,
  p_detail   jsonb default '{}'::jsonb,
  p_actor    uuid  default auth.uid(),
  p_ip       text  default null,
  p_ua       text  default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  hdr  json;
  prof record;
begin
  -- the same person repeating the same thing: keep the first 30 per 10 minutes
  if p_actor is not null and (
    select count(*) from public.security_events
    where actor_id = p_actor and action = p_action and created_at > now() - interval '10 minutes'
  ) >= 30 then
    return;
  end if;

  -- IP and browser of the API request that caused it, when there is one
  begin
    hdr := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    hdr := null;
  end;

  select name, email into prof from public.profiles where id = p_actor;

  insert into public.security_events
    (kind, severity, action, actor_id, actor_name, actor_email, target_table, target_id, detail, ip, user_agent)
  values (
    p_kind, p_severity, p_action, p_actor, prof.name, prof.email, p_table, p_target,
    coalesce(p_detail, '{}'::jsonb),
    left(coalesce(p_ip, trim(split_part(coalesce(hdr->>'x-forwarded-for', hdr->>'x-real-ip', ''), ',', 1))), 64),
    left(coalesce(p_ua, hdr->>'user-agent'), 300)
  );
end;
$$;

-- clients cannot call it, so they cannot flood or fake the log
revoke all on function public.log_security_event(text, text, text, text, text, jsonb, uuid, text, text) from public, anon, authenticated;

-- admins mark events as looked at
create or replace function public.review_security_events(event_ids bigint[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'Admins only';
  end if;
  update public.security_events
     set reviewed_at = now(), reviewed_by = auth.uid()
   where id = any(event_ids) and reviewed_at is null;
end;
$$;

revoke all on function public.review_security_events(bigint[]) from public, anon;
grant execute on function public.review_security_events(bigint[]) to authenticated;


-- ── 3. Blocked: profiles ────────────────────────────────────────────
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;

  if new.id is distinct from old.id then
    perform public.log_security_event('blocked', 'high', 'Tried to change a profile id', 'profiles', old.id::text,
      jsonb_build_object('to', new.id));
    return null;
  end if;

  if new.email is distinct from old.email then
    perform public.log_security_event('blocked', 'medium', 'Tried to change email outside account settings', 'profiles', old.id::text,
      jsonb_build_object('from', old.email, 'to', new.email));
    return null;
  end if;

  -- self-serve "Become a host" is allowed; anything else is admin-only
  if new.role is distinct from old.role and not (old.role = 'user' and new.role = 'host') then
    perform public.log_security_event('blocked', 'high', 'Tried to give themselves a new role', 'profiles', old.id::text,
      jsonb_build_object('from', old.role, 'to', new.role));
    return null;
  end if;

  -- verified badge only with a confirmed email
  if new.is_verified is distinct from old.is_verified then
    if new.is_verified is not true or not exists (
      select 1 from auth.users where id = old.id and email_confirmed_at is not null
    ) then
      perform public.log_security_event('blocked', 'medium', 'Tried to give themselves a verified badge', 'profiles', old.id::text);
      new.is_verified := old.is_verified;
    end if;
  end if;

  new.name := left(trim(new.name), 80);
  return new;
end;
$$;


-- ── 4. Blocked: properties ──────────────────────────────────────────
create or replace function public.protect_property_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_admin() then
    if tg_op = 'UPDATE' then new.updated_at := now(); end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.owner_id is distinct from auth.uid() then
      perform public.log_security_event('blocked', 'high', 'Tried to create a stay in someone else''s name', 'properties', new.id::text,
        jsonb_build_object('owner_id', new.owner_id, 'name', new.name));
    end if;
    if new.is_verified then
      perform public.log_security_event('blocked', 'medium', 'Tried to create a stay that is already verified', 'properties', new.id::text,
        jsonb_build_object('name', new.name));
    end if;
    if new.status = 'published' then
      perform public.log_security_event('blocked', 'medium', 'Tried to publish a new stay without review', 'properties', new.id::text,
        jsonb_build_object('name', new.name));
      new.status := 'pending';
    end if;
    new.is_verified := false;
    new.owner_id    := auth.uid();
    return new;
  end if;

  -- UPDATE
  if new.owner_id is distinct from old.owner_id then
    perform public.log_security_event('blocked', 'high', 'Tried to take over a stay', 'properties', old.id::text,
      jsonb_build_object('name', old.name, 'from', old.owner_id, 'to', new.owner_id));
    return null;
  end if;
  if new.is_verified is distinct from old.is_verified then
    perform public.log_security_event('blocked', 'medium', 'Tried to verify their own stay', 'properties', old.id::text,
      jsonb_build_object('name', old.name));
    new.is_verified := old.is_verified;
  end if;
  if new.status = 'published' and old.status is distinct from 'published' then
    perform public.log_security_event('blocked', 'medium', 'Tried to publish a stay without review', 'properties', old.id::text,
      jsonb_build_object('name', old.name, 'from', old.status));
    new.status := old.status;
  end if;
  new.updated_at := now();
  return new;
end;
$$;


-- ── 5. Blocked: posts ───────────────────────────────────────────────
create or replace function public.protect_post_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p record;
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.user_id is distinct from auth.uid() then
      perform public.log_security_event('blocked', 'high', 'Tried to post as someone else', 'posts', new.id::text,
        jsonb_build_object('as_user', new.user_id));
    end if;
    if cardinality(coalesce(new.likes, array[]::uuid[])) > 0 then
      perform public.log_security_event('blocked', 'medium', 'Tried to create a post with fake likes', 'posts', new.id::text,
        jsonb_build_object('likes', cardinality(new.likes)));
    end if;
    select name, avatar into p from public.profiles where id = auth.uid();
    new.user_id       := auth.uid();
    new.author_name   := coalesce(p.name, new.author_name);
    new.author_avatar := coalesce(p.avatar, new.author_avatar);
    new.likes         := array[]::uuid[];
    return new;
  end if;

  -- UPDATE
  if new.user_id is distinct from old.user_id then
    perform public.log_security_event('blocked', 'high', 'Tried to change who wrote a post', 'posts', old.id::text,
      jsonb_build_object('from', old.user_id, 'to', new.user_id));
    return null;
  end if;
  if new.likes is distinct from old.likes
     and coalesce(current_setting('pakjai.toggle_like', true), '') <> 'on' then
    perform public.log_security_event('blocked', 'medium', 'Tried to fake likes on a post', 'posts', old.id::text,
      jsonb_build_object('from', cardinality(old.likes), 'to', cardinality(new.likes)));
    return null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;


-- ── 6. Blocked: comments ────────────────────────────────────────────
create or replace function public.protect_comment_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  p record;
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.user_id is distinct from auth.uid() then
      perform public.log_security_event('blocked', 'high', 'Tried to comment as someone else', 'comments', new.id::text,
        jsonb_build_object('as_user', new.user_id));
    end if;
    select name, avatar into p from public.profiles where id = auth.uid();
    new.user_id       := auth.uid();
    new.author_name   := coalesce(p.name, new.author_name);
    new.author_avatar := coalesce(p.avatar, new.author_avatar);
  else
    if new.user_id is distinct from old.user_id or new.post_id is distinct from old.post_id then
      perform public.log_security_event('blocked', 'high', 'Tried to move or take over a comment', 'comments', old.id::text);
      return null;
    end if;
    new.author_name   := old.author_name;
    new.author_avatar := old.author_avatar;
  end if;
  return new;
end;
$$;


-- ── 7. Blocked: ownership claims ────────────────────────────────────
create or replace function public.protect_claim_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if new.status is distinct from 'pending' or new.admin_notes is not null then
    perform public.log_security_event('blocked', 'high', 'Tried to submit a pre-approved ownership claim', 'property_claims', new.id::text,
      jsonb_build_object('property_id', new.property_id, 'status', new.status));
  end if;
  if new.user_id is distinct from auth.uid() then
    perform public.log_security_event('blocked', 'high', 'Tried to claim a stay in someone else''s name', 'property_claims', new.id::text,
      jsonb_build_object('property_id', new.property_id, 'as_user', new.user_id));
  end if;
  new.user_id     := auth.uid();
  new.status      := 'pending';
  new.admin_notes := null;
  return new;
end;
$$;


-- ── 8. Blocked + admin: deleting users ──────────────────────────────
create or replace function public.delete_user(target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  victim record;
begin
  if not public.is_admin() then
    perform public.log_security_event('blocked', 'high', 'Tried to delete a user without being admin', 'profiles', target_user_id::text);
    return;
  end if;
  if auth.uid() = target_user_id then
    raise exception 'You cannot delete your own admin account.';
  end if;
  select name, email, role into victim from public.profiles where id = target_user_id;
  perform public.log_security_event('admin', 'high', 'Deleted a user', 'profiles', target_user_id::text,
    jsonb_build_object('name', victim.name, 'email', victim.email, 'role', victim.role));
  delete from auth.users where id = target_user_id;
end;
$$;

revoke all on function public.delete_user(uuid) from public, anon;
grant execute on function public.delete_user(uuid) to authenticated;


-- ── 9. Admin activity ───────────────────────────────────────────────
-- Role changes are always logged, whoever makes them (also the SQL editor):
-- a new admin is the change that matters most.
create or replace function public.audit_profile_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and (public.is_admin() or auth.uid() is null or new.role = 'admin') then
    perform public.log_security_event('admin',
      case when new.role = 'admin' or old.role = 'admin' then 'high' else 'medium' end,
      case when auth.uid() is null then 'Role changed outside the website' else 'Changed a user''s role' end,
      'profiles', new.id::text,
      jsonb_build_object('user', new.name, 'email', new.email, 'from', old.role, 'to', new.role));
  end if;
  if new.is_verified is distinct from old.is_verified and public.is_admin() and auth.uid() <> new.id then
    perform public.log_security_event('admin', 'low',
      case when new.is_verified then 'Verified a user' else 'Removed a user''s verified badge' end,
      'profiles', new.id::text, jsonb_build_object('user', new.name));
  end if;
  return null;
end;
$$;

drop trigger if exists audit_profile_changes on public.profiles;
create trigger audit_profile_changes
  after update on public.profiles
  for each row execute procedure public.audit_profile_changes();

create or replace function public.audit_property_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.is_admin() then
    return null;
  end if;
  if tg_op = 'DELETE' then
    perform public.log_security_event('admin', 'medium', 'Deleted a stay', 'properties', old.id::text,
      jsonb_build_object('name', old.name, 'owner_id', old.owner_id));
    return null;
  end if;
  if new.owner_id is distinct from old.owner_id then
    perform public.log_security_event('admin', 'medium', 'Moved a stay to a new owner', 'properties', new.id::text,
      jsonb_build_object('name', new.name, 'from', old.owner_id, 'to', new.owner_id));
  end if;
  if new.is_verified is distinct from old.is_verified then
    perform public.log_security_event('admin', 'low',
      case when new.is_verified then 'Verified a stay' else 'Removed a stay''s verified badge' end,
      'properties', new.id::text, jsonb_build_object('name', new.name));
  end if;
  if new.status is distinct from old.status then
    perform public.log_security_event('admin', 'low', 'Changed a stay''s status', 'properties', new.id::text,
      jsonb_build_object('name', new.name, 'from', old.status, 'to', new.status));
  end if;
  return null;
end;
$$;

drop trigger if exists audit_property_changes on public.properties;
create trigger audit_property_changes
  after update or delete on public.properties
  for each row execute procedure public.audit_property_changes();

create or replace function public.audit_claim_changes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and public.is_admin() and new.status is distinct from old.status then
    perform public.log_security_event('admin', 'medium', 'Decided an ownership claim', 'property_claims', new.id::text,
      jsonb_build_object('property_id', new.property_id, 'claimant', new.full_name, 'from', old.status, 'to', new.status));
  end if;
  return null;
end;
$$;

drop trigger if exists audit_claim_changes on public.property_claims;
create trigger audit_claim_changes
  after update on public.property_claims
  for each row execute procedure public.audit_claim_changes();

create or replace function public.audit_content_deletes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and public.is_admin() and old.user_id is distinct from auth.uid() then
    perform public.log_security_event('admin', 'low',
      case tg_table_name when 'posts' then 'Deleted someone''s post' else 'Deleted someone''s comment' end,
      tg_table_name, old.id::text,
      jsonb_build_object('author', old.author_name));
  end if;
  return null;
end;
$$;

drop trigger if exists audit_post_deletes on public.posts;
create trigger audit_post_deletes
  after delete on public.posts
  for each row execute procedure public.audit_content_deletes();

drop trigger if exists audit_comment_deletes on public.comments;
create trigger audit_comment_deletes
  after delete on public.comments
  for each row execute procedure public.audit_content_deletes();


-- ── 10. Sign-ins ────────────────────────────────────────────────────
-- Every admin sign-in, with the IP and browser of the new session.
-- "medium" when that IP has not signed in to this admin account in 90 days.
create or replace function public.watch_admin_sign_in()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  s_ip text;
  s_ua text;
  known boolean;
begin
  if new.last_sign_in_at is not distinct from old.last_sign_in_at then
    return null;
  end if;
  if not exists (select 1 from public.profiles where id = new.id and role = 'admin') then
    return null;
  end if;

  begin
    select host(ip), user_agent into s_ip, s_ua
      from auth.sessions where user_id = new.id
     order by created_at desc limit 1;
  exception when others then
    s_ip := null; -- older Auth versions keep no IP on sessions
  end;

  known := s_ip is not null and exists (
    select 1 from public.security_events
     where kind = 'sign_in' and actor_id = new.id and ip = s_ip
       and created_at > now() - interval '90 days'
  );

  perform public.log_security_event('sign_in',
    case when known then 'low' else 'medium' end,
    case when known then 'Admin signed in' else 'Admin signed in from a new IP' end,
    'auth.users', new.id::text, jsonb_build_object('email', new.email),
    new.id, s_ip, s_ua);
  return null;
end;
$$;

drop trigger if exists watch_admin_sign_in on auth.users;
create trigger watch_admin_sign_in
  after update of last_sign_in_at on auth.users
  for each row execute procedure public.watch_admin_sign_in();

-- Many new accounts in a short time usually means a bot.
create or replace function public.watch_sign_up_burst()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  recent int;
begin
  select count(*) into recent from auth.users where created_at > now() - interval '10 minutes';
  if recent >= 15 and not exists (
    select 1 from public.security_events
     where action = 'Burst of new sign-ups' and created_at > now() - interval '30 minutes'
  ) then
    perform public.log_security_event('sign_in', 'medium', 'Burst of new sign-ups', 'auth.users', null,
      jsonb_build_object('accounts_in_10_minutes', recent), null);
  end if;
  return null;
end;
$$;

drop trigger if exists watch_sign_up_burst on auth.users;
create trigger watch_sign_up_burst
  after insert on auth.users
  for each row execute procedure public.watch_sign_up_burst();


-- ── 11. Housekeeping ────────────────────────────────────────────────
-- Optional: keep a year of events.
-- delete from public.security_events where created_at < now() - interval '365 days';
