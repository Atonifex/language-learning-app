-- Security audit H3: rows that store storage paths must point inside the learner's
-- partner folder. The API also checks paths before signing (defence in depth); this
-- makes a forged path impossible to store in the first place.
alter table public.partner_recordings
  add constraint partner_recordings_audio_path
  check (audio_url is null or audio_url like owner_id::text || '/partner/%');

alter table public.partner_ratings
  add constraint partner_ratings_audio_path
  check (audio_url is null or audio_url like owner_id::text || '/partner/%');

-- Security audit M1: the budget guard summed rows through PostgREST, which returns at
-- most 1000 rows, so monthly spend was undercounted. Sum in the database instead.
-- Server-only (service role); not callable by signed-in users or anonymously.
create or replace function public.ai_spend_since(since timestamptz)
returns numeric language sql stable set search_path = public as $$
  select coalesce(sum(est_cost_usd), 0) from public.ai_calls where created_at >= since;
$$;
revoke execute on function public.ai_spend_since(timestamptz) from public, anon, authenticated;
grant execute on function public.ai_spend_since(timestamptz) to service_role;
