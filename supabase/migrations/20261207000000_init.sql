-- Primer initial schema.
-- One learner today, but every user-owned table carries user_id with row-level
-- security, so Partner Mode and a future second learner need no migration.
-- Client ids are text (generated on the phone) so offline-created rows keep their id
-- when they sync.

create extension if not exists pgcrypto;

-- ─── Profiles and learner model ────────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Ivan',
  partner_name text not null default '小雨',
  role text not null default 'learner' check (role in ('learner', 'partner')),
  learner_id uuid references auth.users(id) on delete cascade, -- for partners: whose learner they help
  active_lang text not null default 'zh',
  target_retention numeric not null default 0.9,
  new_cards_per_day int not null default 15,
  daily_minutes int not null default 15,
  pinyin_mode text not null default 'tap',
  voice_prefs jsonb not null default '{}'::jsonb,
  timezone text not null default 'America/New_York',
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.learner_model (
  user_id uuid primary key references auth.users(id) on delete cascade,
  est_level text not null default 'B1',
  hsk_band int not null default 4,
  known_word_count int not null default 0,
  skill_scores jsonb not null default '{}'::jsonb,
  weak_points jsonb not null default '[]'::jsonb,
  structures_used jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- ─── Shared reference data (readable by every signed-in user) ─────────────────
create table public.lexicon (
  id bigint generated always as identity primary key,
  simplified text not null,
  traditional text,
  pinyin text,
  definitions jsonb not null default '[]'::jsonb,
  hsk_level int,
  frequency_rank int,
  tags text[] not null default '{}',
  unique (simplified, pinyin)
);
create index lexicon_simplified_idx on public.lexicon (simplified);

create table public.patterns (
  id text primary key,
  pattern text not null,
  level int,
  meaning text,
  usage_notes text,
  register text,
  examples jsonb not null default '[]'::jsonb,
  data jsonb not null default '{}'::jsonb
);

create table public.stories (
  id text primary key, -- slug
  slug text unique not null,
  lang text not null default 'zh',
  title text not null,
  theme_tags text[] not null default '{}',
  level_band text,
  bible jsonb not null,
  status text not null default 'complete',
  updated_at timestamptz not null default now()
);

create table public.characters (
  id text primary key, -- `${story}:${character}`
  story_id text references public.stories(id) on delete cascade,
  name text not null,
  bio text,
  speech_style text,
  voice_id text,
  portrait_url text,
  companion_skill text
);

create table public.news_items (
  id text primary key,
  source text not null,
  outlet_type text not null,
  url text not null unique,
  title text not null,
  published_at timestamptz,
  topic text,
  original_excerpt text check (char_length(original_excerpt) <= 240),
  graded_versions jsonb not null default '[]'::jsonb,
  questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

-- ─── Per-user learning data ───────────────────────────────────────────────────
create table public.lexicon_user (
  user_id uuid not null references auth.users(id) on delete cascade,
  zh text not null,
  status text not null,
  hsk int,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, zh)
);

create table public.notes (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  lang text not null default 'zh',
  kind text not null check (kind in ('word','sentence','pattern','chunk','fast_speech','register')),
  payload jsonb not null,
  source text not null,
  source_ref text,
  dedupe_key text not null,
  tags text[] not null default '{}',
  hsk int,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create table public.cards (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  note_id text not null references public.notes(id) on delete cascade,
  card_type text not null,
  due timestamptz not null,
  stability double precision not null default 0,
  difficulty double precision not null default 0,
  elapsed_days double precision not null default 0,
  scheduled_days double precision not null default 0,
  learning_steps int not null default 0,
  reps int not null default 0,
  lapses int not null default 0,
  state int not null default 0,
  last_review timestamptz,
  suspended boolean not null default false,
  leech boolean not null default false,
  created_at timestamptz not null default now()
);
create index cards_due_idx on public.cards (user_id, due) where not suspended;

create table public.review_logs (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  card_id text not null references public.cards(id) on delete cascade,
  rating int not null check (rating between 1 and 4),
  suggested_rating int,
  response_ms int,
  answer_payload jsonb,
  feedback_id text,
  fsrs_before jsonb,
  fsrs_after jsonb,
  reviewed_at timestamptz not null default now()
);
create index review_logs_user_time_idx on public.review_logs (user_id, reviewed_at);

create table public.story_runs (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  story_id text not null,
  current_chapter text,
  current_beat int not null default 0,
  choices jsonb not null default '{}'::jsonb,
  flags jsonb not null default '{}'::jsonb,
  meters jsonb not null default '{}'::jsonb,
  data jsonb not null default '{}'::jsonb,
  outcome text,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.character_memory (
  id text not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  character_id text not null,
  story_slug text,
  facts jsonb not null default '[]'::jsonb,
  relationship jsonb not null default '{}'::jsonb,
  learner_insights jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);

create table public.attempts (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  context text not null,
  prompt text,
  response_text text,
  audio_url text,
  transcript text,
  scores jsonb,
  ref text,
  created_at timestamptz not null default now()
);

create table public.feedback (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  attempt_id text references public.attempts(id) on delete set null,
  level text not null check (level in ('micro','turn','pronunciation','report','weekly')),
  items jsonb not null,
  shown_at timestamptz not null default now(),
  acted_on boolean
);

create table public.error_log (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  error_type text not null,
  pattern_or_sound text not null,
  example text,
  correction text,
  count int not null default 1,
  hits_since_last_error int not null default 0,
  last_seen timestamptz not null default now(),
  status text not null default 'active' check (status in ('active','improving','fixed')),
  source text not null default 'engine',
  unique (user_id, pattern_or_sound)
);

create table public.sessions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  date date not null,
  plan jsonb not null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  minutes numeric,
  mood text,
  completed_steps int not null default 0
);

create table public.partner_recordings (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,   -- the learner
  recorded_by uuid not null references auth.users(id) on delete cascade, -- the partner
  sentence text not null,
  audio_url text,
  notes text,
  created_at timestamptz not null default now()
);

create table public.partner_ratings (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  rated_by uuid not null references auth.users(id) on delete cascade,
  attempt_id text references public.attempts(id) on delete cascade,
  rating text not null check (rating in ('native','bit_off','very_off')),
  checklist jsonb not null default '[]'::jsonb,
  note text,
  audio_url text,
  created_at timestamptz not null default now()
);

create table public.partner_invites (
  token text primary key,
  learner_id uuid not null references auth.users(id) on delete cascade,
  accepted_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days'
);

create table public.life_hooks (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  event text not null,
  date date,
  status text not null default 'planned',
  generated_chapter jsonb,
  created_at timestamptz not null default now()
);

create table public.ai_calls (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  route text not null,
  provider text not null,
  model text not null,
  input_units numeric not null default 0,
  output_units numeric not null default 0,
  est_cost_usd numeric not null default 0,
  latency_ms int,
  ok boolean not null default true,
  created_at timestamptz not null default now()
);
create index ai_calls_created_idx on public.ai_calls (created_at);

-- ─── Row-level security ───────────────────────────────────────────────────────
alter table public.profiles enable row level security;
alter table public.learner_model enable row level security;
alter table public.lexicon enable row level security;
alter table public.patterns enable row level security;
alter table public.stories enable row level security;
alter table public.characters enable row level security;
alter table public.news_items enable row level security;
alter table public.lexicon_user enable row level security;
alter table public.notes enable row level security;
alter table public.cards enable row level security;
alter table public.review_logs enable row level security;
alter table public.story_runs enable row level security;
alter table public.character_memory enable row level security;
alter table public.attempts enable row level security;
alter table public.feedback enable row level security;
alter table public.error_log enable row level security;
alter table public.sessions enable row level security;
alter table public.partner_recordings enable row level security;
alter table public.partner_ratings enable row level security;
alter table public.partner_invites enable row level security;
alter table public.life_hooks enable row level security;
alter table public.ai_calls enable row level security;

-- Is the current user the accepted partner of `learner`?
create or replace function public.is_partner_of(learner uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'partner' and p.learner_id = learner
  );
$$;

-- Reference data: any signed-in user can read; writes only via the secret key (bypasses RLS).
create policy "read lexicon" on public.lexicon for select to authenticated using (true);
create policy "read patterns" on public.patterns for select to authenticated using (true);
create policy "read stories" on public.stories for select to authenticated using (true);
create policy "read characters" on public.characters for select to authenticated using (true);
create policy "read news" on public.news_items for select to authenticated using (true);

-- Profiles: own row; partners can read their learner's profile (for partner name, sentences).
create policy "own profile" on public.profiles for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "partner reads learner profile" on public.profiles for select to authenticated
  using (public.is_partner_of(id));

-- Owner-only tables (generated policies keep this block short and uniform).
do $$
declare t text;
begin
  foreach t in array array['learner_model','lexicon_user','notes','cards','review_logs','story_runs',
                           'character_memory','feedback','error_log','sessions','life_hooks']
  loop
    execute format(
      'create policy "owner all" on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t);
  end loop;
end $$;

-- Attempts: owner full access; partner may read (to rate them).
create policy "owner all" on public.attempts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "partner reads attempts" on public.attempts for select to authenticated
  using (public.is_partner_of(user_id));

-- Partner recordings and ratings: visible only to the learner and the partner who made them.
create policy "learner or recorder" on public.partner_recordings for select to authenticated
  using (owner_id = (select auth.uid()) or recorded_by = (select auth.uid()));
create policy "partner records" on public.partner_recordings for insert to authenticated
  with check (recorded_by = (select auth.uid()) and (owner_id = (select auth.uid()) or public.is_partner_of(owner_id)));
create policy "recorder deletes" on public.partner_recordings for delete to authenticated
  using (recorded_by = (select auth.uid()) or owner_id = (select auth.uid()));

create policy "learner or rater" on public.partner_ratings for select to authenticated
  using (owner_id = (select auth.uid()) or rated_by = (select auth.uid()));
create policy "partner rates" on public.partner_ratings for insert to authenticated
  with check (rated_by = (select auth.uid()) and public.is_partner_of(owner_id));

create policy "learner manages invites" on public.partner_invites for all to authenticated
  using (learner_id = (select auth.uid())) with check (learner_id = (select auth.uid()));

-- ai_calls: users may read their own spend; inserts come from the server's secret key.
create policy "read own ai calls" on public.ai_calls for select to authenticated
  using (user_id = (select auth.uid()));

-- New auth users get a profile row automatically.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  insert into public.learner_model (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Private storage bucket for audio (TTS cache, recordings). Paths start with the user id.
insert into storage.buckets (id, name, public) values ('audio', 'audio', false) on conflict do nothing;
create policy "own audio read" on storage.objects for select to authenticated
  using (bucket_id = 'audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own audio write" on storage.objects for insert to authenticated
  with check (bucket_id = 'audio' and (storage.foldername(name))[1] = (select auth.uid())::text);
