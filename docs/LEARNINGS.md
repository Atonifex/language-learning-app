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
