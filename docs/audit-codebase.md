# Codebase Audit: FluentAI (Spanish) → Primer (Mandarin-first PWA)

Audited: branch `primer-v1` @ `d25ae9f` (same as `origin/generate-new-scene`). Read-only audit, 2026-12-07.
Note: other agents changed the working tree during the audit (deleted the backups and `.cursorrules`, added `lib/schemas/`, `tests/` and vitest). This report describes the committed `d25ae9f` code. The new `lib/schemas/*` files are listed for completeness.
Stack today: Next 15.4.6 (App Router, Turbopack dev), React 19.1, Tailwind v4, TypeScript strict, `@google/generative-ai` 0.24.
Dependencies that are missing: zod, Supabase, a test runner, PWA manifest or service worker. Nothing is persisted on a server: all state is in `localStorage` or React state.

**Runtime flow today:** `app/page.tsx` → `components/CYOA.tsx`, which uses `useRealtime` (WebRTC voice), `/api/assess` and `/api/generate-scene-with-image`.
Not used at runtime: `Chat.tsx`, `/api/chat`, `/api/generate-scene`, `/api/scene-image`, `/api/extract-facts`, `lib/character-memory.ts`, `lib/mini-games.ts`, `MiniGames.tsx` and `app/lessons`.

---

## 1. File-by-file inventory

Verdicts: **keep** (as is or with small changes) · **evolve** (keep the shape, change the internals) · **rewrite** (keep the idea, write new code) · **delete**.

