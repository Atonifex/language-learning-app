# Primer build plan

## Architecture in one picture
```
Phone (PWA, Chrome on Galaxy S26)          proxy.ts: owner gate on paid /api routes
  IndexedDB (Dexie): profile, lexicon, notes, cards, reviews, attempts, feedback,
                     error log, sessions, story runs, character memory, audio cache
  Service worker (Serwist): app shell precache, TTS audio cache-first, offline page
  sync queue ──POST /api/sync──▶ Supabase Postgres (RLS)          [when signed in]
Next.js 16 route handlers (Vercel)
  server/ai/text.ts      Claude (structured outputs) or mock  ─┐
  server/ai/budget.ts    daily/monthly caps, ai_calls ledger   ├─ every call logged
  server/speech/azure.ts TTS, pronunciation assessment, tokens ─┤
  server/realtime        OpenAI Realtime client secrets        ─┘
  server/feedback        Feedback Engine (5 layers)
  server/story           Story Engine v2 (bibles + runtime generation + validator)
  lib/session            Daily 15 planner (runs on the phone, pure)
  server/news            News Desk ingestion + grading (Vercel Cron)
```

## Key decisions (details in LEARNINGS.md)
1. **Local-first data.** The phone is the source of truth for the current session; Supabase is the sync target. This makes "open in < 2 s", offline review and "resume exactly where you stopped" simple, and every feature runs with no Supabase.
2. **Mocks behind every provider.** `generateJson` takes a `mock`; speech and realtime return mock results without keys. The UI shows a MOCK badge.
3. **Structured outputs, not tool forcing**, for Claude (5.5 models reject forced tool_choice and temperature).
4. **Realtime GA** with `gpt-realtime-2.1-mini` (the mini model named in the spec shuts down 2027-01-20).
5. **Tone grading is ours.** Azure gives no tone or prosody scores for zh-CN, so pitch contours (pitchy) drive tone feedback.
6. **ts-fsrs 5.4.2** (FSRS-6, stable API) instead of 6.x, which needs Node 24 and changed its whole API.
7. **Serwist Turbopack** integration (`@serwist/turbopack`), because the webpack plugin doesn't run in Next 16 builds.

## File tree (main parts)
```
app/(app)/            Today, cards, story, accent, more (news, progress, settings, arcade, talk)
app/api/              route handlers (feedback, story, cards, speech, realtime, news, sync, status, cron)
components/           ui primitives, zh text, shell, feature components
lib/schemas/          zod contracts (single source of truth)
lib/local/            Dexie DB, profile, sync
lib/srs/              FSRS wrapper, card factory, rating suggestion, rewards
lib/zh/               segmentation, pinyin, tones, known-word ratio
lib/audio/            speak, recorder, wav, pitch
server/               ai, speech, realtime, db, feedback, story, news, http (owner gate), security (signing)
content/zh/           curriculum + stories (bibles), content/es/ Spanish stories
supabase/migrations/  SQL with RLS
evals/                feedback + story evals (live keys)
tests/                unit setup, e2e (Playwright)
```

## Milestones
| # | Milestone | Status |
|---|---|---|
| M0 | Foundation: deps, schemas, providers + mocks, Supabase, PWA shell | done |
| M1 | Flashcards: FSRS, 8 card types, Rip Through, Pleco import + triage, rewards | done |
| M2 | Feedback core: engine, Upgrade Report, error log, pronunciation, evals | done (live eval pending keys) |
| M3 | Story Engine v2: narrator, player, challenges, live scenes, memory | done (WebRTC untested without key) |
| M4 | Content: curriculum + 3 full + 4 skeleton stories, audited | done |
| M5 | Accent Lab: tuner, drills, shadowing, fast speech, family accent | done |
| M6 | Daily 15 + Today screen, onboarding (Narrator + placement) | done |
| M7 | News Desk, Partner Mode, Progress, Life Hooks, Settings | done |
| M8 | Hardening: tests, e2e, audits, docs, PR | done (live-key tests pending, see LIVE_TEST_PLAN) |
