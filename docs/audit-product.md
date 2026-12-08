# Product audit: spec coverage, Definition of Done, top gaps

Auditor: Product Auditor (BUILD_SPEC subagent row 13, read-only). Branch `primer-v1` at `7fb7690`, 2026-12-08.
Inputs: `docs/BUILD_SPEC.md` (all of it, with a focus on 6.1-6.11, the curriculum, the story library, cost guards and the testing and DoD section), `docs/PLAN.md`, `docs/LEARNINGS.md`, `docs/API_NOTES.md` and `docs/audit-*.md`.

**Method**
- Read the implementing code for every spec bullet.
- Ran `lint`, `typecheck` and `test` in the repo. Ran `next build` in a clean copy of HEAD, so the shared `.next` was not touched.
- Ran `content:validate`, `eval:feedback` and `eval:story` in mock mode, then restored the two report files the evals rewrite.
- Drove the app with Playwright at 412 x 915 against `PRIMER_FORCE_MOCKS=1 next start -p 3113`, using the existing `.next` build from 23:46. Screens and flows covered:
  - a crawl of 26 screens;
  - onboarding (Meet the Narrator, then placement through to the summary);
  - three Meet the Family chapters, including a mocked live scene, ending in Upgrade Reports that add cards;
  - a Life Hook, a Story Remix, a News Desk story, Free Talk, the Weekly Report and Settings;
  - an offline check with the service worker active;
  - a mocked-clock run of five Daily 10 sessions across 7 days.
- Ran the repo's e2e specs against the same server. The server is stopped.

Note: other agents were editing the working tree during this audit (34 modified files, and `docs/audit-security.md` round 2). The findings describe HEAD `7fb7690` and the 23:46 build.

Status key: **Done** = implemented and reachable in the UI. **Partial** = something is missing (stated). **Missing** = not built. **Changed** = changed on purpose, with a cited decision.

---

## 1. Coverage table

### 6.1 Onboarding
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 1 | Under 15 min, skippable, resumable | Done | `components/onboarding/hub.tsx`, `onboarding-state.ts`; Today shows a nudge until done |
| 2 | Meet the Narrator: voice intro; partner name, ranked goals, minutes, pinyin, voice gender | Done | `components/onboarding/narrator/narrator-flow.tsx`, `goal-ranker.tsx` (walked through end to end) |
| 3 | Yes/no word grid with fake-word traps | Done | `lib/placement/grid.ts`, `fake-words.ts`, `estimate.ts` (Meara correction; tested: 42% false alarms gave a conservative estimate) |
| 4 | 3 listening clips at rising difficulty | Done | `components/onboarding/placement/listening.tsx`, `lib/placement/items.ts` |
| 5 | 1 short reading | Done | `placement/reading.tsx` |
| 6 | 60 s speaking sample scored by Azure and Claude | Partial | Scored by Claude (`server/placement/speaking.ts`) plus the Feedback Engine on the browser transcript. Azure never scores this sample; it scores only the read-aloud lines |
| 7 | 3 read-aloud sentences as the accent baseline | Done | `placement/read-aloud.tsx` (refs `accent:baseline:*` feed the accent trend) |
| 8 | Output: learner_model, first error_log entries, one-screen Narrator summary | Done | `lib/placement/save.ts`, `learner-model.ts`, `summary.ts`, `placement/summary-view.tsx` |
| 9 | Sort the Pile: Pleco `.txt` parser (tab, `//` categories, delimited variant) and fixtures | Done | `lib/pleco/parse.ts` (adds XML: LEARNINGS M0 "Pleco export is XML"), `tests/fixtures/pleco/` |
| 10 | Dedupe; estimate from ~40 stratified words; >90% known, <50% later, middle band to triage | Done | `lib/pleco/triage.ts`, `import.ts` (Jeffreys smoothing: LEARNINGS M1-M7) |
| 11 | Swipe triage (4 directions, audio, progress bar, stoppable) | Done | `components/onboarding/sort-pile/triage-step.tsx` (e2e "Sort the Pile" passes) |
| 12 | Relevance boost (family, travel, food, business, feelings) | Done | `lib/pleco/triage.ts` |
| 13 | Kept words become notes, with 2 Claude example sentences each | Done | `lib/pleco/examples.ts`, `server/cards/examples.ts` (background batches) |
| 14 | End screen "You know about N words. M queued. Up to 15 new a day." | Done | `sort-pile/done-step.tsx` |

### 6.2 Today and the Daily 15
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 15 | Narrator line that references the last session | Done | `lib/session/today.ts` `narratorLineForToday`; day 6 of the simulation: "上次你的半三声还差一点儿火候…" |
| 16 | Big Start button, current story card with cliffhanger, quick modes (Rip, Accent, News, Free Talk, Arcade) | Done | `components/today/today-screen.tsx`, `story-card.tsx` ("Last time…"), `quick-modes.tsx` |
| 17 | Server session planner from due cards, error log, story position, mood and minutes | Changed | Runs client-side as a pure function (`lib/session/planner.ts`, `inputs.ts`), in line with LEARNINGS M0 "Local-first data". `docs/PLAN.md` still lists `server/planner`, which does not exist |
| 18 | Default plan 4/7/2/2; story segment with ≥2 challenges and ≥1 speaking turn | Done | `planner.ts` `ALLOC`, `lib/session/segment.ts` |
| 19 | Compress to 5 or 10 minutes; bonus round afterwards | Done | `components/session/mood-check.tsx`, `end-screen.tsx` |
| 20 | Save after every step; reopen exactly there | Done | `lib/session/store.ts`; e2e "reload mid-session lands on the same step and beat" passes |
| 21 | End screen: what got better, a sentence for his partner tonight, next-chapter tease | Done | `end-screen.tsx`. Thin in mock mode: the same "tonight" sentence 5 days running (see §4) |

