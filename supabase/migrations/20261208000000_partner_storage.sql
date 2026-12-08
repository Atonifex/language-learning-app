-- Partner Mode (spec 6.10): storage access for the partner, and a lock on the
-- profile fields that grant partner rights.
--
-- 1. Storage. The init migration only lets a user read/write their own top-level
--    folder in the private `audio` bucket. The partner records lines into the
--    learner's `<learnerId>/partner/` folder (and voice notes into
--    `<learnerId>/partner/notes/`) and must hear the learner's weekly accent-check
--    readings in `<learnerId>/accent-check/`. These policies allow exactly that,
--    and only for the learner's accepted partner. The learner already has access to
--    his whole folder through the existing "own audio" policies.
--    The folder name is compared as text (never cast to uuid) so objects in other
--    folders can't make the policy error out.

create policy "partner audio write" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'audio'
    and (storage.foldername(name))[2] = 'partner'
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'partner'
        and p.learner_id::text = (storage.foldername(name))[1]
    )
  );

create policy "partner audio read" on storage.objects for select to authenticated
  using (
    bucket_id = 'audio'
    and (storage.foldername(name))[2] in ('partner', 'accent-check')
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.role = 'partner'
        and p.learner_id::text = (storage.foldername(name))[1]
    )
  );

-- Re-recording a take overwrites the object (upsert), which needs UPDATE rights on
-- her own uploads inside the partner folder.
create policy "partner audio update" on storage.objects for update to authenticated
  using (bucket_id = 'audio' and (storage.foldername(name))[2] = 'partner' and owner_id = (select auth.uid())::text)
  with check (bucket_id = 'audio' and (storage.foldername(name))[2] = 'partner' and owner_id = (select auth.uid())::text);

-- 2. Lock profiles.role and profiles.learner_id.
--    The init policy "own profile" lets a signed-in user update every column of their
--    own row, which would let ANY user set role = 'partner' and learner_id = <anyone>
--    and then read that person's attempts through public.is_partner_of(). Only the
--    server (secret key, after validating an invite token in /api/partner/accept) may
--    change these two columns.
create or replace function public.protect_profile_role()
returns trigger language plpgsql set search_path = public as $$
declare
  is_server boolean := current_user in ('postgres', 'supabase_admin', 'service_role')
    or coalesce((select auth.role()), '') = 'service_role';
begin
  if is_server then
    return new;
  end if;
  if tg_op = 'INSERT' then
    if new.role <> 'learner' or new.learner_id is not null then
      raise exception 'role and learner_id can only be set by the server' using errcode = '42501';
    end if;
  elsif new.role is distinct from old.role or new.learner_id is distinct from old.learner_id then
    raise exception 'role and learner_id can only be changed by the server' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger protect_profile_role
  before insert or update on public.profiles
  for each row execute function public.protect_profile_role();

-- Trigger functions must not be callable over the REST API (same rule as the
-- lock_definer_functions migration).
revoke execute on function public.protect_profile_role() from public, anon, authenticated;