| Path | Purpose | LOC | Verdict | Reason |
|---|---|---|---|---|
| app/layout.tsx | Root layout, Geist fonts, "FluentAI" metadata | 30 | rewrite | Needs Primer metadata, PWA manifest/viewport, `lang`, a CJK font (Noto Sans SC). |
| app/globals.css | Tailwind v4 import, rose palette, paper texture | 44 | evolve | The tokens and texture are fine to reuse. Retheme it. |
| app/favicon.ico | Default favicon | n/a | delete | Replace with Primer icons (PWA icon set). |
| app/page.tsx | Home; renders CYOA; ~75 lines of commented-out persona picker | 157 | rewrite | Mostly dead commented code. Imports `Chat` and persona state but never uses them. Has a "MUST FIX" note about audioRef. |
| app/lessons/page.tsx | Old story picker with static choices and no AI | 84 | delete | Duplicates CYOA's picker. Not linked anywhere. |
| app/api/realtime/session/route.ts | Mints a beta Realtime session | 73 | rewrite | Beta endpoint and header, logs full instructions, accepts any system prompt from the client. |
| app/api/assess/route.ts | Spanish grader, gpt-4o-mini, `json_object` | 94 | rewrite | Good response contract. Needs zod and structured outputs, and must be Mandarin-aware. |
| app/api/extract-facts/route.ts | Extracts 1-3 user facts as a JSON array | 85 | evolve | Useful, but nothing calls it (its only caller is unused). Needs a schema and injection-safe prompting. |
| app/api/generate-scene/route.ts | OpenAI scene generator | 112 | delete | Dead: never called. Superseded by the `-with-image` route. Its prompt ideas belong in Story Engine v2. |
| app/api/generate-scene-with-image/route.ts | Gemini scene JSON, then Gemini image, saved to `public/` | 223 | rewrite | The live generation path. Uses an image model for text, a deprecated SDK, writes to disk (fails on Vercel) and has 34 `console.log` calls. |
| app/api/scene-image/route.ts | gpt-image-1 image to b64 | 41 | delete | Dead, and broken: `response_format` and `512x512` are not valid for gpt-image-1. |
| app/api/chat/route.ts | Streams gpt-4o-mini chat completions | 83 | delete | Dead. An unauthenticated open proxy (client sends any system prompt). |
| components/CYOA.tsx | God component: story picker, realtime chat, scene generation, image display | 791 | rewrite | ~30 state vars, 40 `console.*`, a debug log on every render, assessment UI commented out. Not mobile-first. |
| components/CYOA.tsx.backup | Older CYOA | 673 | delete | Backup file. Git history already keeps it. |
| components/Chat.tsx | Standalone realtime chat UI | 148 | delete | Imported but used only in commented code. Stale-closure bug in `onCompleted` (fixed in CYOA). |
| components/Chat-backup.tsx | Same file, fully commented out | 148 | delete | Dead backup. |
| components/MiniGames.tsx | Loading-screen mini-game overlay | 85 | delete | The whole file is commented out. It calls undefined functions (`GameRenderer`, `createVocabularyGame`) and a field that does not exist (`learning.weaknesses`). Mine the idea only. |
| hooks/use-realtime.ts | Browser WebRTC client for the Realtime API | 280 | evolve | Keep the peer-connection skeleton. Rewrite event handling (beta names, substring matching, an invalid event type). |
| hooks/use-speech-recognition.ts | Web Speech API wrapper, hard-coded `es-ES` | 96 | delete | Duplicates Realtime transcription and opens a second mic consumer. Its "Start mic" button can trigger duplicate responses. |
| lib/story-engine.ts | Story/Scene/Choice/Run types, load, run helpers, placeholder `generateNextScene` | 187 | evolve | Types are worth keeping. `generateNextScene` is a stub. `buildSceneHistory` has an index bug. `applyChoice` ignores `next`. |
| lib/character-memory.ts | Facts, relationship, learning insights in localStorage | 310 | evolve | Good model. Not used by anything. Breaks on Hanzi (see §4). |
| lib/personas.ts | 3 Spanish personas (Sofía, Valentina, Camila) with system prompts | 50 | evolve | Keep the `Persona` type. Rewrite the prompts: drop "flirty" and "never say you're an AI". |
| lib/storage.ts | localStorage profile: vocab/grammar/culture, mastery 1-5 | 119 | delete | Replace with FSRS cards in Supabase. Only `selectedPersonaId` is ever written, so there is no user data to migrate. |
| lib/mini-games.ts | MiniGame type and four game sub-types | 47 | evolve | Types only, nothing uses them. Good seed for a drills module (rename `spanish` → `target`). |
| lib/types.ts | AssessRequest/AssessResponse, CEFR, AssessmentType | 33 | evolve | Turn into zod schemas. `AssessmentType` does not match `Assessment.type` in story-engine. |
| lib/schemas/common.ts | *New during this audit (builder work, not in `d25ae9f`).* zod primitives: LanguageCode, LevelBand, HskLevel, Register, BilingualLine | 37 | keep | New Primer code, not legacy. Should replace `CEFR` in lib/types. |
| lib/schemas/feedback.ts | *New during this audit (builder work).* Feedback Engine zod contract (category, severity, original→corrected) | 142 | keep | New Primer code. Its feedback item should include the old assess fields (`rule`, `retry_prompt`, `next_hint`); see §2 row 5. |
| public/stories/*.json (4) | Spanish story content | 177 | keep → move | See §5. Two of the three listed stories currently fail to load. |
| public/stories_and_characters/** (14 images, 22 MB) | Character art and Gemini-generated scene PNGs | n/a | evolve | Keep 3-4 character portraits for the Spanish toggle and move them to Supabase Storage or `content/es/`. Delete the 6 generated `scene-*.png` files and the duplicate `caf--en-barcelona/` folder. |
| public/*.svg (5) | create-next-app boilerplate | n/a | delete | Unused. |
| package.json | Scripts and dependencies | 27 | rewrite | `next lint` is removed in Next 16. Swap `@google/generative-ai` for `@google/genai`. Add zod, supabase-js, an FSRS library (`ts-fsrs`) and vitest. |
| next.config.ts | Empty config | 7 | evolve | Add PWA/headers (CSP, Permissions-Policy for the microphone) and image config. |
| tsconfig.json | Default strict config, `@/*` alias | 28 | keep | Fine. Could raise the target to ES2022. |
| eslint.config.mjs | FlatCompat with next/core-web-vitals | 16 | evolve | Move to native flat config when upgrading Next. |
| .cursorrules | Editor and collaboration rules | 7 | delete | Replace with CLAUDE.md, carrying over the user's preferences (see table row 12). |
| README.md | Feature-idea backlog plus create-next-app boilerplate | 58 | rewrite | Keep the idea list (see §6). Drop the boilerplate. |

---

## 2. Decision table: verdicts

| # | Item | Spec decision | Verdict |
|---|---|---|---|
| 1 | app/api/realtime/session/route.ts | Rewrite for GA, client secrets, gpt-realtime-mini, remove logging | **Confirmed, with additions.** The model is already `gpt-realtime-mini` (last commit), but it still uses beta `POST /v1/realtime/sessions` with `OpenAI-Beta: realtime=v1` and the flat beta session shape (`modalities`, `input_audio_format`, `voice`). Also: (a) stop accepting `storySystemPrompt` from the client; build instructions on the server from IDs (story, scene, persona, user), otherwise anyone can mint sessions with any prompt on our key. (b) Switch transcription from `whisper-1` to `gpt-4o-mini-transcribe`/`gpt-4o-transcribe` with `language: "zh"`. (c) Add auth and rate limiting. (d) Don't echo upstream error bodies to the client. |
| 2 | hooks/use-realtime.ts | Keep and harden | **Challenged (partly).** Keep the WebRTC skeleton (peer connection, `oai-events` data channel, mic track, SDP exchange, listener sets, cleanup on unmount), about 40% of the file. The event layer needs a rewrite, not hardening: it matches beta event names by substring (`includes("output_text.delta")`, `response.audio_transcript.delta`), and it sends `{type:"input_text"}`, which is not a valid client event (should be `conversation.item.create` with an `input_text` content part). The SDP goes to beta `/v1/realtime?model=` with the beta header (GA: `/v1/realtime/calls`). It never sends `session.update`, so the persona keeps the first scene's instructions after the scene changes. Per-response `voice` override (narrator voice) is unreliable once audio has played. It logs every data-channel message, including transcripts. Option: use `@openai/agents-realtime` (`RealtimeSession` with WebRTC transport) and keep a thin hook around it. |
| 3 | lib/story-engine.ts | Evolve into Story Engine v2 | **Confirmed.** Note: `generateNextScene` is a placeholder. Real generation lives in CYOA plus the Gemini route, so v2 should absorb both. Fix `buildSceneHistory` (it pairs `scenes.slice(-4)` with `run.history[0..3]`, which mismatches choices once there are more than 4 scenes). `handleChoice` adds two history entries per choice (once in `applyChoice`, once after generation). Bring back the authored-graph `next` field that the older JSON uses, so v2 can mix authored and generated scenes. |
| 4 | lib/character-memory.ts | Keep model, move to Supabase | **Confirmed, with caveats.** (a) It is dead code today; nothing imports it. (b) `areSimilarFacts` normalizes with `/[^a-z0-9\s]/g`, which strips every Hanzi and accent, so any two Chinese facts compare as "similar" and merge into one. Use embeddings or an LLM-dedupe step instead. (c) `calculateRelationshipChange` looks for Spanish strings (`por favor`, `gracias`), never goes down, and `mood` is never updated. (d) `Date` objects in JSON: use ISO strings or `timestamptz`. |
| 5 | app/api/assess/route.ts | Rewrite as Mandarin Feedback Engine with zod | **Confirmed.** Keep the response contract (`ok/score/feedback/correct/incorrect/rule/retry_prompt/next_hint/attemptsRemaining`), the server-side `attemptsRemaining` and score clamping. Add: zod and structured outputs (`json_schema`, not `json_object`), Mandarin fields (hanzi, pinyin, per-syllable tone errors, measure words), a current model, input length limits, and no `details: t` leakage. `max_tokens: 180` is too small for richer feedback. |
| 6 | app/api/extract-facts/route.ts | Keep, adapt | **Confirmed.** It is unreachable today. Adapt it: structured output `{facts: string[]}` (a bare array cannot use `json_object` mode and fails if the model wraps it in fences). Put user text in a delimited data field instead of interpolating it into the prompt. Write the facts in English (or the user's L1) so they stay language-neutral. Return confidence from the model instead of the hard-coded 80. |
| 7 | lib/storage.ts | Replace with FSRS cards | **Confirmed.** No real data to migrate: the `upsertVocabulary`/`upsertGrammar`/`addMessage` methods are never called, and only `selectedPersonaId` is written. Do not reuse `MasteryLevel`. Only the idea of `timesCorrect/timesIncorrect` maps loosely onto FSRS review logs. |
| 8 | lib/mini-games.ts, components/MiniGames.tsx | Mine for ideas | **Confirmed.** Delete the component (it is fully commented out and would not compile). Keep the `MiniGame` union as a seed for drills. Best idea: **MemoryGame**, "What does your character remember about you?", built from character-memory facts. Also: show a mini-game while generation is loading (the idea behind the TODO at CYOA line 656). |
| 9 | app/api/generate-scene*, scene-image | Keep image gen optional behind flag | **Challenged.** These are three different routes. `generate-scene` (OpenAI) and `scene-image` (OpenAI, invalid params) are dead: delete them. `generate-scene-with-image` is the only live one, and it mixes two jobs. Split it: scene text goes into Story Engine v2 (zod-validated, text model, any provider), and an optional `/api/scene-image` sits behind a flag. Problems to fix: it uses `gemini-2.5-flash-image` for text JSON generation; it uses the deprecated `@google/generative-ai` SDK (move to `@google/genai`); it ignores the `imagePrompt` the client builds; it parses JSON with a regex; it writes PNGs into `public/` (fails on serverless read-only filesystems, unbounded disk use, already 22 MB committed); it logs the whole prompt. Store images in Supabase Storage keyed by a hash (reuse the sha256 idea from `scene-image`). |
| 10 | components/Chat*.tsx, CYOA.tsx (+ .backup) | Rewrite mobile-first, delete backups | **Confirmed.** Also delete `Chat.tsx` itself (only used in a commented block) and `app/lessons/page.tsx`. Patterns worth carrying into the rewrite: dedupe guard on completion (`assistantCompletedRef`), streaming bubbles shown separately from committed messages, `Listening`/`Processing` status chips, and the gate `canContinue = !isGated \|\| ok \|\| attempt >= maxAttempts`. |
| 11 | stories JSON (public/stories) | Keep behind a Spanish toggle | **Challenged (needs a migration first).** The files have two incompatible schemas. Only `cafe-b1.json` matches the `Story` type. `backpacking-b1.json` and `cia-b2.json` use the old schema (`personas`, `sceneIds`, `choices[].next`, no `character`) and fail `loadStory` validation ("Invalid story structure"), so 2 of the 3 stories in the picker are broken today. `cafe-b1-backup.json` is old-schema and has wrong image extensions (`.png` vs real `.jpeg`). Write a one-time normalizer to the v2 schema before moving the files to `content/es/` (see §5). |
| 12 | .cursorrules | Replace with CLAUDE.md | **Confirmed.** Carry these preferences into CLAUDE.md: for big technical decisions, give 3+ alternatives with pros and cons plus a recommendation; explain new concepts and quiz the user; the user is an intermediate coder with a full-time job, so prefer simplicity, reliability, smooth UX and beautiful UI; **never delete purpose or placeholder comments**. |

Not in the table, decided above: `app/api/chat` delete · `app/lessons` delete · `use-speech-recognition` delete · `lib/personas` evolve · `lib/types` evolve to zod · `public/*.svg` delete · 22 MB of images prune or move.

---

## 3. Data shapes worth preserving (verbatim)

```ts
// lib/story-engine.ts
export type StoryChoice = {
  id: string
  label: string
  tags?: string[]
}

export type Assessment = {
  type: "speak" | "write" | "puzzle" | "vocabulary_flashcards" | "grammar_quiz" | "comprehension" | "pronunciation_practice"
  prompt: string
  tags?: string[]
  level?: "A1" | "A2" | "B1" | "B2" | "C1" | "C2"
  maxAttempts?: number      // default 3
  successThreshold?: number // default 70
  instructions?: string     // rubric hints to evaluator
}

export type StoryScene = {
  id: string
  narrative: string
  language_focus?: string[]
  image_prompt_seed?: string
  image_url?: string // For generated images
  assessment?: Assessment
  choices: StoryChoice[]
  isGenerated?: boolean // Track if AI-generated
}

export type Character = {
  id: string
  name: string
  image: string
  personality: string
}

export type Story = {
  id: string
  title: string
  difficulty: string
  setting: string
  character: Character
  scenes: StoryScene[]
}

export type StoryRun = {
  storyId: string
  currentSceneId: string
  history: Array<{ sceneId: string; choiceId?: string }>
}

// Commented-out "PHASE 2" idea in story-engine.ts, worth keeping for v2:
export type DynamicScene = {
  id: string
  narrative: string
  generated: true
  character_memory_context: string[] // References to relevant memories
  media_assets: {
    character_image?: string // Pre-generated or user-specific
    scene_image?: string    // Generated on-demand
    scene_video?: string    // Pre-generated loops only
  }
}
```

Fields in the JSON that are not in the types (restore them in v2): `choices[].next?: string`, `scenes[].media_assets?.character_image`, and on stories `personas?: string[]` and `sceneIds?: string[]`.

```ts
// lib/character-memory.ts
export type CharacterMemory = {
  userId: string
  characterId: string
  // Essential facts (max 10 to start)
  facts: Array<{
    fact: string
    confidence: number
    lastSeen: Date
  }>
  // Relationship tracking
  relationship: {
    level: number        // 0-100, starts at 50
    interactions: number // Count of scenes together
    mood: string        // "friendly", "professional", etc.
  }
  // Learning insights
  learning: {
    strengths: string[]
    struggles: string[]
    lastAssessmentScore: number
  }
}
```

Behaviour to port: the default is `level 50, mood "friendly"`. `mergeFacts` raises confidence by 10 on a repeat (capped at 100) and keeps the top 10 facts, sorted by 0.7·confidence + 0.3·recency in days. Relationship gain per scene is capped at +5. Strengths and struggles are capped at 5 each, and a skill moves from struggles to strengths when it passes. `getMemorySummary()` makes a one-line prompt context: `Relationship level: X/100 (mood). Key facts: … Learning: Strengths … | Struggles …`.

```ts
// lib/personas.ts
export type Persona = {
  id: string
  name: string
  locale: string
  description: string
  systemPrompt: string
  avatarEmoji: string
}

// lib/mini-games.ts
export type MiniGame = {
  id: string
  type: 'vocabulary' | 'grammar' | 'pronunciation' | 'memory_review'
  title: string
  estimatedTime: number // seconds
  difficulty: 'A1' | 'A2' | 'B1' | 'B2'
  data: VocabularyGame | GrammarGame | PronunciationGame | MemoryGame
}
export type VocabularyGame = {
  type: 'vocabulary'
  words: Array<{ spanish: string; english: string; image?: string }>
  gameMode: 'flashcards' | 'multiple_choice' | 'typing'
}
export type MemoryGame = {
  type: 'memory_review'
  character: string
  facts: string[]  // From character memory!
  question: string // "What does Sofia remember about you?"
}
export type GrammarGame = {
  type: 'grammar'
  rules: Array<{ spanish: string; english: string; example: string }>
  gameMode: 'quiz' | 'fill_in_the_blank'
}
export type PronunciationGame = {
  type: 'pronunciation'
  words: Array<{ spanish: string; english: string; audio: string }>
  gameMode: 'listen_and_repeat' | 'typing'
}

// lib/types.ts  (the assess contract; turn into zod)
export type AssessmentType = "speak" | "write" | "puzzle" | "vocabulary" | "grammar" | "comprehension"
export type CEFR = "A1" | "A2" | "B1" | "B2" | "C1" | "C2"
export type AssessRequest = {
  type: AssessmentType
  text: string
  tags?: string[]
  level?: CEFR
  locale?: string
  attempt: number
  maxAttempts: number
  successThreshold?: number
  instructions?: string
  context?: { storyId?: string; sceneId?: string; personaId?: string }
}
export type AssessResponse = {
  ok: boolean
  score: number
  feedback: string
  correct: string
  incorrect?: string
  rule?: string
  retry_prompt?: string
  attemptsRemaining: number
  next_hint?: string
  type: AssessmentType
  level?: CEFR
}

// hooks/use-realtime.ts
export type RealtimeState = {
  connected: boolean
  error?: string
  isServerListening?: boolean
  isProcessing?: boolean
}
```

Notes for Primer: CEFR is not the natural scale for Mandarin. Add `HSK1..HSK6` (or the HSK 3.0 bands 1-9) and map them to CEFR for the Spanish toggle. The mini-game `spanish` field should become `target` plus `pinyin?`.

---

## 4. Deprecated APIs, outdated patterns, security, dead code

**Deprecated or outdated**
- Realtime beta everywhere: `POST /v1/realtime/sessions`, the `OpenAI-Beta: realtime=v1` header (session route and SDP fetch), `client_secret.value`, and the flat session shape (`modalities`, `input_audio_format`, `voice`, `input_audio_transcription`). GA uses `POST /v1/realtime/client_secrets` (`{session:{type:"realtime", model, instructions, audio:{input:{transcription, turn_detection}, output:{voice}}}}`) returning an ephemeral `value`, SDP to `POST /v1/realtime/calls`, `output_modalities`, and renamed events (`response.output_text.delta`, `response.output_audio_transcript.delta`). Check the current docs when building.
- Invalid client event `{type:"input_text"}` in `sendTextAndStartResponse` and `speakNarratorLine`, so typed messages and the narrator never reach the model.
- `whisper-1` transcription is weak for Mandarin; use the gpt-4o-*-transcribe family.
- Old models: `gpt-4o-mini` with Chat Completions and `json_object` (assess, extract-facts, generate-scene, chat). Use the Responses API (or the current SDK) with `json_schema` structured outputs. No `openai` SDK is installed; it is all raw `fetch`.
- `gpt-image-1` is called with `response_format:"b64_json"` and `size:"512x512"`, neither of which is valid for that model.
- `@google/generative-ai` is deprecated and replaced by `@google/genai`. `gemini-2.5-flash-image` is used for text JSON.
- Next 15 specifics: the `next lint` script (removed in Next 16, use the ESLint CLI), the `next dev --turbopack` flag (default in 16), and FlatCompat ESLint config. Plan to start Primer on current Next (16.x). No `middleware.ts` exists, so the `proxy.ts` rename does not affect us.
- Raw `<img>` instead of `next/image`. `crypto.randomUUID()` is used without a fallback (fine for modern browsers).

**Security**
- No auth and no rate limiting on any of the 7 API routes. Each one spends the OpenAI or Gemini key.
- Open proxies: `/api/chat` (any `system` plus `messages`) and `/api/realtime/session` (any `storySystemPrompt`) let anyone use our key for arbitrary prompts.
- Prompt and PII logging: the session route logs full instructions; `generate-scene-with-image` logs story context, the user's choice and the last 4 chat messages; `use-realtime` logs every data-channel message (live transcripts) and the full prompt in the browser console; CYOA logs full API responses and a state dump on every render.
- Upstream error bodies are returned to the client (`details: t`, `details: content`).
- Prompt injection: user text (`userChoice`, `chatHistory`, `narrative`) is interpolated directly into prompts. There are no length limits and no schema validation of request bodies (`storyContext.character.name` will crash on bad input).
- Filesystem writes from a request handler (`saveImageLocally` into `public/`). The folder name is sanitized, so there is no path traversal, but it allows unbounded disk use and fails on serverless.
- API keys: none are exposed to the client (no `NEXT_PUBLIC_*`). The ephemeral realtime secret flow is the right pattern; keep it.
- Persona prompts say "flirty" and "Never mention that you're an AI… you are Sofía, period." Drop both for Primer. Companion-chatbot AI-disclosure rules increasingly require the opposite.
- No CSP or Permissions-Policy headers. The microphone is requested without explaining why.

**Bugs and dead code**
- Dead routes: `/api/chat`, `/api/generate-scene`, `/api/scene-image`. `/api/extract-facts` is reachable only through unused `character-memory.ts`.
- Dead modules: `lib/character-memory.ts`, `lib/mini-games.ts`, `lib/storage.ts` (only `selectedPersonaId`), and `generateNextScene`.
- Dead files: `components/MiniGames.tsx` (all comments), `Chat-backup.tsx`, `CYOA.tsx.backup`, `cafe-b1-backup.json`, `app/lessons/page.tsx`, about 75 commented lines in `page.tsx`, and commented assessment UI in CYOA. Unused state in CYOA: `imgB64`, `imgCache`, `userMessageCount`, `answer`, `assessLoading`, `doAssess` (its UI is commented out).
- `useRealtime` is called with `story.character.id` as `personaId`, but the session route ignores it once `storySystemPrompt` is set.
- CYOA effects depend on the whole `storyRealtime` object (new every render), so listeners re-subscribe on every render.
- Instructions are frozen when you connect. Scene changes never send `session.update`.
- "Start mic" (Web Speech) plus server VAD with `create_response:true` plus a forced `createResponseNow()` can produce duplicate responses.
- `setMessages` is called inside a `setAssistantStream` updater (a side effect in a state updater; double-invoked in StrictMode, saved only by the dedupe guard).
- The `audioRef` is passed down from `page.tsx`, which has an open "MUST FIX" comment.

---

## 5. Spanish content inventory

**How it loads:** `loadStory(id)` in `lib/story-engine.ts` runs `fetch('/stories/${id}.json', {cache:"no-store"})` and then checks `id`, `scenes[]` and `character`. The list of stories is hard-coded twice as `storyMeta` (in `CYOA.tsx` and `app/lessons/page.tsx`): `cafe-b1`, `backpacking-b1` (B1) and `cia-b2` (B2). `cafe-b1-backup` is not listed. Choices do not follow `next`: every choice calls the Gemini generator, so authored scenes after the first are never reached.

| File | Schema | Top-level keys | Scene keys | Works today? |
|---|---|---|---|---|
| cafe-b1.json | **current** (`Story`) | id, title, difficulty, setting, character{id,name,image,personality}, scenes | id, narrative, language_focus, image_prompt_seed, assessment{type,prompt,level}, choices[{id,label,tags}] | **Yes.** 1 scene, 3 choices; everything after that is generated. |
| backpacking-b1.json | legacy graph | id, title, difficulty, setting, personas["valentina"], sceneIds, scenes | id, narrative, language_focus, image_prompt_seed, assessment? {type,prompt,tags,level}, choices[{id,label,tags,next}] | **No.** No `character`, so it fails validation. 3 scenes, looping graph. |
| cia-b2.json | legacy graph | id, title, difficulty, setting, personas["camila"], sceneIds, scenes | same as above | **No.** Same failure. 3 scenes, ends at `stakeout-1` (`choices: []`). Persona is Camila (es-AR) in a CDMX setting. |
| cafe-b1-backup.json | legacy graph plus media | id (`cafe-b1`, which collides), title, difficulty, setting, personas["sofia"], sceneIds, scenes | adds `media_assets.character_image` | Not listed. 4 authored scenes. 2 image paths point to `.png`, but the files are `.jpeg`. |

Assets referenced: `/stories_and_characters/barcelona_barista/*` (Sofía). The CIA images (`cia_agent_female.png`, `cia_agent_male/*`) are not referenced by any story. The Valentina and Camila stories have no art.

**Migration plan to `content/es/` (keeps it working):**
1. Define a v2 zod `Story` schema that is a superset: `character` is required, plus optional `next` on choices, `media_assets` on scenes and `language: "es" | "zh"` on the story.
2. One-time normalizer: legacy `personas[0]` becomes `character` (taking name and personality from `lib/personas.ts`). Drop `sceneIds`. Fix the `.png`→`.jpeg` paths. Rename the backup's id (for example `cafe-b1-classic`) or merge its 4 authored scenes into `cafe-b1`.
3. Move the files to `content/es/stories/*.json` and import them statically (or read them at build time) instead of fetching from `public/`. Build the story list from the directory or an `index.json` instead of hard-coded `storyMeta`.
4. Story Engine v2: when a choice has `next`, follow the authored scene; when it has none, generate. This brings the authored content back.
5. Move the 4 Sofía images to `content/es/assets/` or Supabase Storage. Delete the generated `scene-*.png` files.

---

## 6. Top 10 ideas to carry forward

1. **Story-driven voice roleplay**: a character with a setting and personality, live over WebRTC, with the scene narrative injected into the instructions.
2. **Hybrid authored plus generated scenes**: authored openers (`next` graph), then LLM-generated continuations with 2-3 tagged choices (`story-progression` / `character-development` / `action`).
3. **Assessment-gated progression**: a scene can carry an `Assessment` (type, prompt, level, `maxAttempts` 3, `successThreshold` 70, rubric `instructions`); choices unlock when `ok || attempts exhausted`.
4. **Feedback contract**: `correct`, `incorrect`, `rule`, `retry_prompt`, `next_hint`, with warm, short feedback. Extend it with tones, pinyin and Hanzi.
5. **Character memory**: facts with confidence and recency decay (top 10), a 0-100 relationship level, mood, strengths and struggles, and `getMemorySummary()` injected into prompts.
6. **Narrator vs character voice**: a separate narrator voice reads feedback nudges ("Excelente…/Casi…"). Implement it as client-side TTS or a second response, not a voice switch mid-session.
7. **MemoryGame**: "What does your character remember about you?", a review drill built from memory facts. Use mini-games to cover generation latency.
8. **Content-addressed scene images**: a sha256 of `story:scene:prompt` as the cache key, an optional image per scene behind a flag, and a fallback to the character portrait.
9. **Predictive difficulty and stealth pre-teaching** (README): seed easier forms of an upcoming structure before the lesson that introduces it.
10. **Voice shadowing with per-syllable feedback** (README ⭐): this suits Mandarin tones well (green/red per syllable, replay the problem syllable). Runners-up from the README: dream journal, micro-moment prompts, cultural feed.