### 6.3 Flashcards
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 22 | FSRS at 0.9 retention (adjustable), 15 new a day, fuzz, load balancing | Done | `lib/srs/fsrs.ts` (ts-fsrs 5.4.2: LEARNINGS M0) |
| 23 | 7 card types (cloze, listening, say it, pattern, tone, register, fast speech) | Done | `lib/schemas/srs.ts` `CardType` (plus recognition), `components/cards/*-card.tsx` |
| 24 | Rip Through: swipes, autoplay, combo, sounds and haptics, misses return | Done | `components/cards/rip-through.tsx` (e2e combo test passes) |
| 25 | Suggested rating with a one-tap override | Done | `lib/srs/suggest.ts`, `review-session.tsx` |
| 26a | Leeches: auto-suspend at 8 lapses, mnemonic, fresh example | Done | `lib/srs/leech.ts`, `server/cards/leech.ts`, `components/cards/leech-panel.tsx` |
| 26b | Leeches: placement in the next story chapter | Missing | The `leech:story` tag is set (`lib/srs/leech.ts:14`), but nothing in `server/story` or `lib/story` reads it |
| 27 | Card back: audio, pinyin, literal gloss, usage note, link to the source | Partial | `components/cards/parts.tsx:173-180`: news cards link to `/more/news` (**404**; it should be `/news`), and story cards link to `/story`, not the scene |
| 28 | Automatic cards from Upgrade Reports, starred words and the error log, always deduped | Partial | Reports: automatic (`components/story/upgrade-report.tsx:40`). Starred words become cards only when the Cards tab is opened (`app/(app)/cards/page.tsx:40`); a Today-only user never gets them. Error-log items become cards only through game misses |
| 29 | Monthly FSRS re-optimize | Changed | The button only queues a request (`components/settings/fsrs.ts`). No browser optimizer exists (API_NOTES "UNVERIFIED" item 3), which is the spec's own fallback ("log it as a later task") |

### 6.4 Story Engine v2
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 30 | zod-validated bible (meta, cast, curriculum targets, 5 acts) | Done | `lib/schemas/story.ts`, `content/zh/stories/*/bible.json`, `content:validate` OK |
| 31 | 5-act shape, 12-18 chapters of 5-8 min, each ending on a hook | Done | 15/15/16 chapters complete, 14 per skeleton; a cliffhanger beat in every chapter |
| 32a | Beat types: narration, dialogue with audio, choice in Chinese, live scene, challenge, Primer Tale, cliffhanger | Done | `components/story/beats.tsx`, `story-player.tsx` |
| 32b | Optional narration illustration (image generation behind a flag) | Missing | `server/env.ts:31` defines `imagesEnabled`; nothing calls it |
| 33 | Hybrid authoring: Claude writes scene prose at runtime, adapted to the learner model; validator with regeneration; pre-generate the next chapter | Partial | Validator, retries and prefetch exist (`server/story/validate.ts`, `generate.ts`, `lib/story/client.ts`). But the 3 complete stories have only **4 `generated` beats in total** (1/1/2), so almost no runtime adaptation happens. No LEARNINGS entry records this |
| 34 | 2-3 branch points; flags and meters change outcomes | Done | 3 per story; `lib/story/run.ts` `requires`; traced in audit-engagement |
| 35 | Companions stay in persona, remember facts, Free Talk (text or voice), relationship meter | Done | `components/realtime/free-talk.tsx`, `lib/memory/store.ts`, `/talk` (companions unlock as he meets them) |
| 36 | Live scene: goal, success criteria, hint (simpler Chinese, then English), recasts, turn summary, 4-min cap | Done | `components/realtime/live-scene.tsx` (played in mock text mode; WebRTC untested without a key, per PLAN) |
| 37 | Difficulty dial: word substitution, speech rate 0.85-1.1, pinyin, hints | Partial | `lib/story/difficulty.ts` moves rate, pinyin and hints. **No word substitution** |
| 38 | Romance rules (stated adult ages, fade to black) | Done | Every cast member has an age; `server/story/validate.ts` content rules |
| 39 | Finishing a story unlocks a Tale entry, postcard, Companion and phrase pack | Partial | `lib/story/run-store.ts:54-62` grants them. **Bug**: `components/story/library.tsx:157-158` calls `.join(", ")` on arrays of objects, so "Collected" shows `[object Object]`. The phrase pack is only a label and creates no notes |
| 40 | Agency: Story Remix (3 chapters), Debate and Retell | Done | `server/story/remix.ts` (Remix played end to end), `components/games/debate-corner.tsx`, `retell.tsx` |

### 6.5 Mini-games
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 41 | All 15 games, inside stories and in the Arcade | Done | `components/games/registry.tsx` (15 plus 4 extras) |
| 42 | ≤ 90 s each | Partial | Phone Call is 120 s (`registry.tsx:33`) |
| 43 | Immediate feedback with the why; results go to FSRS and the error log | Done | `components/games/learning-hooks.ts` via `kit.tsx` |

