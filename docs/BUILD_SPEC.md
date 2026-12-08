# Primer: Mandarin App Build Prompt

Dec 6, 2026 · @Ivan Harjehausen

## How to run this prompt

You are the lead engineer and product owner for **Primer**, a personal Mandarin tutor app for one learner, Ivan. Build it end to end in this session, from the existing repo `Atonifex/language-learning-app`, and do not stop until the Definition of Done in the testing section passes.

**Operating mode**

1. Clone the repo. Branch from `generate-new-scene` (the most advanced branch) into a new branch `primer-v1`. Never push to `main` or `master` directly; open a PR at the end.
2. Read this whole prompt before writing code. Then write `docs/PLAN.md` (milestones, file tree, decisions) and `docs/LEARNINGS.md` (a running log of what broke, what you decided and why). Update both as you go.
3. Create a task list with one task per milestone in the build order below. Tick items off as they pass their checks.
4. Use subagents as described in the subagent section. Run independent work in parallel (story writing, curriculum research, UI building). Every deliverable gets checked by a fresh subagent that did not build it.
5. Commit after each milestone with a clear message. Keep the app runnable at every commit.
6. When a decision is ambiguous, pick the option that best serves the two top priorities (feedback and engagement), log it in `LEARNINGS.md`, and keep moving. Only stop to ask if a choice is irreversible or costs real money beyond the budget caps below.
7. All secrets go in `.env.local` (git-ignored) with a complete `.env.example`. Where a key is missing, build against mocks so every feature still runs and is testable, and list exactly which keys Ivan must add.

**Build order (milestones)**

1. M0 Foundation: upgrade deps, make Mandarin the main focus of the app and build content for it, though also make an toggle at the top of the app available to do Spanish as well. Verify and build out the Supabase auth and schema, PWA shell, deploy pipeline, AI provider layer with mocks.
2. M1 Flashcards: FSRS engine, card types, rapid review, Pleco import and triage onboarding. Pleco is my chinese dictionary and flashcard app where I studied for many years but have stopped doing tje cards because it needed fresh grouping and levels. Model this partially off of Anki, building systems based on spaced repetition research where words, phrases or sentences (e.g. grammar structures) are reviewed on a cadence to reinforce them within and between sessions. Make fun animations and Duolingo-like reward system. The positive rewards should be irregular because those last longer in the human brain.&#32;
3. M2 Feedback core: the Feedback Engine, Upgrade Report, error log, pronunciation scoring.
4. M3 Story engine v2: Primer narrator, story bibles, chapter flow, embedded challenges, live voice scenes, character memory.
5. M4 Content: curriculum packs plus 3 complete stories and 4 outlined stories, all audited.
6. M5 Accent Lab: pitch tuner, drills, shadowing, fast-speech decoder.
7. M6 Daily 15 and Today screen that stitches everything into one session.
8. M7 News Desk, Partner Mode, Progress dashboard.
9. M8 Hardening: tests, evals, audits, cost guards, docs, PR.

**Code standards**: TypeScript strict, no `any` without a comment explaining why. Every module starts with a short header comment on its purpose. Comment the non-obvious decisions inline (why, not what), because Ivan reads the code to learn. Small files, clear names, server-only code under `server/` or route handlers.

## Mission and the learner

Primer turns 15 minutes a day on a phone into measurable progress from B1 toward B2 Mandarin, with a natural, low-accent, male-register way of speaking, by mid-2027 when Ivan visits China to meet his partner's family.

**Learner profile (design every feature around this)**

| Attribute | Detail |
| --- | --- |
| Level | About CEFR B1. Passed old HSK 5 in 2019 with a low score; real level closer to HSK 4. Good vocabulary and fluent speaking though uses more basic speaking sentence structures.&#32; |
| Strength | Listening comprehension and passive vocabulary. Talks with his Chinese partner regularly. |
| Main gap | Production: finding words fast and building longer sentences that express complex ideas. Wants more varied, advanced structures for use in business, deep conversations with partner or friends, and discussing world news. |
| Accent | Good tone awareness and a musician's ear. Still has an accent: half third tone, neutral tone and rhythm, ü, -n vs -ng, unaspirated b/d/g, fast-speech reductions. Feels solid on zh/ch/sh vs j/q/x. |
| Register | Learned a lot from talking with women, so his speech can sound soft or cutesy. Wants male-typical fillers, particles and banter. |
| Partner's family | Small town in eastern Anhui, about 2 hours from Shanghai. Light local accent: -eng heard as -en (sheng as shen) and n/l merged (niunai as liulai). Mostly standard Mandarin, no strong dialect. |
| Goals | Meet her family (biggest), travel (Chengdu, Shanghai, Tibet, rural mountains), possible business in China, read social media and news, sound like a real person. |
| Time | About 15 minutes a day, in spare moments. Sessions must start instantly and survive interruption. |
| Device | Samsung Galaxy S26, Chrome. Install as a PWA, no app store. |
| Existing assets | Pleco user. Has an old Pleco flashcard export full of every HSK level, mostly unsorted. |
| Background | Builder (React, TypeScript, Next.js, Firebase, Azure, Deepgram, OpenAI Realtime). Oxford neuroscience post-grad, so he values evidence-based learning design. Musician. |
| Content tastes | Romance (adult, it is just for him), action, business, travel, history and culture, and pragmatic daily life: streets, shops, friends and especially family. |

The partner's name is a setting (`partnerName`, default placeholder `小雨`). Never hard-code a real person's details into content.

## Design principles

Feedback and engagement outrank every other goal. When a feature trades one against polish, scope or cleverness, feedback and engagement win.

**1. Feedback on every output.** Every time Ivan speaks, types, taps or chooses, he gets a response that tells him what was right, what to change and how a native would say it, within 1 second for taps and within 3 seconds for speech. Never a bare score. Never "Good job!" without the why. The feedback system is specified in full below.

**2. Engagement through story, not streak guilt.** People come back for characters they care about, open questions, stakes and surprise. Use streaks and XP lightly; use cliffhangers, relationships with characters and visible skill growth heavily.

**3. Evidence-based learning design.** Build these in:

- Spaced retrieval with FSRS (target 90% retention, adjustable).
- Input at about 80 to 90% comprehensible: stories adapt vocabulary density to Ivan's known words.
- Pushed output: every scene forces production, and pattern drills make him swap parts of a model sentence.
- Generation before reveal: he attempts first, then sees the native version.
- Interleaving: mix card types and skills in each session.
- Emotional salience: memorable story moments are where key structures appear, because emotion strengthens memory.
- Recasts: in live conversation, characters model the correct form naturally instead of stopping the scene.

**4. Respect the 15 minutes.** The app opens to a ready session in under 2 seconds. Any session can stop at any point and resume exactly there. No setup work before value.

