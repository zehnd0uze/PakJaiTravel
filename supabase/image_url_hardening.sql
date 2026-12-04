-- ════════════════════════════════════════════════════════════════════
-- PakJai — Image link hardening
-- Run in the Supabase SQL Editor after security_hardening.sql and
-- security_monitor.sql.
-- Safe to re-run.
--
-- The website checks every photo before upload, but anyone signed in can
-- also write to the database directly with their own token. These triggers
-- make the database itself refuse new image links that are not:
--   • an upload on Cloudinary  (https://res.cloudinary.com/<cloud>/image/upload/…)
--   • images.unsplash.com, ui-avatars.com or lh3.googleusercontent.com (Google avatars)
--   • a file that ships with the site (/doiluangbg.jpg)
-- So nobody can store javascript:/data: links, http links, tracking pixels on
-- their own server, Cloudinary /raw/ files or the Cloudinary /fetch/ proxy.
--
-- These run after the existing protect_* triggers (they fire in name
-- order), so they see the final row.
--
-- A refused link is logged on the admin Security page and the write is
-- quietly dropped (an error would also undo the log line).
--
-- Only NEW links are checked: photos already saved keep working, and links
-- that are already on a row can be kept when it is edited. Admins and the
-- service role (seed scripts, sign-up trigger) are not restricted.
-- ════════════════════════════════════════════════════════════════════

create or replace function public.is_trusted_image_url(url text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select url is null
      or url = ''
      or (
        length(url) <= 2048
        and (
          url ~ '^/[A-Za-z0-9_./%-]+$' and url !~ '^//'
          or url ~ '^https://res\.cloudinary\.com/[A-Za-z0-9_-]+/image/upload/[^[:space:]"''<>\\]+$'
          or url ~ '^https://(images\.unsplash\.com|ui-avatars\.com|lh3\.googleusercontent\.com)/[^[:space:]"''<>\\]*$'
        )
      );
$$;

grant execute on function public.is_trusted_image_url(text) to anon, authenticated;

-- the first link in new_urls that is neither trusted nor already saved, or null
create or replace function public.first_untrusted_image_url(new_urls text[], old_urls text[])
returns text
language plpgsql
immutable
set search_path = public
as $$
declare
  u text;
begin
  if new_urls is null then
    return null;
  end if;
  if cardinality(new_urls) > 60 then
    raise exception 'Too many photos (max 60)' using errcode = '22023';
  end if;
  foreach u in array new_urls loop
    if not public.is_trusted_image_url(u)
       and (old_urls is null or not (u = any(old_urls))) then
      return u;
    end if;
  end loop;
  return null;
end;
$$;

-- logs a refused link; the caller then returns null to drop the write
create or replace function public.report_untrusted_image(bad_url text, tbl text, row_id text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.log_security_event('blocked', 'medium', 'Tried to save an unsafe image link', tbl, row_id,
    jsonb_build_object('link', left(bad_url, 300)));
end;
$$;

revoke all on function public.report_untrusted_image(text, text, text) from public, anon, authenticated;

-- the author picture on posts and comments: trusted, the writer's own
-- profile picture, or unchanged
create or replace function public.author_avatar_ok(new_url text, old_url text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_trusted_image_url(new_url)
      or new_url is not distinct from old_url
      or exists (select 1 from public.profiles where id = auth.uid() and avatar = new_url);
$$;

-- old versions of this file
drop function if exists public.assert_image_urls(text[], text[], text);
drop function if exists public.assert_author_avatar(text, text);

-- ── properties ──────────────────────────────────────────────────────
create or replace function public.check_property_images()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  bad text;
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  bad := public.first_untrusted_image_url(
    array[new.image_url] || coalesce(new.images, array[]::text[]),
    case when tg_op = 'UPDATE' then array[old.image_url] || coalesce(old.images, array[]::text[]) end);
  if bad is not null then
    perform public.report_untrusted_image(bad, 'properties', new.id::text);
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists validate_property_images on public.properties;
create trigger validate_property_images
  before insert or update on public.properties
  for each row execute procedure public.check_property_images();

-- ── profiles (avatar, cover photo) ─────────────────────────────────
create or replace function public.check_profile_images()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  bad text;
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  bad := public.first_untrusted_image_url(
    array[new.avatar, new.cover_photo],
    case when tg_op = 'UPDATE' then array[old.avatar, old.cover_photo] end);
  if bad is not null then
    perform public.report_untrusted_image(bad, 'profiles', new.id::text);
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists validate_profile_images on public.profiles;
create trigger validate_profile_images
  before insert or update on public.profiles
  for each row execute procedure public.check_profile_images();

-- ── posts ───────────────────────────────────────────────────────────
create or replace function public.check_post_images()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  bad text;
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  bad := public.first_untrusted_image_url(
    array[new.image_url] || coalesce(new.images, array[]::text[]),
    case when tg_op = 'UPDATE' then array[old.image_url] || coalesce(old.images, array[]::text[]) end);
  if bad is null and not public.author_avatar_ok(new.author_avatar, case when tg_op = 'UPDATE' then old.author_avatar end) then
    bad := new.author_avatar;
  end if;
  if bad is not null then
    perform public.report_untrusted_image(bad, 'posts', new.id::text);
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists validate_post_images on public.posts;
create trigger validate_post_images
  before insert or update on public.posts
  for each row execute procedure public.check_post_images();

-- ── comments ────────────────────────────────────────────────────────
create or replace function public.check_comment_images()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if not public.author_avatar_ok(new.author_avatar, case when tg_op = 'UPDATE' then old.author_avatar end) then
    perform public.report_untrusted_image(new.author_avatar, 'comments', new.id::text);
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists validate_comment_images on public.comments;
create trigger validate_comment_images
  before insert or update on public.comments
  for each row execute procedure public.check_comment_images();

-- ── ownership claims (proof photo) ──────────────────────────────────
create or replace function public.check_claim_images()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  bad text;
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  bad := public.first_untrusted_image_url(
    array[new.proof_url],
    case when tg_op = 'UPDATE' then array[old.proof_url] end);
  if bad is not null then
    perform public.report_untrusted_image(bad, 'property_claims', new.id::text);
    return null;
  end if;
  return new;
end;
$$;

drop trigger if exists validate_claim_images on public.property_claims;
create trigger validate_claim_images
  before insert or update on public.property_claims
  for each row execute procedure public.check_claim_images();