### 6.6 Feedback Engine
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 44 | One service and one zod schema | Done | `server/feedback/engine.ts`, `lib/schemas/feedback.ts` |
| 45 | Micro: right/wrong, answer with audio, one-line why, sound and haptic | Done | `components/feedback/micro-feedback.tsx` |
| 46 | Turn chips (green/amber/red, async, tap for detail); in-scene recast | Done | `components/feedback/turn-chips.tsx`, `components/story/turn-chips.tsx` |
| 47 | Pronunciation: per-character colour, tone contour vs target, one tip | Changed | Azure gives no tone or prosody score for zh-CN, so tone comes from our own pitch grader (LEARNINGS M0, API_NOTES). `components/feedback/pronunciation-view.tsx`, `lib/accent/tones.ts` |
| 48 | Upgrade Report: ≤3 priorities, each with said / corrected / native / B2 / why / audio / scored re-attempt / auto cards, plus one thing done well | Done | `components/feedback/upgrade-report-view.tsx`, `components/story/upgrade-report.tsx` ("✓ 2 cards added" seen after each chapter) |
| 49 | Weekly Report in the Narrator's voice | Done | `components/feedback/weekly-report-view.tsx`, reached via More → Progress → "Write this week's report" |
| 50 | Feedback item schema | Done | `lib/schemas/feedback.ts` |
| 51 | Rules: rank, cap of 3, <0.6 confidence shown as a suggestion, variants, specific praise, register lens | Done | `server/feedback/rules.ts`, `rules.test.ts` |
| 52 | Track whether each fix sticks (active → improving → fixed) | Partial | The state machine exists (`lib/feedback/error-log.ts`). But `recordPatternSuccesses` (line 134) has **no callers**. Correct uses count only from Upgrade Report re-attempts and accent drills, never from story turns, live scenes, Free Talk or cards. Grammar items stay "active". In the 5-day simulation the end screen said "No error moved status today" every day |
| 53 | Evals: ≥60 fixtures, a runner reporting precision and recall | Done | `evals/feedback/` (95 fixtures). Mock numbers in §3; no live run yet (no key) |

### 6.7 Accent Lab
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 54 | Pitch Tuner: semitones, per-syllable alignment, A/B replay, loop | Done | `components/accent/pitch-tuner.tsx`, `practice-panel.tsx` |
| 55 | Drill sets (half third, 3-3, 一/不, neutral, ü, -n/-ng, b/d/g with the tissue test, e, -i, 2 vs 3) | Done | `content/zh/curriculum/accent-drills.json` (11 sets), `app/(app)/accent/drill` |
| 56 | Shadowing: 5-10 s story clips, male voice, 3 speeds | Done | `app/(app)/accent/shadow`, `lib/accent/shadow.ts` (0.8 / 0.9 / 1.0) |
| 57 | Fast-speech library, audited | Done | `content/zh/curriculum/fast-speech.json` (28), covered by audit-language |
| 58 | Intonation | Done | `app/(app)/accent/intonation`, `lib/accent/intonation.ts` |
| 59 | Family-accent listening through SSML (recognition only) | Done | `app/(app)/accent/family`, `lib/accent/ssml.ts`, `family.ts` |
| 60 | Male model voice by default; a note on partner recordings | Done | `components/accent/voice-picker.tsx`, Settings |
| 61a | Accent score charted weekly (Azure accuracy) | Done | `app/(app)/accent/page.tsx`, `lib/accent/score.ts` |
| 61b | LLM nativeness rating in the accent score | Missing | `lib/accent/score.ts:4,15` weights `nativeness`, but nothing produces it |

### 6.8 Register
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 62 | Add / reduce / keep lists | Done | `content/zh/curriculum/packs/` male-register (47 items), register lens in `server/feedback/rules.ts` |
| 63 | Context: elders, friends, business | Done | packs plus story casts |
| 64 | Register meter in the Upgrade Report; male Companions model the register | Done | `components/feedback/register-meter.tsx` (seen in every chapter report) |

### 6.9 News Desk
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 65 | Daily cron; 5-8 sources, balanced | Done | `vercel.json` cron, `server/news/sources.ts` (7 outlets, 10 feeds). Feeds returned 403 in the sandbox (LEARNINGS) |
| 66 | Topics, including local Anhui, Shanghai and Chengdu | Done | `server/news/text.ts` `LOCAL_KEYWORDS` |
| 67 | 3 a day, ≤2-sentence excerpt, graded B1 and B2, key words, 3 questions, 1 prompt, Read the original | Done | `server/news/grade.ts`, `ingest.ts`, `components/news/reader.tsx` |
| 68 | Tap-to-define, star, 2-min Narrator discussion, English background toggle | Done | `components/news/discussion.tsx` (browser dictation or typing; not Realtime) |
| 69 | Outlet type stated neutrally | Done | `sources.ts` `outletType`, shown in the reader |