**5. Primer-inspired design (from Neal Stephenson's *The Diamond Age*).** In the novel, the *Young Lady's Illustrated Primer* raises Nell by adapting its stories to her circumstances, mapping her real experiences onto archetypal folk tales, and giving her companions who each teach a skill. A human "ractor" (Miranda) voices the characters, and that human warmth is a large part of why it works. Critics note the Primer keeps Nell reactive: she does whatever it presents and does little original thinking. Primer adopts the strengths and fixes the weakness:

| Primer feature in the novel | How Primer implements it |
| --- | --- |
| A storyteller voice that knows the reader | **The Narrator** (说书人): one persistent character who opens each session, remembers Ivan's history, comments on his progress and introduces each story. Warm, witty, a little mischievous. |
| Stories mirror the reader's real life | **Life Hooks**: Ivan can tell the Narrator about a real upcoming event ("video call with her parents Sunday") and Primer generates a rehearsal chapter for it within the current story world. |
| Real experiences mapped onto archetypal tales | **Primer Tales**: 2 to 4 minute interludes retelling a Chinese myth, legend, historical episode or chengyu origin that parallels what just happened in Ivan's story (西游记, 白蛇传, 梁祝, 愚公移山, 卧薪尝胆). |
| Companions who each teach a skill | **Companions**: recurring characters who own a skill track: a trickster friend for slang and wit, an elder for culture and chengyu, a fixer for business and negotiation, a buddy for male banter, a singer for accent and rhythm. |
| A human ractor gives it warmth | **Partner Mode**: his partner or a tutor can record lines, voice a character occasionally, and leave feedback. Distinct high-quality voices per character for everything else. |
| Adapts to progress and mood | A 1-tap mood and energy check at session start. Difficulty, length and tone adapt to it and to his error data. |
| Weakness: the reader stays reactive | **Agency**: Ivan picks quests, can steer the plot in free speech, proposes his own scenes, argues positions in debates and retells stories in his own words. Original thinking is a scored skill. |

## Starting point: the existing repo

The `generate-new-scene` branch is a Next.js 15 app for Spanish with live voice, a choose-your-own-adventure (CYOA) story engine, character memory and an AI grader. You may overwrite anything. Keep the ideas and data shapes that serve this spec; rewrite the rest. Run a codebase audit subagent first and record its findings in `LEARNINGS.md`.

| File or area | What it does today | Decision |
| --- | --- | --- |
| `app/api/realtime/session/route.ts` | Mints an OpenAI Realtime session (beta `realtime=v1` header), logs full instructions to console | **Rewrite** for the current GA Realtime API with short-lived client secrets, `gpt-realtime-mini` default. Remove instruction logging. |
| `hooks/use-realtime.ts` | Browser WebRTC client | **Keep and harden**: reconnects, mute, push-to-talk option, transcript events feeding the Feedback Engine. |
| `lib/story-engine.ts` | Story, scene, choice, run types; `generateNextScene` | **Evolve** into Story Engine v2 (chapters, acts, beats, challenges). Reuse type names where they fit. |
| `lib/character-memory.ts` | Facts, relationship level 0 to 100, mood, strengths and struggles, in localStorage | **Keep the model**, move to Supabase, extend per spec. |
| `app/api/assess/route.ts` | Spanish tutor grader returning strict JSON | **Rewrite** as the Mandarin Feedback Engine. Keep the strict-JSON idea, use schema validation (zod). |
| `app/api/extract-facts/route.ts` | Pulls facts from conversation | **Keep**, adapt to Mandarin, feed character memory and the learner model. |
| `lib/storage.ts` | Vocabulary, grammar, culture items with mastery 1 to 5 | **Replace** mastery levels with FSRS cards. Keep the grammar and culture concept types as curriculum objects. |
| `lib/mini-games.ts`, `components/MiniGames.tsx` | Early mini-game ideas | **Mine for ideas**, rebuild per the mini-game catalog. |
| `app/api/generate-scene*`, `scene-image` | Gemini scene and image generation | **Keep image generation optional** behind a flag. Fix character consistency with fixed reference portraits per character. |
| `components/Chat*.tsx`, `CYOA.tsx` (+ `.backup`) | UI | **Rewrite** for mobile-first. Delete backup files. |
| `content/stories/*.json`, Barcelona assets | Spanish stories | **Keep**: the Spanish content stays working behind the language toggle (see M0), moved into a Spanish content folder. |
| `.cursorrules` | Editor rules | Replace with `CLAUDE.md` describing this project's conventions. |

## Architecture and stack

Primer is a Next.js PWA on Vercel with Supabase for data, Claude for text intelligence, OpenAI Realtime for live voice and Azure Speech for scoring and voices. Verify every model ID, SDK version and API shape against current official docs at build time; the names below were correct in December 2026 but change fast. The original app was developedainly on December 2025, so you have complete freedom to redesign as necessary. Do not be constrained by the previous structures or decisions if they no longer make sense! Use the most effective and up to date models and design techniques and architecture.&#32;

```
Primer PWA (Galaxy S26, Chrome)          Next.js on Vercel                 Services
- offline flashcards + audio   <-HTTPS-> - Feedback Engine        ----->   Supabase (Postgres, auth, storage)
- mic + pitch tuner                      - Story Engine v2        ----->   Anthropic Claude (stories, feedback, news)
- sync queue when offline                - FSRS scheduler         ----->   Azure Speech (scoring, STT, voices)
                                         - News Desk (daily cron) ----->   OpenAI Realtime (mints voice tokens)
                                         - voice token minting
                                         - daily AI budget guard
PWA ======== live audio over WebRTC with a short-lived token ========>   OpenAI Realtime (live voice scenes)
```

Only short-lived voice tokens ever reach the phone; every API key stays on the server.

| Layer | Choice | Why |
| --- | --- | --- |
| Framework | Next.js (latest stable, App Router), React 19, TypeScript strict, Tailwind v4 | Ivan's existing stack and repo. |
| PWA | Web app manifest + service worker (Serwist), installable from Chrome | No app store and no Android sideloading rules. Updates ship on deploy. |
| Offline | Due cards, their audio and the current chapter cached; reviews queued and synced | Practice on the subway or a plane. |
| Hosting | Vercel, with Vercel Cron for the daily News Desk job | Native Next.js hosting, preview deploys per PR. |
| Data, auth, files | Supabase: Postgres with row-level security, magic-link or Google sign-in, Storage for audio | Relational data fits cards and review logs. Ivan has a Supabase connector. |
| Text AI | Anthropic Claude: a strong model (`claude-sonnet-5-5`) for story writing, Upgrade Reports and news grading; a fast model (`claude-haiku-5-5`) for per-turn feedback | Quality where it matters, speed and cost where it repeats. Behind a provider interface so models swap by env var. |
| Live voice | OpenAI Realtime over WebRTC, `gpt-realtime-mini` default, full model as a "premium scene" toggle | Lowest latency for roleplay. Ivan already built this path. |
| Scoring and STT | Azure Speech `zh-CN` with Pronunciation Assessment (accuracy, fluency, completeness; prosody if supported for zh-CN, test it) | Per-character and per-phoneme scores. Ivan has used Azure. |
| Voices (TTS) | Azure neural `zh-CN` voices, several male and female, with styles; cache every clip in Supabase Storage keyed by a hash of text + voice + speed | Distinct voice per character. Caching cuts cost and makes audio work offline. |
| Chinese text | `Intl.Segmenter('zh', {granularity: 'word'})` for word splitting, `pinyin-pro` for pinyin and tone marks, CC-CEDICT for tap-to-define (CC BY-SA, credit it), an open HSK 3.0 word list for levels | Small, free and works offline. |
| Pitch | Web Audio API + `pitchy` (McLeod pitch method) in the browser, drawn on canvas | Real-time tuner with no server cost. |
| Scheduling | `ts-fsrs` | Current best open algorithm, typed. |
| App plumbing | zod for every AI response and API body; TanStack Query; light Zustand stores | Strict contracts catch bad AI output before it reaches the UI. |
| Tests | Vitest, Playwright with mobile emulation, MSW to mock AI and speech | Every feature testable without keys or spend. |

**Cost and safety guards**

- `DAILY_AI_BUDGET_USD` (default 3) and `MONTHLY_AI_BUDGET_USD` (default 60). Every AI call logs model, tokens or seconds, estimated cost and latency to an `ai_calls` table. Past the daily cap, the app falls back to cached and offline activities and says so.
- Realtime sessions auto-close after 90 seconds of silence and cap at 15 minutes.
- Settings shows today's and this month's spend.
- Rate-limit every route. Validate every request body. Never log full prompts or audio in production.

**UI rules**: light theme by default (dark optional), body text at least 16 px, tap targets at least 44 px, WCAG AA contrast everywhere (never grey text on a coloured background), one-thumb reachable controls, haptics on answer feedback where the browser supports it. Chinese in a CJK font stack with pinyin toggleable per screen (off, hover/tap, always).

## Data model

One learner today, but model it multi-user with row-level security so Partner Mode and a future second learner work without a migration. Write Supabase migrations as SQL files in `supabase/migrations/` and generate TypeScript types from them.

| Table | Key fields | Notes |
| --- | --- | --- |
| `profiles` | id, display\_name, partner\_name, target\_retention, daily\_minutes, pinyin\_mode, voice\_prefs, timezone | One row per user. |
| `learner_model` | user\_id, est\_level (CEFR + HSK 3.0 band), known\_word\_count, skill\_scores (json: listening, reading, speaking, accent, register, fluency, complexity), weak\_points (json), updated\_at | The Narrator and every generator read this. Recomputed after each session. |
| `lexicon` | id, simplified, traditional, pinyin, definitions, hsk\_level, frequency\_rank, tags | Seeded from CC-CEDICT + HSK 3.0 list. |
| `patterns` | id, pattern (e.g. 既然…就…), level, meaning, usage\_notes, register, examples | The grammar and structure curriculum. |
| `notes` | id, user\_id, kind (word, sentence, pattern, chunk, fast\_speech, register), payload json, source (pleco, story, news, upgrade\_report, manual, partner), source\_ref | The thing being learned. One note makes several cards. |
| `cards` | id, note\_id, card\_type, fsrs state (due, stability, difficulty, elapsed\_days, scheduled\_days, reps, lapses, state, last\_review), suspended, leech | One row per card type per note. |
| `review_logs` | card\_id, rating, response\_ms, answer\_payload, feedback\_id, reviewed\_at, fsrs snapshot | Lets FSRS parameters be re-optimized from Ivan's own history later. |
| `stories` | id, slug, title, theme tags, level\_band, bible json, status | Story bibles live as JSON in `content/stories/` and are synced into this table. |
| `story_runs` | id, user\_id, story\_id, current\_chapter, current\_beat, choices json, flags json, outcome, started\_at | One playthrough. |
| `characters` | id, story\_id, name, bio, speech\_style, voice\_id, portrait\_url, companion\_skill | Includes Companions and the Narrator. |
| `character_memory` | user\_id, character\_id, facts json, relationship (level, mood, interactions), learner\_insights json | Evolved from the existing `character-memory.ts`. |
| `attempts` | id, user\_id, context (card, scene, drill, news), prompt, response\_text, audio\_url, transcript, scores json, created\_at | Every production Ivan makes. |
| `feedback` | id, attempt\_id, level (micro, turn, report), items json (see Feedback Engine schema), shown\_at, acted\_on | Lets the app check whether feedback changed later behaviour. |
| `error_log` | user\_id, error\_type, pattern\_or\_sound, example, count, last\_seen, status (active, improving, fixed) | Drives targeted drills and the Narrator's comments. |
| `sessions` | id, user\_id, plan json, started\_at, ended\_at, minutes, mood, completed\_steps | The Daily 15 record. |
| `news_items` | id, source, url, title, published\_at, topic, original\_excerpt (short), graded\_versions json (by level), questions json | Store only a short excerpt and the link, plus Primer's own graded rewrite. |
| `partner_recordings` | id, owner\_id, sentence, audio\_url, recorded\_by, notes | Partner Mode audio library. |
| `life_hooks` | id, user\_id, event, date, status, generated\_chapter\_id | Real-life events turned into rehearsal chapters. |
| `ai_calls` | id, route, provider, model, input\_units, output\_units, est\_cost\_usd, latency\_ms, ok, created\_at | Cost guard and debugging. |

## Feature specs

Eleven features make up v1. The Feedback Engine (6.6) is the heart of the product; build it as a shared service that every other feature calls.

### 6.1 Onboarding (under 15 minutes, skippable, resumable)

1. **Meet the Narrator.** Voice intro. Set partner name, rank goals (family, travel, business, social media, news), daily minutes, pinyin mode, preferred voice genders.
2. **Placement (about 5 minutes, adaptive).** A yes/no word-recognition grid with fake-word traps to calibrate honesty (vocabulary-size test style); 3 listening clips at rising difficulty; 1 short reading; a 60-second speaking sample ("Tell me about your weekend" or "Describe your partner's hometown") scored by Azure and Claude; 3 read-aloud sentences as the accent baseline. Output: initial `learner_model`, first `error_log` entries and a one-screen summary in the Narrator's voice.
3. **Optional: Sort the Pile (Pleco import and triage).**
   - Upload a Pleco export (`.txt`). The parser handles tab-separated headword, pinyin and definition, with `//` category lines, plus the delimited-text variant. Build test fixtures for both.
   - Dedupe against `lexicon`. Then estimate before asking: sample about 40 words stratified by HSK level and infer a known rate per level. Levels above 90% known are marked known (no cards, but they count for input difficulty). Levels below 50% go to a "later" pool. Only the middle band goes to triage.
   - Swipe triage, about 2 seconds a word with audio: right = know it cold (no card), up = fuzzy (card), left = new and want it (card), down = don't care (ignore). Target 300 words in 10 minutes, stoppable anytime, with a progress bar.
   - Relevance boost: words tagged family, travel, food, business or feelings jump the queue.
   - Kept words become notes. For each, Claude writes 2 natural example sentences at Ivan's level in a male-neutral register, so he studies sentences, not bare words.
   - End screen: "You know about 2,800 words. 340 queued. Up to 15 new a day."

### 6.2 Today screen and the Daily 15

- **Today screen**: one personal Narrator line that references last session, one large "Start today's 15" button, the current story card with its cliffhanger, and small quick modes: Rip Cards, Accent Lab, News Desk, Free Talk, Arcade.
- **Session planner** (server) builds the plan from due cards, the error log, story position, mood and minutes available. Default 15 minutes:
  1. Warm-up review, 4 min: due cards, mixed types.
  2. Story beat, 7 min: a scene with at least 2 embedded challenges and at least 1 speaking turn.
  3. Upgrade Report, 2 min: top 3 fixes; say each upgraded sentence aloud once.
  4. Accent micro-drill, 2 min: one drill targeted from the error log.
- Compress to 5 or 10 minutes when asked. After the session, offer a bonus round (more cards or the next scene).
- Save state after every step; reopen exactly where he left off.
- **End screen**: what got better today (concrete), one sentence to try on his partner tonight, and a tease for the next chapter.

### 6.3 Flashcards

- `ts-fsrs` with target retention 0.9 (adjustable), new cards capped at 15 a day by default, interval fuzz and daily load balancing.
- **Card types** (one note makes several):
  1. Cloze: sentence with a blank; pick or type.
  2. Listening: audio only; give the meaning or transcribe.
  3. Say It: an English or situational prompt; he speaks; STT plus an LLM judge that accepts valid variants; feedback; a suggested rating.
  4. Pattern: a scenario that must be answered with a target structure (既然…就…).
  5. Tone and sound: hear and pick the tones, or say and get scored.
  6. Register: "How would a guy say this casually?"
  7. Fast speech: natural reduced audio; write the full form.
- **Rip Through mode** for speed: swipe gestures, audio autoplay, about 3 seconds per card, combo counter, satisfying sounds and haptics. Missed cards come back within the same session.
- **Rating**: the app suggests Again, Hard, Good or Easy from correctness and response time; one tap overrides.
- **Leeches** (8 lapses): auto-suspend, then offer a mnemonic, a fresh example and a placement in the next story chapter.
- **Card back**: audio (male voice default), pinyin, literal gloss, a one-line usage note and a link to where the sentence came from.
- **Automatic card creation** from Upgrade Reports, words starred in stories or news, and the error log. Dedupe always. Ivan never has to write a card.
- Monthly, re-optimize FSRS parameters from his own `review_logs` (use the official FSRS optimizer if a JS or WASM build is available; otherwise log it as a later task).

### 6.4 Story Engine v2

- **Story bible** (`content/stories/<slug>/bible.json`, zod-validated): meta, level band, themes, setting, cast (bio, age, personality, speech style, register, voice ID, accent features, relationship arc), curriculum targets (patterns, vocabulary domains, register goals, culture notes), and 5 acts containing 12 to 18 chapters, each made of beats.
- **Structure**: exposition, rising action, climax, falling action, resolution. Each chapter runs 5 to 8 minutes and ends on a hook.
- **Beat types**: narration (tap-to-define text, optional illustration), scripted dialogue with audio, choice (options written in Chinese, so choosing requires understanding), live scene (Realtime roleplay with a goal), challenge (a mini-game inside the fiction), Primer Tale interlude, cliffhanger.
- **Hybrid authoring**: the bible fixes the plot spine, characters, key lines and target structures. Claude generates scene-level prose and dialogue at runtime, adapted to the learner model. A validator checks every generated passage (85 to 95% known words, target structures present, length, persona consistency, content rules) and regenerates on failure. Pre-generate the next chapter in the background so it opens instantly.
- **Branching**: 2 to 3 meaningful branch points per story, converging so authoring stays manageable. Flags and relationship levels change outcomes (Dad only warms up if Ivan has earned respect).
- **Character.ai-style companions**: characters stay in persona, remember facts across sessions (`character_memory`) and can be chatted with outside the story in Free Talk, by text or voice. Each has a light relationship meter (trust, respect or affection, depending on the character).
- **Live scenes**: each has a goal ("get Dad to let you pay the bill"), success criteria judged from the transcript, a hint button (a Narrator whisper in simpler Chinese, then English), in-character recasts of errors and a turn-level feedback summary afterwards. Cap at 4 minutes.
- **Difficulty dial** per story (B1, B1+, B2): word substitution, speech rate 0.85 to 1.1, pinyin support and hint availability.
- **Romance rules**: adult characters (state their ages), flirting, attraction, tension and kissing, with intimacy implied and faded to black. No explicit sexual content: that keeps every scene within the AI providers' usage policies so generation never fails mid-story.
- **Rewards**: finishing a story unlocks a Primer Tale collection entry, a character postcard, a new Companion and a souvenir phrase pack.
- **Agency**: Story Remix lets Ivan propose his own premise and get a short 3-chapter story; Debate and Retell challenges score original thinking.

### 6.5 Mini-game catalog

Every game takes 90 seconds or less, gives immediate feedback with the why, and writes results to FSRS and the error log. Games appear inside stories and in a standalone Arcade.

| Game | Skill | Mechanic |
| --- | --- | --- |
| Menu Rush | Reading | Order the right dishes from a realistic menu within 30 seconds. |
| Tone Sniper | Tones | Hear a word or phrase in context, tap its tone contours. Streak bonuses. |
| Sentence Forge | Structure | Drag chunks into a sentence, then say it aloud. |
| Upgrade It | Complexity | Rewrite a plain sentence using a target pattern, spoken or typed. |
| Say It Like a Local | Register | Pick the most natural reply of 3 (textbook, natural, too slangy) and see why. |
| Speed Decoder | Fast speech | Hear a natural-speed clip, type what was said, see the reductions revealed. |
| Shadow Chase | Accent, fluency | Shadow a 5 to 10 second line with pitch overlay and a score. |
| Toast Master | Culture, speaking | Deliver a banquet toast (敬酒) with the right formulas; rated on content and delivery. |
| Haggle | Numbers, negotiation | Bargain with an AI vendor; scored on final price and politeness. |
| Directions Dash | Listening | Follow spoken directions on a simple map. |
| Gist Grab | Comprehension | A 30-second clip and 3 questions. |
| Debate Corner | Original thinking | Argue a position for 60 seconds; scored on coherence, connectors and complexity. |
| Retell | Narrative | Retell the chapter in 45 seconds; scored on content and structure. |
| Phone Call | Audio-only listening and speaking | No visuals: the delivery driver cannot find the building, sort it out. |
| Chengyu Duel | Culture, idioms | Match chengyu from Primer Tales to situations. |

### 6.6 The Feedback Engine (highest priority)

Five layers, all fed by one service (`server/feedback/`) and one zod schema.

1. **Micro** (taps and answers): right or wrong instantly, the correct answer with audio, a one-line why, sound and haptic.
2. **Turn** (each spoken or typed line in a scene): runs asynchronously so the conversation keeps flowing. Chips appear under his transcript: green = natural, amber = understandable but there is a better way, red = error or misunderstood. Tap a chip for detail. In-scene, the character recasts the correct form naturally.
3. **Pronunciation** (scored attempts): per-character colour, his tone contour against the target, and one specific tip ("你 here is a half third tone: drop low and stay there").
4. **Upgrade Report** (end of each scene and session): at most 3 priorities. For each: what he said, the corrected version, how a native would say it, a B2 version using a target pattern, a short why, audio, a scored re-attempt, and automatic cards. Plus one specific thing he did well.
5. **Weekly Report** in the Narrator's voice: errors fixed, structures he started using unprompted, accent trend, next week's focus and a prompt for a partner check.

**Feedback item schema** (zod): `category` (grammar, word\_choice, register, naturalness, pronunciation, tone, fluency, complexity, comprehension), `severity` 1 to 3, `original`, `corrected`, `natural`, `advanced` (optional), `explanation_en` (25 words max), `example_zh`, `pattern_id`, `sound`, `confidence` 0 to 1, `acceptable_variants`.

**Rules**

- Rank by impact: meaning-breaking first, then unnatural, then upgrades. Maximum 3 items per turn.
- Never invent errors. Below 0.6 confidence, show it as a suggestion, never an error.
- Accept valid variants, including regional ones; list them instead of "correcting" them.
- Praise must be specific ("Nice use of 反正 to wave off the question").
- Register lens: flag cutesy or feminine-coded forms as register notes, not errors.
- Track whether each fix sticks; move error-log items through active, improving and fixed.

**Feedback evals** (`evals/feedback/`): at least 60 fixture utterances covering seeded grammar, word-choice, register and transcribed tone errors, plus correct sentences that must not be flagged. `npm run eval:feedback` runs them against the live engine (needs keys) and reports precision and recall. Targets: 0.9 precision on the must-not-flag set, 0.8 recall on seeded errors. Unit tests run the same pipeline against mocks in CI.

### 6.7 Accent Lab

- **Pitch Tuner**: record, then show his pitch contour (in semitones, normalized to his range) over the native model's, aligned per syllable with Azure word timings. A/B replay and looping.
- **Drills**: half third tone (3 + other tone), 3-3 sandhi, 一 and 不 sandhi, neutral tone weight and length (东西 dongxi vs dongxi with a full tone), the ü set (绿 女 去 雨), -n vs -ng minimal pairs (心/星, 人/扔, 林/零), unaspirated b/d/g vs aspirated p/t/k (with the tissue test), e (饿, 哥), the -i vowels (是 四 日), and tone 2 vs tone 3.
- **Shadowing**: chunk story audio into 5 to 10 second clips in a male model voice at 3 speeds, with a recording overlay.
- **Fast-speech library**: careful vs natural pairs (这样 → 酱, 这样子 → 酱紫, 那样 → 酿, 不知道 → bu'r dao, 我们 → m'men, 怎么 → zem). Verify each item with the curriculum auditor before shipping.
- **Intonation**: questions vs statements, sentence-final particles, emotional delivery, and a narrower pitch range than excited English.
- **Family-accent listening (recognition only)**: n/l merger and -eng heard as -en, synthesized with Azure SSML phoneme tags (for example 牛奶 rendered as liu lai). Never trained for production.
- **Model voice**: a male voice by default, chosen in settings. Partner recordings are optional, with a note that copying a female speaker's intonation closely can sound feminine.
- **Accent score** over time: Azure accuracy (plus prosody if available) and an LLM nativeness rating, charted weekly.

### 6.8 Register and male speech

- **Add**: 那个, 就是说, 反正, 其实吧, 怎么说呢, 我跟你说, 行, 得了, 没毛病, 靠谱, 牛, 搞定, 兄弟, 绝了, 离谱.
- **Reduce**: 人家, dragged 啦\~, 呀 everywhere, 哒, 嗯嗯, doubled words (吃饭饭), 么么哒.
- **Keep**: 吧, 啊, 呢 are used by everyone; research finds most sentence-final particles are not gender-marked, while women use them more often and some are tied to coaxing, cute speech (撒娇).
- **Context**: polite forms with elders (您, 叔叔阿姨), banter with friends, formal with business contacts.
- A register meter on his utterances (formal to casual, neutral to cutesy) appears in the Upgrade Report. Male Companions model the register.

### 6.9 News Desk

- A daily cron job pulls headlines from 5 to 8 Chinese-language sources that offer public RSS or APIs. A research subagent picks the sources, checking feed access and terms, and balances mainland, official and international Chinese-language outlets.
- Topics: business and tech, China-US, travel and culture, society, and local news from Anhui, Shanghai and Chengdu.
- Three stories a day. Store the title, link and a short excerpt (2 sentences maximum). Claude writes an original graded version at Ivan's level (about 250 characters at B1, 400 at B2), with key vocabulary, 3 comprehension questions and 1 discussion prompt. A "Read the original" link opens the source. Never republish full articles.
- Tap-to-define and star to make cards, a 2-minute voice discussion with the Narrator, and a background toggle that explains context in English.
- Note the outlet type neutrally (state media, commercial, international) so Ivan learns to read framing.

### 6.10 Partner Mode (the ractor)

- Invite by magic link with a `partner` role. Her mobile page offers: a recording queue (Ivan's 30 most-used sentences), Ivan's attempts to rate (sounds native, a bit off, very off, plus an optional voice note), and character lines to voice for a chapter.
- A weekly 10-minute accent check: Ivan reads 3 passages and she marks the 3 most foreign-sounding things from a checklist plus free text.
- Her ratings enter the error log with high confidence. Her recordings are visible only to her and Ivan.

### 6.11 Progress, Life Hooks and settings

- **Progress**: a skills radar, words known, structures used unprompted in free speech, accent trend, minutes, story progress and a can-do checklist ("I can give a toast at a family banquet").
- **Life Hooks**: Ivan tells the Narrator about a real event; Primer generates a 5-minute rehearsal chapter with matching characters; afterwards the Narrator asks, in Chinese, how it went.
- **Settings**: partner name, voices, pinyin mode, retention target, new cards a day, AI spend, data export (JSON and CSV) and an FSRS re-optimize button.

## Curriculum framework

The curriculum is a set of can-do goals, about 80 structures and 8 content packs, all stored as data in `content/curriculum/` and mapped to HSK 3.0 bands and CEFR. The curriculum subagent researches the official HSK 3.0 standard (levels 4 to 7) and expands the seed lists below; the auditor checks every item.

**Can-do goals** (each is a checklist item in Progress and a target for stories)

| Domain | By March 2027 | By June 2027 |
| --- | --- | --- |
| Family | Introduce himself and his work to elders politely; handle the "have more food" exchange | Give a toast at a family banquet; answer parents' questions about plans, career and the future with nuance |
| Daily life | Order, return an item, ask for help in a pharmacy, take a DiDi | Handle a problem on the phone with no visuals; small talk with strangers |
| Friends | Banter, tease and be teased in male register | Tell a funny story with good timing and fillers |
| Travel | Book, change plans, ask locals for recommendations | Navigate altitude, permits and a guide's instructions in Tibet; chat in a rural village |
| Business | Exchange WeChat, small talk at a dinner, describe his company | Negotiate politely, decline indirectly, read between the lines |
| Media | Read a graded news story and discuss it | Skim a real RedNote post and comments; follow a real news headline |
| Accent | Half third tone and neutral tone automatic in common words | Partner rates 2 of 3 passages as "sounds native" in rhythm |

**Structure seed list** (expand to about 80, each with level, register, usage notes and 3 examples)

- Logic and contrast: 既然…就…, 与其…不如…, 不管/无论…都…, 即使/哪怕…也…, 只要…就…, 只有…才…, 除非…否则…, 一方面…另一方面…, 不但不…反而…, 宁可…也不…, 要不是…, 之所以…是因为…, 由于…, 随着…
- Attitude adverbs: 难怪, 毕竟, 反正, 居然/竟然, 果然, 偏偏, 幸亏, 简直, 到底/究竟, 恐怕, 说不定, 不至于, 何况, 甚至, 好不容易, 差点儿
- Verb complements: potential complements (说不清楚, 来得及/来不及), extended directional complements (说出来, 想起来, 看起来, 坚持下去, 安静下来)
- Emphasis and focus: 连…都/也…, 非…不可, 是…的, 再…也…, 越…越…
- Framing opinions: 对…来说, 拿…来说, 在…看来, 说白了, 讲真, 话说回来, 还别说
- Feelings and compulsion: 不得不, 忍不住, 恨不得, 怪不得
- 把 and passive: 把…给…, 被/让/叫 passives in speech

**Content packs** (each a set of notes, chunks and story hooks)

1. **Family and etiquette**: kinship terms (外婆 vs 奶奶, 舅舅, 姑姑, 叔叔阿姨), gifts and how to offer them, 敬酒 formulas and toast structure, 夹菜, the polite refusal dance (客气), and the questions parents ask (work, plans, housing, marriage) with graceful answers.
2. **Male register**: the add, reduce and keep lists from 6.8, plus banter, teasing and compliments between guys.
3. **Fast speech**: the reductions library from 6.7.
4. **Business**: WeChat etiquette, 饭局 behaviour, indirect refusal (我们再研究研究), contracts, numbers and money, 关系, face.
5. **Travel**: transport, hotels, food ordering, altitude and health, permits and guides, rural life, regional food.
6. **Daily life**: shops, pharmacy, phone calls, apps (支付宝, 微信, 美团, 滴滴), complaints and returns.
7. **Feelings and relationships**: flirting, compliments, apologising, comforting, arguing and making up.
8. **Internet language**: common RedNote and comment slang (绝绝子, 种草, 拔草, 破防, yyds, 酱紫), clearly marked as written and online register.

## Story library

v1 ships 3 complete stories, 4 outlined stories that the Story Remix pipeline can expand later, and a deck of side quests. Story subagents turn each summary below into a full bible JSON, then the story auditor reviews it. Every story follows the 5-act shape, 12 to 18 chapters of 5 to 8 minutes, with relationship meters, 2 to 3 branch points and at least one Primer Tale.

### Story 1: 见家长 · Meet the Family (family, daily life, culture)

**Level** B1 to B1+. **Setting**: summer, Shanghai Hongqiao, then high-speed rail to a small town in eastern Anhui. **Premise**: Ivan's first visit to his partner's family, building to Grandma's 80th birthday banquet.

| Character | Age | Role and voice |
| --- | --- | --- |
| {partnerName} | 28 | His partner and coach. Whispers tips, then gets pulled away so he must cope alone. |
| 妈妈 王阿姨 | 56 | Warm, anxious, talks fast, feeds everyone. Slight -eng heard as -en. Affection meter. |
| 爸爸 李叔叔 | 59 | Retired factory engineer, few words, tests through Chinese chess and baijiu. Respect meter. |
| 奶奶 | 82 | Sweet storyteller of the old days. Strongest local accent (n/l merger): the listening boss. Warmth meter. |
| 舅舅 张建国 | 50 | Loud logistics boss from Hefei, loves the drinking table, asks your salary, wants a US business deal. Fast speech. Face meter. |
| 表弟 阿杰 | 22 | Gen Z gamer, RedNote slang, becomes the bro Companion for male register. Trust meter. |
| 刘阿姨 | 60s | Neighbour and gossip. Comic relief. |

**Acts and chapters**

1. **Exposition**
   1. Hongqiao: train tickets, snacks; {partnerName} briefs him on kinship terms. Challenge: the family-tree game.
   2. The doorway: gift choice (never a clock: 送钟), slippers, first greetings. Challenge: correct forms of address.
   3. First dinner: 夹菜, the polite refusal dance, Dad's silence. Live scene: Mom's questions about his job. Hook: Dad says "Tomorrow, 6 a.m., we go fishing."
2. **Rising action**
   1. Fishing at dawn: few words, heavy subtext; Dad asks about his intentions. Live scene.
   2. Market with Mom: haggling, vegetables, the neighbour's gossip. Games: Haggle, Menu Rush.
   3. Night out with 阿杰: barbecue skewers, gaming, banter. Games: Say It Like a Local, slang decode.
   4. Grandma's stories: a Primer Tale from her youth. Challenge: accent listening.
   5. 舅舅 arrives: salary questions and a business pitch. Ivan mishears fast speech, says 好好好, and seems to agree to a deal. Dad is unhappy (舅舅's last venture failed). 舅舅 announces Ivan will toast Grandma in front of 30 relatives.
3. **Climax**
   1. Toast prep with 阿杰 and {partnerName}: 福如东海, 寿比南山. Game: Toast Master practice.
   2. The banquet: seating, rounds of 敬酒, 舅舅 pushing baijiu. Live scene with several relatives.
   3. 舅舅 raises the deal publicly. Ivan must decline indirectly and save everyone's face, then deliver the toast. Outcome depends on the meters.
4. **Falling action**
   1. Morning chess with Dad. He finally talks: how he met Mom. Primer Tale: 负荆请罪 if Ivan offended him.
   2. Day trip to a nearby mountain or old town; Mom packs food.
5. **Resolution**
   1. Farewell at the station: local specialties, Grandma's red envelope, a promise to return. The Narrator debriefs. Unlocks the Family Banquet phrase pack.

**Branch points**: accept or deflect the deal (2.5); drink or decline at the banquet (3.2); toast style: humble, funny or poetic (3.3). **Target structures**: 既然…就…, 不管…都…, 毕竟, 难怪, 要不是…, 恐怕, potential complements. **Culture**: gift taboos, 客气, seating order, 敬酒, 祝寿, red envelopes.

### Story 2: 成都夜话 · Chengdu After Dark (romance, action, travel, music)

**Level** B1+. **Setting**: Chengdu today. **Premise**: Ivan comes to record a track for his album with a local producer. The studio's prized 1980s tape of a legendary Sichuan folk singer vanishes, the owner is framed, and Ivan and a sharp-tongued sound engineer race to find it.

| Character | Age | Role and voice |
| --- | --- | --- |
| 林夏 Lin Xia | 29 | Sound engineer at a livehouse near 玉林路. Teases relentlessly, secretly soft. Slow-burn romance. Affection meter. |
| 胖哥 | 40 | Hotpot restaurant owner and informant. Big laugh, Sichuan-flavoured Mandarin, the bro Companion. Trust meter. |
| 陈阿婆 | 75 | Teahouse regular in 人民公园 who sees everything. Delivers a Primer Tale. |
| 老K | 45 | Smooth antiques collector, the antagonist. Speaks polished, formal Mandarin. |
| 张老板 | 55 | Studio owner, framed for the theft. |

**Acts**: (1) Arrival, hotpot (微辣 vs real spice), meeting 林夏 at soundcheck, the tape vanishes. (2) Clues across 宽窄巷子 and the teahouse (mahjong, ear cleaning); 胖哥's network; a motorbike chase through night markets; a Sichuan opera face-changing show where a mask hides the thief; a rooftop near-kiss. (3) Confrontation at the opera finale: Ivan must expose 老K in front of a crowd using what he learned. (4) The tape returns; Ivan and 林夏 record the old song together. (5) Rooftop at dawn, a kiss and a fade to black; she invites him on tour.

**Branch points**: trust 林夏 or 胖哥 with the key clue; choose the chase route; confess in Act 4 or wait. **Language**: action narration (居然, 果然, 偏偏, 幸亏, 差点儿, 哪怕…也…, 连…都…), flirting and teasing back, food and spice levels, directions, and Sichuan words to recognise (巴适, 要得, 安逸, 莫得, 晓得). **Primer Tale**: 卧薪尝胆 after the setback in Act 2.

### Story 3: 上海合伙人 · The Shanghai Deal (business, romance, culture)

**Level** B1+ to B2. **Setting**: Shanghai, with a team in Hefei. **Premise**: Ivan advises an American founder of an IT services company on a partnership with 晟云科技, a founder-led Shanghai software firm. Due diligence uncovers a problem that could kill the deal or cost a proud founder his face.

| Character | Age | Role and voice |
| --- | --- | --- |
| 陈总 陈国栋 | 58 | Founder. Old-school, generous, proud, runs on relationships and baijiu. Face meter. |
| 周敏 Zhou Min | 34 | COO with a Fudan MBA. Precise, witty, guarded. Ally, rival and slow-burn romance. Trust and affection meters. |
| 王师傅 | 52 | Company driver who knows everything. Bro Companion; drops Shanghainese words to recognise (阿拉, 侬). |
| 赵总 | 45 | Rival bidder from a Shenzhen firm. Smooth and aggressive. |
| 小刘 | 26 | Junior analyst who leaks information. |

**Acts**: (1) Pudong arrival, scanning WeChat codes, business cards, a local-cuisine lunch, the office tour. (2) The banquet and baijiu; due diligence finds revenue counted twice; 周敏 hints she knows; a KTV night; 赵总 makes a counter-offer. (3) The negotiation: Ivan raises the problem without making 陈总 lose face, using indirect language; 周敏 must choose a side. (4) A restructured deal; a walk on the Bund with 周敏, a near-kiss, interrupted. (5) The signing ceremony and speeches; a sequel hook (expansion to Chengdu).

**Branch points**: raise the problem in private or at the table; accept 赵总's dinner invitation; trust 周敏 with the evidence. **Language**: business register, indirect refusal, face phrases (给面子, 不好意思麻烦您), numbers (万, 亿, percentages), deal terms (股权, 估值, 尽职调查), and 之所以…是因为…, 一方面…另一方面…, 与其…不如…, 在…看来, 不至于. **Primer Tale**: 三顾茅庐 before the final pitch.

### Four outlined stories

| Story | Themes | Premise | Language focus |
| --- | --- | --- | --- |
| 雪域之路 · Road to the Roof of the World | Travel, adventure, culture | Train from Chengdu to Lhasa with a guided group. Altitude sickness, a warm guide (扎西) for whom Mandarin is a second language, permits and group logistics, monastery etiquette (walking clockwise), butter tea, Namtso. Climax: a blizzard on a pass and a fellow traveller to rescue. Human-scale and respectful; no politics. | Health and symptoms, weather, directions, describing feelings, respectful requests, listening to second-language Mandarin. |
| 时光邮局 · The Time Post Office | History, culture, Primer-style fable | In an old post office, letters arrive from other eras: a Tang poet in Chang'an, a Song tea merchant in Hangzhou, a 1930s Shanghai jazz singer, a 1980s Shenzhen entrepreneur. Each chapter is a vignette; Ivan replies by speaking or writing letters. | Narrating the past, chengyu and their origins, light classical flavour, written register and letter writing. |
| Livehouse兄弟 · Band of Brothers | Friends, music, male register | Ivan joins a Shanghai indie band (drummer 大刘, bassist 小马, frontman 老骆) before a battle of the bands. Barbecue nights, roasting each other, football, a fight over a song credit. Climax: the gig. | Casual male speech, jokes and teasing, arguing among friends, music words (节奏, 编曲, 混音). |
| 山里的学校 · The Mountain School | Rural life, culture, purpose | Ivan volunteers at a village school in the Guizhou mountains. A Miao harvest festival with the rice-wine welcome at the gate, a village head, kids who ask everything, and a landslide that cuts the road. Climax: organising the village to reopen it. Primer Tale: 愚公移山. | Rural and farming words, weather, teaching and explaining, toasts and songs, accented rural Mandarin. |

### Side quests

Short standalone missions of 2 to 4 minutes, usable inside any story or alone: getting a SIM card, a pharmacy visit for cold medicine, a haircut with a chatty barber, a return through online customer-service chat, a lost phone in the metro, a talkative DiDi driver curious about America, setting up mobile payment as a foreigner, a clinic visit, buying a gift for the partner's mother, and a call with a landlord.

## Subagent plan

Thirteen subagent roles split the work: 5 build or research, 8 check. No subagent ever audits its own output, and every audit loop runs at most 3 rounds before remaining issues are logged in `LEARNINGS.md` for Ivan.

**Brief template** (every subagent gets all five parts)

1. Goal in one sentence.
2. Inputs: exact files and sections of this prompt to read.
3. Output: exact path and format (JSON schema, markdown report, test files).
4. Acceptance criteria: how the orchestrator will judge it done.
5. Boundaries: what it must not touch.

| # | Role | When | Job | Output and acceptance |
| --- | --- | --- | --- | --- |
| 1 | Codebase Auditor (read-only) | M0 | Inventory the old repo: reusable pieces, dead code, deprecated APIs, security issues | `docs/audit-codebase.md`; every file in the keep/rewrite/delete table confirmed or challenged |
| 2 | API Verifier | M0 | Read current official docs for OpenAI Realtime GA, Anthropic SDK and model IDs, Azure Pronunciation Assessment for zh-CN (confirm whether prosody is supported), ts-fsrs, Serwist with the installed Next.js, Supabase SSR auth | `docs/API_NOTES.md` with versions, exact snippets and links; nothing in code may contradict it |
| 3 | Curriculum Architect | M4 | Research the HSK 3.0 standard (levels 4 to 7); expand the structure list to about 80 and fill the 8 packs | `content/curriculum/*.json` that validates against the schema, plus a sources list |
| 4 | Story Writers (3, in parallel) | M4 | One per full story: full bible, chapter skeletons, key scripted lines (Chinese, pinyin, English), challenge placements, Primer Tale text | `content/stories/<slug>/bible.json` that validates; every chapter maps to curriculum targets |
| 5 | Outline Writer | M4 | Expand the 4 outlined stories into bible skeletons (cast, acts, chapters, targets) without full lines | 4 skeleton bibles that validate |
| 6 | Language and Culture Auditor | M4, M5 | Native-speaker lens on all content: naturalness, level fit (known-word share), each character's register, etiquette and taboo accuracy, regional words, fast-speech items, no stereotypes, respectful handling of Tibet and minority cultures | Issue list with severity 1 to 3; writers fix; zero severity-1 issues to pass |
| 7 | Engagement Auditor | M4 | Score every story on the engagement rubric below | All categories 3 or higher, average 4 or higher, with concrete fixes for anything lower |
| 8 | Game and Feedback Reviewer | M2, M5 | Check every mini-game and card type against the Feedback Engine layers, the 90-second limit and fun | Checklist per game, all items passing |
| 9 | QA Engineer | M1 onward | Write and run Vitest unit tests and Playwright end-to-end tests on mobile emulation, file and fix bugs | Green test suite; coverage report on `server/` and `lib/` |
| 10 | Feedback Eval Builder | M2 | Build the 60+ utterance fixture set and the eval runner | `evals/feedback/`, a report with precision and recall |
| 11 | UX and Accessibility Auditor | M6, M8 | Screenshot every screen at 412 x 915 (Galaxy-class) and 390 x 844; check contrast, tap targets, text size, light theme, one-thumb reach, 2 taps or fewer to start a session | `docs/audit-ux.md` with screenshots; zero contrast failures |
| 12 | Security and Cost Auditor | M8 | Key exposure, RLS policies, rate limits, budget guard behaviour, prompt injection through news content (treat fetched text as data, never instructions) | `docs/audit-security.md`; all high findings fixed |
| 13 | Fresh-Eyes Product Reviewer | M8 | Play as Ivan for a simulated 7 days (advance the clock, mocked AI) through onboarding, Daily 15s, a full story chapter, Accent Lab and the News Desk | `docs/audit-product.md` listing friction, boredom and confusion points; top 5 fixed before the PR |

**Engagement rubric** (1 to 5 each)

- Hook in the first 60 seconds of every chapter.
- Clear stakes Ivan cares about.
- Distinct characters: you could tell who is speaking without names.
- Choices change something visible.
- Every chapter ends on a reason to come back.
- Pacing: no stretch longer than 90 seconds without Ivan acting.
- Humour and warmth.
- Romance tension (where present) that builds believably.
- Challenges feel like part of the fiction, not a quiz bolted on.
- Variety of activity types across a chapter.

## Testing, quality gates and definition of done

Nothing counts as done until it is tested against mocks in CI and, where keys exist, checked once against the real services.

**Unit tests (Vitest)**

- FSRS wrapper: due dates and state changes for each rating, leech detection, daily caps.
- Pleco parser: both export formats, malformed lines, UTF-8 with and without BOM, duplicates.
- Chinese utilities: segmentation, pinyin with tone marks, known-word ratio.
- Session planner: given a learner state and minutes, the plan fits the time and includes every required step.
- Story validator: level checks, target structures present, persona and content rules.
- Feedback Engine: schema validation, ranking, the 3-item cap, the confidence threshold, variant handling.
- Budget guard, rate limiter, news ingestion (dedupe, excerpt length cap).

**End-to-end tests (Playwright, Galaxy-class mobile emulation)**

- Onboarding through to the first Today screen, with a fake microphone stream (Chrome's fake media device flag and a recorded WAV).
- Pleco import and 20 triage swipes.
- A full Daily 15, start to finish, interrupted once and resumed.
- One story chapter: a choice, an embedded challenge and a mocked live scene, ending in an Upgrade Report that creates cards.
- Rip Through mode for 30 cards.
- Offline: review cards with the network off, then sync when it returns.
- PWA installability: manifest valid, service worker registered.
- Partner Mode: invite, record a sentence, rate an attempt.

**Evals (need real keys, run with `npm run eval:*`)**

- Feedback: 0.9 precision on the must-not-flag set, 0.8 recall on seeded errors.
- Story generation: 10 generated scenes, at least 90% pass the validator on the first try, known-word share within 85 to 95%.

**Performance budgets**: Today screen interactive in under 2 seconds on a throttled 4G mid-range profile; card flip under 100 ms; micro feedback under 1 second; turn feedback under 3 seconds with real keys.

**Definition of done**

- [ ] `npm run lint`, `typecheck`, `test` and `build` all pass with zero errors.
- [ ] Every feature in 6.1 to 6.11 works end to end against mocks.
- [ ] 3 complete stories and 4 skeleton stories validate, with zero severity-1 language issues and engagement scores of 3 or higher in every category.
- [ ] Curriculum JSON covers about 80 structures and all 8 packs.
- [ ] Feedback and story evals meet their targets, or `LEARNINGS.md` explains the gap and the plan.
- [ ] UX, security and product audits are complete, with top issues fixed.
- [ ] Deployed to a Vercel preview URL (if keys exist) and installable on Android Chrome.
- [ ] `README.md` rewritten: what Primer is, setup, env vars, scripts, architecture, how to add a story.
- [ ] `docs/PLAN.md`, `docs/LEARNINGS.md` and the audit reports committed; PR opened from `primer-v1` with a summary, screenshots and a list of keys Ivan still needs to add.

## What Ivan does by hand

Five accounts, one install and one export; the build session lists anything else it needs in the PR.

1. **Keys** in Vercel and `.env.local`: Anthropic API key, OpenAI API key, Azure Speech key and region, Supabase project URL plus anon and service-role keys. Optional: a Gemini key for scene images.
2. **Vercel**: import the repo, add the env vars, deploy `primer-v1` as a preview.
3. **Install on the Galaxy S26**: open the deployed URL in Chrome, tap the menu, choose Install app (or Add to Home screen), then allow microphone access on first use.
4. **Pleco export**: in Pleco, Import/Export, Export Cards as a text file, send it to yourself, then upload it in Sort the Pile.
5. **Partner Mode**: send the invite link when ready.
6. **Budget**: confirm the daily and monthly caps in Settings.

## Sources

- [The Diamond Age (Wikipedia)](https://en.wikipedia.org/wiki/The_Diamond_Age): the Primer, its ractor Miranda, tales mapped onto Nell's life.
- [Andy Matuschak: Nell doesn't know or share the Primer's goals](https://notes.andymatuschak.org/z6mg4iibFwrKipuEYQvBuA9cxnjvZ2vG2QgQ9) and [Nell doesn't do any original thinking inside the Primer](https://notes.andymatuschak.org/z325r7Z7eRaocLjg6ADX4tfzUPWDSaynTCbcQ): the reactivity critique behind the Agency principle.
- [Breaking the intermediate Mandarin plateau (Zhong Chinese)](https://zhongchinese.pages.dev/articles/guides/intermediate-mandarin-plateau): 80 to 90% comprehensible input, sentence mining.
- [RemNote: the FSRS algorithm](https://help.remnote.com/en/articles/9124137-the-fsrs-spaced-repetition-algorithm): 20 to 30% fewer reviews than SM-2 at the same retention.
- [Azure: use pronunciation assessment](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment): prosody assessment, continuous mode, zh-CN support.
- [Callier: gendered sentence-final particles in conversational Mandarin](https://www.ling.upenn.edu/NWAVE/abstracts/nwav36_callier.pdf), [Baumel: gendered SFPs in Taiwan Mandarin](https://dash.harvard.edu/entities/publication/a7441a53-f97d-431b-9a1d-1f5ae2aae068), [PolyU thesis on SFP le and gender](https://theses.lib.polyu.edu.hk/bitstream/200/13810/3/8251.pdf): basis for the register guidance.
- [Chinese Forums: exporting Pleco flashcards](https://chinese-forums.com/forums/topic/45533-pleco-flashcards-to-anki-flashcards): the Pleco text export.
