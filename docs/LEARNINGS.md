# Learnings and decisions log

Running log of what broke, what was decided and why. Newest at the bottom.

## 2026-12-07: M0
- **Codebase audit** (docs/audit-codebase.md): 2 of 3 Spanish stories failed their own loader (old schema); realtime used the shut-down beta; `/api/chat` and `/api/realtime/session` accepted client-supplied system prompts (open proxies on our keys); prompts were logged on server and client; 22 MB of generated PNGs lived in `public/`; character memory was dead code whose fact-dedupe stripped all Hanzi. Rewrote everything; kept data shapes for memory and story runs.
- **API verification** (docs/API_NOTES.md) changed several spec assumptions:
  - `gpt-realtime-mini` shuts down 2027-01-20 → default `gpt-realtime-2.1-mini`, premium `gpt-realtime-2.1`. Sessions have no server-side duration cap, so we enforce 90 s idle / 15 min max ourselves.
  - Claude 5.5 rejects `temperature` and forced `tool_choice` → native `output_config.format` structured outputs with `zodOutputFormat`, then zod validation and one retry.
  - Azure Pronunciation Assessment for zh-CN has **no prosody and no tone score** → tone feedback comes from our own pitch tracking.
  - ts-fsrs 6 is a breaking rewrite that needs Node 24 → pinned **ts-fsrs 5.4.2** (FSRS-6 algorithm, Node 20+). Revisit when Vercel and local both run Node 24.
  - `@serwist/next` is webpack-only → `@serwist/turbopack`.
  - TypeScript pinned to 6.0.x: typescript-eslint and eslint-config-next don't accept TS 7 yet.
  - Supabase: new `sb_publishable_` / `sb_secret_` keys; `getClaims()` on the server.
- **Container quirk**: `NODE_ENV=production` made npm skip dev dependencies → `.npmrc` with `include=dev`.
- **Local-first data** (Dexie + sync queue) instead of server-first: offline review and instant resume are core requirements; Supabase becomes optional, so every feature is testable without it.
- **Auth is optional for Ivan.** The app never forces sign-in; only `/partner` requires a session.
- **Pleco export is XML, not .txt.** Ivan's file is `plecoflash formatversion 2` XML: 11,548 cards, 31 categories, including a full HSK 3.0 level tree (L1-L6 + 7-9 ≈ 11,044 words) and personal decks (Interpreting, Business Chinese, 孫中山 book, 活着). Only 884 cards have review history (2019-2026). The parser supports XML plus both text variants. Definitions come from Pleco's licensed PACE dictionary, so the export and its definitions never go in git (`data/private/` is ignored).
- **Supabase project** `primer` created in the only org the connector can see (Founders Advocate), us-east-1. Migrations applied; the advisor flagged SECURITY DEFINER functions callable by `anon` → revoked (migration `..._lock_definer_functions.sql`).
- **GitHub push refused**: the Claude GitHub App isn't installed on `Atonifex/language-learning-app`. Commits are local on `primer-v1` until Ivan installs it.
- Content subagents' final reports were lost in a container restart; their output validates (84 patterns, 8 packs, 3 complete stories of 15-16 chapters, 4 skeletons). Quality is checked by the M4 audits.
- Spec typo fixed: 愣公移山 → 愚公移山.