### 6.10 Partner Mode
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 70 | Magic-link invite (partner role); recording queue (30 most-used), rate attempts, voice character lines | Partial | Built (`app/partner`, `components/partner/*`, `app/api/partner/*`), but it needs Supabase sign-in, so it has **no mock path and no e2e**. "Attempts to rate" leaves out most of his speech, because story turns, live scenes, Free Talk and Say It cards never write `attempts`; only accent, news, placement and Life Hooks do (`lib/accent/log.ts:85`, `components/news/news-store.ts:62`) |
| 71 | Weekly 10-min accent check (3 passages, checklist and free text) | Done | `components/partner/passages.ts`, `partner-home.tsx` |
| 72 | Her ratings enter the error log with high confidence; recordings private to the two of them | Done | `lib/progress/partner-merge.ts`; RLS and storage policies (audit-security) |

### 6.11 Progress, Life Hooks, Settings
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 73 | Progress: radar, words known, structures used unprompted, accent trend, minutes, story progress, can-do list | Partial | `components/progress/progress-view.tsx` renders them all. But the **learner model is never recomputed**: only placement and Pleco import write it (`lib/placement/save.ts:24`, `lib/pleco/import.ts:159`), so the radar is frozen while the screen says "updated after each session". The structures list stays empty because of #52 |
| 74 | Life Hooks: event → 5-min rehearsal chapter; the Narrator asks in Chinese how it went | Done | `app/(app)/more/life-hooks`, `server/story/lifehook.ts`, `components/today/debrief-card.tsx` (created and played) |
| 75 | Settings: partner name, voices, pinyin, retention, new cards a day, spend, JSON/CSV export, FSRS button | Done | `components/settings/settings-view.tsx` |

### Curriculum framework
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 76 | Can-do goals, each a checklist item and a story target | Done | `content/zh/curriculum/can-do.json` (14), Progress checklist |
| 77 | About 80 structures, each with level, register, usage notes, 3 examples, mapped to HSK 3.0 and CEFR | Done | `patterns.json`: 85, all with ≥3 examples |
| 78 | 8 content packs | Done | `packs/`: 39-47 items each |
| 79 | HSK 3.0 research and sources | Done | `content/zh/curriculum/sources.md` |
| 80 | An auditor checked every item | Done | `docs/audit-language.md` (0 open severity-1) |

### Story library
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 81 | Story 1 见家长 (cast, ages, acts, branches, targets, culture) | Done | `content/zh/stories/meet-the-family/` (15 ch, 5 live scenes, 3 tales) |
| 82 | Story 2 成都夜话 | Done | `chengdu-after-dark/` (15 ch, tales 卧薪尝胆 and 完璧归赵) |
| 83 | Story 3 上海合伙人 | Done | `shanghai-deal/` (16 ch, tale 三顾茅庐) |
| 84 | 4 outlined stories as skeleton bibles | Done | road-to-lhasa, time-post-office, livehouse-brothers, mountain-school (14 ch each). Branch points are not yet choice beats (audit-engagement) |
| 85 | Side quests | Done | `side-quests.json` (all 10 in the spec), Story tab |
| 86 | ≥1 Primer Tale, relationship meters and 2-3 branches per story | Done | Bibles (1-3 tales, 3 branches each) |

### Cost and safety guards
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 87 | `DAILY_AI_BUDGET_USD` 3 / `MONTHLY_AI_BUDGET_USD` 60; `ai_calls` log | Done | `server/env.ts:28-29`, `server/ai/budget.ts`, `text.ts` |
| 88 | Past the cap: fall back to offline activities and say so | Partial | Routes return 402 with a message (`server/http/route.ts:102`). Only News discussion, Weekly Report and Life Hooks check `isBudget`; there is no app-wide banner or fallback |
| 89 | Realtime closes after 90 s of silence and caps at 15 min | Done | `server/realtime/openai.ts:26`, `lib/realtime/webrtc.ts` |
| 90 | Settings shows today's and this month's spend | Partial | Visible only to the signed-in owner once deployed (security fix H1/H2); no LEARNINGS entry |
| 91 | Rate-limit every route, validate every body, never log prompts | Done | `server/http/route.ts`, docs/audit-security.md |

### Testing and quality gates
| # | Spec bullet | Status | Evidence |
|---|---|---|---|
| 92 | Unit tests: FSRS, Pleco, zh utils, planner, validator, Feedback Engine, budget guard, rate limiter, news ingestion | Partial | 60 files / 523 tests pass. **No tests for the budget guard or the rate limiter** (`server/ai/budget.ts`, `server/http/route.ts`) |
| 93 | E2E: onboarding with fake mic; Pleco + 20 swipes; Daily 15 with interrupt and resume; story chapter → report cards; Rip 30 cards; offline; PWA; Partner Mode | Partial | Present: smoke (25 routes), Daily 15 and resume, cards (review, Rip combo, Sort the Pile). Missing: onboarding, story chapter, offline, PWA, Partner Mode; Rip never asserts 30 cards. In my run 28 pass and 2 fail (the uncommitted `cards.spec` review test, and the cron test because my server had no `CRON_SECRET`). As the audit ended, uncommitted `onboarding`, `offline`, `accent` and `a11y` specs appeared; they are not run or counted here |
| 94 | Evals at target | Partial | Feedback (mock) passes; story (mock) misses: see §3 |
| 95 | Performance budgets (Today < 2 s on throttled 4G, etc.) | Partial | Not measured. Today reached network-idle in about 2.1 s on unthrottled localhost |

### Status counts (98 rows)
| Done | Partial | Missing | Changed on purpose |
|---|---|---|---|
| 76 | 16 | 3 | 3 |

