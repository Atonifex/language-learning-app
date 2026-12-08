# Primer

A Mandarin tutor that feels like a story you can't put down. Built for one learner (Ivan: B1 / HSK 4, aiming for natural male-register Mandarin before visiting his partner's family in Anhui). Spanish sits behind a toggle.

Named after the *Young Lady's Illustrated Primer* in Neal Stephenson's *The Diamond Age*: a Narrator who knows you, stories that bend to your life, companions who each teach a skill, and a human (your partner) who can voice the characters.

## What's inside

| Area | What it does |
|---|---|
| **Today + Daily 15** | Narrator line, one big Start button, current story's cliffhanger. Warm-up cards, a story segment, an Upgrade Report and an accent micro-drill, resumable at any point |
| **Feedback Engine** | Every answer gets what was right, what to change, and how a native would say it. Chips under each spoken line, Upgrade Reports, Weekly Reports, an error log that tracks fixes until they stick |
| **Stories** | 3 complete stories (Meet the Family, Chengdu After Dark, The Shanghai Deal) and 4 outlined. 9 beat types, choices that matter later, live voice scenes, Primer Tales, character memory, Story Remix |
| **Mini-games** | 19 games (tone sniper, haggle, debate corner, family tree, speed decoder...) inside stories and in the Arcade |
| **Flashcards** | FSRS scheduling, 8 card types, Rip Through swipe mode, variable-ratio rewards, Pleco import with Sort the Pile triage |
| **Accent Lab** | Our own tone grader from pitch tracking, pitch tuner, 11 drill sets, shadowing, fast-speech decoder, intonation, family-accent listening |
| **News Desk** | 3 stories a day from 7 Chinese-language outlets, rewritten at B1 and B2, with questions and a voice discussion |
| **Partner Mode** | Partner records lines and rates your pronunciation; her voice replaces TTS in stories |
| **Progress** | Skills radar, words known, structures used, accent trend, can-do checklist, Life Hooks |

## Run it

```bash
npm install
cp .env.example .env.local   # every key is optional
npm run dev                  # http://localhost:3000
```

With no keys, every provider runs on a built-in mock (top bar shows **MOCK**), so the whole app works offline-first from IndexedDB. Add keys one at a time following [docs/LIVE_TEST_PLAN.md](docs/LIVE_TEST_PLAN.md).

| Key | Unlocks |
|---|---|
| `ANTHROPIC_API_KEY` | Feedback, story generation, reports, news grading |
| `OPENAI_API_KEY` | Live voice scenes (Realtime, `gpt-realtime-2.1-mini`) |
| `AZURE_SPEECH_KEY`, `AZURE_SPEECH_REGION` | Neural male voices, pronunciation scores |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` | Sign-in, cloud sync, Partner Mode |
| `CRON_SECRET` | Daily News Desk job |
| `PRIMER_OWNER_EMAILS` | Who may use the paid AI routes once deployed (your sign-in email) |
| `PRIMER_SIGNING_SECRET` | Signs Story Remix / Life Hook chapters and voice-session tickets |

Cost guards: `DAILY_AI_BUDGET_USD` (default 3) and `MONTHLY_AI_BUDGET_USD` (default 60). Past the cap, AI routes return 402 and the app says so.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js 16 (Turbopack) |
| `npm run lint` · `npm run typecheck` · `npm test` | ESLint, tsc, Vitest |
| `npm run e2e` | Playwright on a mobile viewport |
| `npm run content:validate` | zod + cross-reference checks on all stories and curriculum |
| `npm run content:sync` | Upsert stories, characters and patterns to Supabase |
| `npm run eval:feedback` · `npm run eval:story` | Feedback precision/recall and story validator pass rate (live with keys, mock without) |
| `npm run data:lexicon` | Rebuild `data/lexicon/` from CC-CEDICT and HSK 3.0 |
| `npm run pleco:analyze -- <file>` | Counts for a Pleco export (never prints definitions) |
| `npm run db:types` | Regenerate Supabase types (needs `supabase login`) |

## How it's built

- **Local-first.** IndexedDB (Dexie) is the source of truth on the phone; a sync queue pushes to Supabase Postgres (RLS on every table) when signed in. Locally (`npm run dev`) and in mock mode no sign-in is needed. Deployed with real keys, the AI features are owner-only: sign in with an email listed in `PRIMER_OWNER_EMAILS` (cards, stories already loaded and offline review still work signed out).
- **Mocks behind every provider**, so every feature is testable without keys.
- **Claude** via structured outputs (`output_config.format` + zod, one retry). Fast tier `claude-haiku-5-5`, strong tier `claude-sonnet-5-5`.
- **Only short-lived voice tokens reach the phone.** Realtime sessions take a story position, never a prompt; the server builds the instructions.
- **Content is JSON** under `content/<lang>/`, validated by zod and audited for language, culture and engagement (see `docs/audit-*.md`).

Docs: [PLAN](docs/PLAN.md) (architecture, milestones) · [LEARNINGS](docs/LEARNINGS.md) (decisions) · [API_NOTES](docs/API_NOTES.md) (verified API shapes) · [LIVE_TEST_PLAN](docs/LIVE_TEST_PLAN.md) · [BUILD_SPEC](docs/BUILD_SPEC.md) · [IDEAS](docs/IDEAS.md)

## Add a story

1. Copy a skeleton (e.g. `content/zh/stories/road-to-lhasa/src/`) to `content/zh/stories/<slug>/src/`: `meta.json` (title, premise, cast with voices and speech styles, target patterns) plus `act-1.json` … `act-5.json` (12–18 chapters in total).
2. Follow `docs/briefs/story-writing-guide.md`: B1–B1+ Chinese, male register for "you" lines, a speak or live scene plus a challenge or choice in every chapter, a cliffhanger at the end, no more than ~90 s without Ivan acting.
3. `npx tsx scripts/build-bible.ts <slug>` assembles `bible.json`; `npm run content:validate` must end with "content OK".
4. Have it reviewed by someone who didn't write it (the language/culture and engagement rubrics are in `docs/BUILD_SPEC.md`, results in `docs/audit-*.md`).
5. `npm run content:sync` pushes it to Supabase (optional; the app reads content from disk).

## Data and licences

- Dictionary: CC-CEDICT (CC BY-SA 4.0). HSK 3.0 word list (MIT). See `data/lexicon/LICENSES.md`.
- Pleco exports contain Pleco's licensed dictionary definitions. They stay on the device and in git-ignored `data/private/`; only words and categories are used.
- News: titles, links and short excerpts only; graded versions are original text.
