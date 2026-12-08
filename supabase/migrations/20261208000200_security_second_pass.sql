-- Security audit, second pass.
--
-- N1: the LIKE-prefix checks accepted "…/partner/%2e%2e/…" and backslashes, which the
-- storage client normalises into another user's path before signing. Replace them with
-- a strict shape: the learner's folder, the partner section, plain segments, .wav.
alter table public.partner_recordings drop constraint if exists partner_recordings_audio_path;
alter table public.partner_ratings drop constraint if exists partner_ratings_audio_path;

alter table public.partner_recordings
  add constraint partner_recordings_audio_path
  check (audio_url is null or audio_url ~ ('^' || owner_id::text || '/partner/(notes/)?[A-Za-z0-9_-]{6,64}\.wav$'));

alter table public.partner_ratings
  add constraint partner_ratings_audio_path
  check (audio_url is null or audio_url ~ ('^' || owner_id::text || '/partner/(notes/)?[A-Za-z0-9_-]{6,64}\.wav$'));

-- Only the learner's accepted partner records into his folder. The old policy also let
-- any user insert rows "for themselves" with an arbitrary path, which is what made the
-- signing bug reachable by any account.
drop policy if exists "partner records" on public.partner_recordings;
create policy "partner records" on public.partner_recordings for insert to authenticated
  with check (recorded_by = (select auth.uid()) and public.is_partner_of(owner_id));

-- R1: realtime usage tickets settle once across all server instances. The settlement row
-- carries the ticket id; a unique index rejects a replay on another instance.
alter table public.ai_calls add column if not exists ref text;
create unique index if not exists ai_calls_ref_unique on public.ai_calls (ref) where ref is not null;