### Reachability (2 taps from Today or More)
Every feature is within 2 taps; the bottom tab bar is always on screen.

| Feature | Path | Taps |
|---|---|---|
| Daily 15 | Today → Start | 1 |
| Story / current chapter | Today → story card (or Story tab) | 1 |
| Rip Cards, Accent Lab, News, Free Talk, Arcade | Today quick modes | 1 |
| Accent tools (tuner, drills, shadow, fast speech, intonation, family) | Today → Accent Lab → tile | 2 |
| Card review, browse, leeches | Cards tab → Review / Notes / Leeches section | 1-2 |
| Sort the Pile | Cards tab → Import from Pleco | 2 |
| Onboarding | Today nudge (until done) | 1 |
| Progress, Life Hooks, Partner, Remix, Settings | More → tile | 1 |
| Weekly Report | More → Progress → button | 2 (+1 to generate) |
| Side quests | Story tab → quest | 2 |

After onboarding is finished, Today and More have no link to "Retake placement" (it lives only in the `/onboarding` hub). Minor.

---

## 2. Definition of Done

| DoD item | Result | Evidence |
|---|---|---|
| `lint`, `typecheck`, `test`, `build` with zero errors | **Pass** | eslint exit 0; tsc exit 0; vitest 60 files / 523 tests; `next build` in a clean copy of HEAD: compiled OK |
| Every feature in 6.1-6.11 works end to end against mocks | **Fail** | Verified against mocks: onboarding through placement summary, Daily 10/15 (5 simulated days, resume), 3 story chapters with choice, challenge and live scene → Upgrade Report + cards, Life Hook, Remix, News, Free Talk, Weekly Report, Settings, Sort the Pile (e2e). **Partner Mode cannot run without Supabase sign-in** (no mock path, no e2e). Learner-model updates (#73) and fix tracking (#52) do not happen |
| 3 complete + 4 skeleton stories validate; 0 severity-1 language issues; engagement ≥3 everywhere | **Pass** | `content:validate` → `content OK`; audit-language: 10 severity-1 found, all fixed; audit-engagement: every category ≥4 on complete stories after the fix round. Skeletons scored at premise level only |
| About 80 structures and all 8 packs | **Pass** | 85 patterns; 8 packs (39-47 items each); 14 can-dos; 28 fast-speech items; 11 drill sets |
| Feedback and story evals meet targets, or LEARNINGS explains | **Fail** | Feedback (mock): precision 100% / recall 88.7% (targets 90 / 80). Story (mock): first try **80% vs the 90% spec target**, known-share band 60%. `evals/story/report.md` quietly states the target as "≥ 70%", and LEARNINGS does not mention the gap. No live runs (no Anthropic key) |
| UX, security and product audits complete, top issues fixed | **Fail** | `docs/audit-ux.md` appeared, uncommitted, only as this audit ended; I did not review it. Security round 1 is fixed (commit `53357df`); round 2 is in progress (uncommitted). This product audit is new, and its top 5 are not fixed |
| Deployed to a Vercel preview; installable on Android Chrome | **Fail / not evidenced** | No deploy recorded. The manifest is valid (name, icons incl. maskable, standalone, shortcuts), the service worker is served at `/serwist/sw.js` and registers (checked). No installability e2e |
| README rewritten (what, setup, env vars, scripts, architecture, how to add a story) | **Partial** | `README.md` has no "how to add a story" section. The key table leaves out `PRIMER_OWNER_EMAILS` and `PRIMER_SIGNING_SECRET`, and "Sign-in is optional" is stale now that the owner gate exists |
| PLAN, LEARNINGS and audits committed; PR opened with summary, screenshots and a key list | **Fail** | No PR for `primer-v1` (GitHub REST query returns none). PLAN is stale (M6 "in progress", M8 blank, `server/planner`). LEARNINGS has no entries for the owner gate, the story-eval target or the onboarding decisions. A key list exists in `docs/LIVE_TEST_PLAN.md` §0 |

**Keys Ivan still needs** (from `.env.example` and LIVE_TEST_PLAN):
- `ANTHROPIC_API_KEY`
- `OPENAI_API_KEY`
- `AZURE_SPEECH_KEY` and `AZURE_SPEECH_REGION`
- `CRON_SECRET`
- `PRIMER_OWNER_EMAILS` (required once deployed with keys, or every AI route returns 401)
- `PRIMER_SIGNING_SECRET`
- The three Supabase values in Vercel (`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`). The local `.env.local` already has them; `/api/status` reports db live.
- Optional: `GEMINI_API_KEY`, which no code currently uses.

---

## 3. Script results (mock mode)

| Script | Result |
|---|---|
| `npm run content:validate` | `content OK`. 85 patterns. 8 packs (business 44, daily-life 39, family-etiquette 43, fast-speech 40, feelings-relationships 40, internet-language 42, male-register 47, travel 42). Can-do 14, fast-speech 28, accent drills 11. Stories: meet-the-family 15 ch / 170 beats / 3 tales; chengdu-after-dark 15 / 191 / 2; shanghai-deal 16 / 178 / 1; 4 skeletons at 14 / 58 / 2 each |
| `npm run eval:feedback` | 53 seeded + 42 must-not-flag. **Precision 100.0%** (target 90), **recall 88.7%** (target 80). Misses: g23, g24, g25, w07, r06, t10. False flags: none. Mock only: LEARNINGS rightly warns these are optimistic |
| `npm run eval:story -- --mock` | 10 beats. **First try 80%, final 80%** (2 fallbacks), **mean known share 89%**. 6 of 10 inside 85-95% (70%, 84%, 98% and 95%-edge cases outside). Spec target: ≥90% first try |

Both evals rewrite their `report.md`. I restored them with `git checkout` so this audit changes only this file.

---

## 4. Top 10 gaps, ranked by impact on Ivan's learning and engagement

| # | Gap | Why it matters to Ivan | Concrete fix | Effort |
|---|---|---|---|---|
| 1 | **The learner model is never recomputed after placement** (#73). The radar is frozen, Progress claims "updated after each session", and story generation, the Narrator and the planner read a stale level and weak points | Principle 2 says "visible skill growth heavily". A dashboard that never moves is the fastest route to "this isn't working" | In `lib/session/store.ts` `finishSession` (and after the Weekly Report), recompute: skill scores as an exponential moving average over the session's feedback categories and attempts' scores; `knownWordCount` from lexicon `known` plus mature cards; `weakPoints` from `topWeakPoints()`; `structuresUsed` from fix tracking (gap 2). Save with `saveLearnerModel` and add a unit test | M |
| 2 | **Fix tracking is half-wired** (#52). `recordPatternSuccesses` has no callers, and correct uses in story turns, live scenes, Free Talk and cards never count | The error log can't show "fixed". "Structures you use on your own" stays empty, the end screen says "No error moved status today" every day, and the Weekly Report has nothing to celebrate. That breaks the feedback-to-progress loop at the heart of the product | Run the client-side pattern matcher (`lib/story/patterns.ts`) on every judged turn in `lib/feedback/client.ts`. Pass matched pattern ids to `recordPatternSuccesses` when the turn had no error on that pattern, and add them to `learner.structuresUsed`. On Good/Easy reviews of `upgrade_report` and `error_log` notes, call `recordSuccess(signature)` | M |
| 3 | **Owner gate with no sign-in UX.** With keys deployed, a signed-out Ivan gets 401 from every AI route. `lib/client/api.ts` has no handling for `sign_in`, and README and LEARNINGS still say sign-in is optional | His first open on the S26 after deploy: feedback, the Narrator and stories quietly degrade or error. That is the worst possible first impression | Catch `ApiError` code `sign_in` in one place (QueryClient `onError` or the `postJson` wrapper) and show a persistent banner: "Sign in once to turn on live feedback" → `/login?next=…`. Add a LEARNINGS entry and update the README key table | S |
| 4 | **Most spoken production is not stored as `attempts`** (#70). Story speak beats, live scenes, Free Talk and Say It cards skip it | Partner Mode can only rate drills and news lines, not his real conversation. The "30 most-used sentences" queue and accent history are thin, and there is no record to show progress over weeks | In the turn and judge path (`lib/feedback/client.ts` or `lib/story/feedback.ts`), `localWrite("attempts", …)` with context `scene`/`card`, the transcript and scores, and link the feedback through `attemptId` | S-M |
| 5 | **Offline breaks the core loop.** `/session`, `/cards/review` and `/cards/rip` are not precached, and the offline page's "Review offline" link dead-ends to the offline page. Story content is `NetworkOnly`, and due-card audio is not prefetched | Spec principle 4 and the "subway or plane" promise. In my test, with the service worker active, `/session` and `/cards/rip` offline both showed the offline page | Add `/session`, `/cards/review`, `/cards/rip` and `/story/*` to the precache (or warm them after the SW installs). Serve `/api/story/content/*` StaleWhileRevalidate. Prefetch TTS for the next 30 due cards on Today load. Add the spec's offline e2e | M |
| 6 | **Stories barely adapt to Ivan** (#33, #37). The 3 complete stories have 4 runtime-generated beats in total, the dial has no word substitution, and the story eval misses its target (80% vs 90%) with the target silently lowered | "Input at 80-90% comprehensible" is a core evidence-based principle. Scripted B1 lines stay the same however much Ivan grows | Implement dial word substitution (swap above-band words using the lexicon and `server/story/known.ts`, and gloss them at B1). Add 1-2 `generated` beats per chapter at emotionally salient points. Run the live eval as soon as the Anthropic key lands. Restore the 90% target and log the decision in LEARNINGS | M-L |
| 7 | **Leeches never reach the story** (#26b) | Emotional salience is the spec's own remedy for words that won't stick. Leeches today just sit in a panel | Read notes tagged `leech:story` in the scene brief builder (`server/story/generate.ts` / `scene.ts`): pass up to 3 words to the next generated beat or live scene as "must use naturally". Clear the tag once Ivan reviews the card correctly afterwards | S-M |
| 8 | **Story completion rewards are broken** (#39). "Collected" renders `[object Object]`, and the phrase pack creates nothing | Finishing a 15-chapter story is the biggest moment in the app, and the payoff screen is visibly broken | `library.tsx:157-158`: map to `p.text`. In `grantStoryRewards`, create notes from the pack (`createNotesFromItems(…, "story")`) and show "N phrases added to your cards" | S |
| 9 | **Daily repetition shows through.** Over 5 simulated days with no mic: the same accent drill (half third tone) every day; the same "Try this on 小雨 tonight" sentence (a Shanghai-business line inside the family story); and on a brand-new user's first day the Narrator said "你一走，大家都乱了" | Boredom and small incoherences erode trust in the Narrator, the app's warmest asset | `lib/accent/pick.ts`: penalise a drill done in the last 2 days. `pickPartnerSentence`: never repeat a sentence used on the previous 7 end screens, and prefer lines from today's story. Narrator: no "you left" lines before the first chapter is done. Recheck with live Claude, because some of this is mock output | S |
| 10 | **Partner Mode is unverifiable** (#70, DoD). There is no mock path and no e2e for invite → record → rate, and Settings spend is hidden unless he is signed in | The "ractor" is a pillar of the design (principle 5). If it breaks on the night Ivan invites his partner, the moment is lost | Add an e2e against local Supabase (or MSW handlers for `/api/partner/*`) covering invite, record and rate. Add a "Preview the partner page" mock route for signed-out dev | M |

Other findings (each S):
- Card-back news link goes to `/more/news` (404) in `components/cards/parts.tsx:179`.
- Phone Call runs 120 s, over the 90 s game cap.
- The placement speaking sample gets no Azure fluency score.
- The budget-exceeded state has no global banner (#88).
- Starred words become cards only when the Cards tab is opened (#28). Call `notesFromStarred()` from the warm-up step too.
- `PRIMER_ENABLE_IMAGES` is dead config.
- There are no unit tests for the budget guard or the rate limiter.
- PLAN.md and LEARNINGS are stale (see §2).

---

## 5. What would make Ivan open this every day

Grounded in the spec's design principles: feedback and engagement first, story over streak guilt, evidence-based, respect the 15 minutes, Primer-style warmth and agency.

1. **A reason from the story, not the streak.** Today already leads with "Last time…" and the cliffhanger, and the chapter-end hooks are strong (the clock gift, Grandma's riddle, 舅舅's "big project"). Keep the cliffhanger as the first thing he sees, and make the 7-minute segment end *on* a hook rather than mid-scene. The simulation showed several days ending on "第3章 continues". The planner should cut at a beat with a question in it.
2. **Proof he is getting better, every session.** This is the weakest link today (gaps 1 and 2). The end screen should name one concrete thing that moved: "的/得 hasn't slipped for 7 days: fixed", or "first time you used 既然…就… on your own". The Narrator should open the next day with it. For a neuroscience-trained learner, measurable change is the strongest motivator.
3. **His real life inside the fiction.** Life Hooks work. Have the Narrator *ask* about upcoming events: a weekly "anything coming up with 小雨's family?" on Today. Debrief the day after in Chinese, as built.
4. **A human in the loop.** When his partner's voice replaces TTS in a story line, or her "sounds native" rating shows up on Today, that is warmth no model can fake. Make sure it works on day one (gap 10), and surface her latest rating on Today.
5. **Zero-friction 15 minutes.** It opens in about 2 s and resumes exactly where he stopped (verified). Close the remaining friction: the sign-in wall after deploy (gap 3) and offline dead-ends on the subway (gap 5).
6. **Irregular delight, lightly.** Variable chests and streak freezes exist and stay out of the way. Rewards for finishing a story should feel like a souvenir (a postcard and a phrase pack that become cards), not `[object Object]` (gap 8).
7. **Agency.** Remix, Debate and Retell are there. Put one agency moment in the Daily 15 each week (for example a Story Remix seed or a Debate on a News Desk prompt), so he is not only reacting to what the Primer presents.

---

## 6. Fixes applied (builder pass, 2026-12-08)

Gates after the fixes: `tsc --noEmit` clean, `eslint .` clean, `vitest run` 67 files / 563 tests pass (was 60 / 523), `npm run build` OK, `npx playwright test --trace off` 36/36 pass. The offline spec now also opens `/cards/rip` and `/session` offline, neither visited online in that test. `eval:feedback` (mock) is unchanged: precision 100%, recall 88.7%.

| Gap (§4 / row) | What changed | Status |
|---|---|---|
| 1. Learner model never recomputed (#73) | New `lib/progress/learner-update.ts`: a pure, unit-tested updater (`skillSignals`, `nextSkill`, `updateLearnerModel`) that moves each skill toward its evidence with smoothing (alpha grows with the number of observations, capped at 0.35; each skill moves at most 8 points per update). Inputs: first-try card accuracy by card type (listening, reading, Say It, pattern, tone, register cards), judge and turn scores of his spoken lines (speaking), line length (fluency), structure use (complexity), register notes (register), accent drill scores, structures used on his own, and word cards that just matured (words known). `refreshLearnerModel()` reads the evidence since a kv cursor, so nothing counts twice, and saves the model. Called after the Daily 15 end screen, each finished story chapter (`story-player.tsx`), and each live scene and Free Talk (`live-scene.tsx` `finish`). | Fixed |
| 2. Fix tracking half-wired (#52) | `lib/progress/practice.ts` `recordSpokenLine`: detects curriculum structures in each line with one detector shared by browser and server (`lib/feedback/structures.ts`, moved out of `server/feedback/patterns.ts`). It calls `recordPatternSuccesses` for structures not flagged as errors, and logs unprompted uses (kv `structureUses`). Wired into story speak beats, live-scene lines, Free Talk, speaking games (drill successes) and Say It / pattern / register cards. Judged-correct card reviews (Good or Easy) call `recordCardSuccess`, which credits `pattern:<id>` and new `err:<key>` tags; Upgrade Report and game-miss notes now carry the tag, and older report notes rebuild the key. The end screen's "new structures" now include structures used on his own, and Progress reads `pattern:`-namespaced error-log keys correctly. | Fixed |
| 3. Owner gate with no sign-in UX | `lib/client/api.ts`: every helper (and raw TTS fetches through `noteSignIn`) flags 401 `{error:"sign_in"}` in a small store (`useSignInPrompt`). `SignInBanner` in `components/shell/app-shell.tsx`, rendered in the app layout and a new onboarding layout, shows one dismissible banner, "Sign in to use the AI features", linking to `/login?next=<current path>`. Mock and offline paths never produce that 401, so they are unchanged. | Fixed (README and LEARNINGS left to the orchestrator) |
| 4. Speech not stored as `attempts` (#70) | `recordSpokenLine` writes an `attempts` row through `localWrite` with context (`scene`, `free_talk`, `card`, `game`), prompt, response text, transcript when spoken, a scene/beat/card ref, and scores. A recorded blob, when given, goes to `db().audio`, keyed by the attempt's `audioKey` (`attempt:<id>`). | Fixed for text and transcripts. The current inputs (browser speech recognition, WebRTC) produce no audio blob, so `audioKey` stays empty until an input records audio |
| 5. Offline breaks the core loop | `app/sw.ts`: the install step warms `/`, `/session`, `/cards`, `/cards/review`, `/cards/rip`, `/story`, `/accent`, `/more` and `/offline` into a page cache (best effort, so it never fails the install). Navigations are NetworkFirst into that cache, keyed by path so `?done=` still hits. `/api/story/list`, `/content/<slug>`, `/patterns` and `/companions` are StaleWhileRevalidate; every other `/api` route stays NetworkOnly. The offline page links only to pages that are actually cached, which ends the "Review offline" loop. `buildReviewQueue` prefetches audio for the first 30 queued cards (best effort, online only). | Fixed |
| 7. Leeches never reach the story (#26b) | `storyLeechWords()` (`lib/srs/leech.ts`) sends up to 3 `leech:story` words, each with the note's example, in the generate request. `server/story/generate.ts` `writerBrief` adds "WORK THESE WORDS IN NATURALLY", the validator gets them as `targetWords` (new `missing_word` error), and the mock writer places them honestly. Unit-tested. | Fixed (the tag is not cleared after placement yet) |
| 8. Story rewards broken (#39) | "Collected" renders the reward text, not `[object Object]`. `grantStoryRewards` turns the phrase pack into up to 24 sentence cards (the story's key lines and speak-beat model answers, names filled in, deduped) and records the count. The chapter player shows "N phrases added to your cards". The Daily 15 now also grants the rewards when it finishes a story's last chapter. | Fixed |
| 9. Daily repetition | `pickAccentDrill` skips the drills of the last 2 sessions while an alternative exists, and breaks exact ties by date. The planner's history now includes drills that were planned but not recorded (no mic). `pickPartnerSentence` skips the last 7 end screens' sentences and prefers today's story lines over the report's B2 sample. The pick is saved with the end summary. | Fixed (the first-day Narrator line was not touched) |
| "Your own sentence" mislabel | The end screen says "Your own sentence from today, upgraded" only for the report's natural version of a line he said, or a B2 line close to it (bigram overlap ≥ 0.25). Unrelated B2 samples are labelled "A native-style model line for today's fix". | Fixed |
| Card-back news link | `/more/news` (404) → `/news` (`components/cards/parts.tsx`). | Fixed |
| Sort the Pile "1 words" | `lib/format/plural.ts` (tested), used on the done, estimate and upload screens. | Fixed |
| Tab labels and MOCK badge at 12 px | Both are now 14 px (`text-sm`); the tab labels don't wrap and five tabs fit at 360 px. | Fixed |
| Story eval below target (#94) | The report's target is back to ≥ 90% (`FIRST_TRY_TARGET` in `evals/story/run.ts`). **Before: first try 80%, final 80%, mean known 89%.** Causes: (a) the mock writer always used each pattern's `examples[0]`, for example 哪怕只住一晚…稻城亚丁 (70% known) and a 银行客户占… line (84%); (b) the matcher read `baifenzhi` "占…的百分之… / 比…增长了百分之…" as one frame needing both alternatives, so no real sentence could pass. Fixes: the mock writer picks, for each structure, the authored example that contains it and reads best for the learner's known set. The matcher (`lib/story/patterns.ts` and the shared detector) treats " / " as alternative frames. The thresholds and rules are unchanged. The mock-writer fix alone gave 90% (9/10); the remaining failure was the `baifenzhi` matcher. **After both (mock): first try 100% (10/10), final 100%, mean known 92%, 7/10 inside the 85-95% band** (3 "too easy" warnings). Live numbers still need `ANTHROPIC_API_KEY`. | Fixed (mock) |

Not done in this pass: Partner Mode mock path and e2e (gap 10), dial word substitution and more `generated` beats (gap 6 beyond the eval), README and LEARNINGS updates (orchestrator), clearing `leech:story` after a placement, and recording audio blobs from the speech inputs.