## 2026-12-07: M1-M5, M7 (parallel builders) and integration
- **Parallel builders with owned paths worked.** Five builders and two auditors ran at once with no merge conflicts, because each one owned disjoint folders and coded against contracts written in M0 (`lib/feedback/client.ts`, `lib/schemas/*`). Cross-module needs such as `createNotesFromItems` and `recordFeedback` were named in the briefs before either side existed.
- **Content audits found real errors.**
  - The language and culture audit found 53 issues, 11 of them severity 1: kinship terms (an uncle calling his sister's mother-in-law "妈"), the toast formula 您随意 used backwards three times, misused chengyu, a wrong document for Tibet travel, and number forms like 两个亿八千万.
  - The engagement audit found that pacing failed in 41 of 46 chapters: stretches over 90 s with nothing for Ivan to do. It added 76 short active beats and made earlier choices pay off later.
  - Lesson: generated content needs a separate reviewer. The writers' own validation passed all of it.
- **Triage estimator uses Jeffreys smoothing**, because with about 5 sampled words per level, Laplace smoothing caps a perfect 5/5 at 0.86, so no level could ever pass the 90% "known" bar.
- **Ivan's Pleco file:** 11,527 unique words. By HSK 3.0 level: L1 497, L2 747, L3 949, L4 973, L5 1,054, L6 1,119, L7-9 5,593, no level 595. 884 cards have history (2,596 reviews, 66% correct). It parses in about 0.5 s in the browser.
- **Sync coalescing:** a Pleco import writes about 23k lexicon ops for about 11k rows. The sync loop now collapses each read window to the last op per row before uploading.
- **Partner Mode security:** the "own profile" RLS policy let any user set `role = 'partner'` and `learner_id = <anyone>` on their own profile, then read that learner's attempts through `is_partner_of()`. A trigger now allows only the server to change those columns (migration `20261208000000_partner_storage.sql`, applied and tested locally first).
  - The remaining advisor warning, that `is_partner_of` is executable by `authenticated`, is accepted. RLS policies call it, so `authenticated` must keep execute rights, and it only reveals the caller's own role.
- **Tone grader** thresholds are tuned on synthetic audio only. Calibrate them on Ivan's real recordings in week 1, using the onboarding baseline.
- **Mock eval numbers are optimistic.** The feedback mock scores 100% precision and 89% recall, but the same agent wrote both the detectors and the fixtures. Only the live run counts.
- **News feeds:** in this sandbox, Node's fetch got 403 from DW, RFI, BBC and FT while curl got 200, probably the proxy. Recheck on Vercel.
- **Container quirk:** `NODE_ENV=production` also makes React load its production build in Vitest. `vitest.config.mts` now sets `env.NODE_ENV = "test"`.
- **`next dev` rewrites `tsconfig.json` and creates `AGENTS.md`.** Revert both before committing.
- **GitHub push** works since the Claude GitHub App was installed on the repo (2026-12-07).

## 2026-12-08: M6, onboarding, audits and hardening
- **The owner gate replaces "auth is optional" once deployed.** The first security audit proved that one anonymous POST to `/api/realtime/usage` could lock AI out for the day, and that `/api/realtime/session` was an open, unbounded proxy.
  - Now `proxy.ts` + `server/http/access.ts` reserve every paid route for `PRIMER_OWNER_EMAILS`. They stay open in `next dev` and in mock mode, and read-only content routes stay public.
  - Realtime: the server reserves the cost of a full 15-minute session when it mints the token. A signed, single-use ticket (unique `ai_calls.ref`) refunds the unused part, capped by the time since the mint.
  - Known residue: OpenAI sessions can run up to 60 min, while we enforce 15 min only in the browser. That's acceptable because only the owner can mint.
- **Path checks must not split and compare.** The first H3 fix compared path segments, but the storage client normalises `%2e%2e` and backslashes after our check. Both the code and the Postgres CHECK now require a strict shape (`<uuid>/partner/(notes/)?<id>.wav`). Lesson: validate the exact string that gets signed, not a parsed view of it.
- **Audit loop:** builders → independent security, UX and product audits → fix round → second security pass. Each audit found real problems the builders' own tests missed: a frozen Progress radar, fixed mistakes never moving to "fixed", a dark theme with 116 contrast failures, and the path-normalisation bypass. Every builder passed its own checks; only the outside reviews caught these.
- **Story eval at 90% (mock).** It first scored 80%: the mock writer always used `examples[0]`, which can be hard (稻城亚丁), and the matcher read `占…的百分之… / 比…增长了百分之…` as needing both frames. Now 100% first try, with an average known-word share of 92%. The validator thresholds are unchanged. The live run needs `ANTHROPIC_API_KEY`.
- **Feedback eval (mock):** precision 100%, recall 88.7%. Treat it as optimistic, because the same agent wrote the detectors and the fixtures.
- **Contextual pinyin.** Converting each segmented word to pinyin on its own turned a standalone 了 into "liǎo". ZhText now converts the whole sentence once and splits it per word.
- **The dark theme is hidden** until it has a real palette: it only recoloured the body, which left 116 AA failures.
- **Not done:** Partner Mode has no mock path or e2e test (it needs Supabase sign-in); the onboarding Narrator line on the very first day; a live run of any provider.
