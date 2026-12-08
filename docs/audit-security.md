# Security and cost audit (round 1)

Auditor: Security and Cost Auditor (BUILD_SPEC subagent row 12). Branch `primer-v1`, 2026-12-07.
Scope: everything except the paths two builders are still writing (`app/(app)/page.tsx`, `app/(app)/session/**`, `components/today|session/**`, `lib/session/**`, `server/planner/**`, `app/api/planner/**`, `app/(app)/story/lifehook/**`, `app/onboarding/**` except sort, `components/onboarding/**` except sort-pile, `lib/placement/**`, `server/placement/**`, `app/api/placement/**`). Those need a second pass.

Method: I read every route under `app/api/**` (39 handlers), `server/**`, `proxy.ts`, `next.config.ts`, `app/sw.ts`, the three migrations and the client realtime code. I ran `npm run build` with canary values in every secret env var and grepped `.next/static` for them. I ran `npx next dev -p 3109` with fake provider keys and no Supabase secret, and proved findings with curl. I then stopped the server and restored `tsconfig.json`, `next-env.d.ts` and the generated `AGENTS.md`. No code was changed.

## Summary

| ID | Severity | Finding | Where |
|---|---|---|---|
| H1 | High | Anyone can mint OpenAI Realtime secrets. Spend is reported by the client, the client picks the premium model, and the `ek_` token lets the holder rewrite the instructions. Realtime spend is unbounded and the route is an open proxy. | `app/api/realtime/session/route.ts:27`, `server/realtime/openai.ts:27,54` |
| H2 | High | Anyone can exhaust the AI budget with one anonymous request to `/api/realtime/usage` ($9.60 recorded per call). Seven calls lock AI out for the month. Proven. | `app/api/realtime/usage/route.ts:10-16` |
| H3 | High | The service-role key signs storage paths that a user controls. Any signed-in user can read another user's private audio if they know the user id. | `app/api/partner/_lib/context.ts:42-46`, `supabase/migrations/20261207000000_init.sql:362-363` |
| M1 | Medium | The budget guard sums at most 1000 `ai_calls` rows (PostgREST max-rows), so normal use undercounts monthly spend. Spend writes are fire-and-forget, and the check fails open to a per-instance ledger. | `server/ai/budget.ts:44-51,79-83` |
| M2 | Medium | A partner cannot be revoked. Deleting the invite leaves her `role=partner`, and nothing in the app or API undoes it. | `app/api/partner/accept/route.ts:33`, migration `20261208000000` |
| L1 | Low | Open redirect after sign-in: `next=/\evil.example` passes the same-origin check. | `app/auth/confirm/route.ts:13` |
| L2 | Low | The body-size limit trusts `Content-Length`. A chunked body skips it (proven), and `/api/speech/assess` buffers the whole body before checking. | `server/http/route.ts:59-62`, `app/api/speech/assess/route.ts:19` |
| L3 | Low | The service worker caches authenticated `GET /api/*` responses for 24 h (invite tokens, signed URLs, learner id) and cross-origin GETs for 1 h. The caches survive sign-out. | `app/sw.ts:39` (Serwist `defaultCache`) |
| L4 | Low | No Content-Security-Policy and no `frame-ancestors` / `X-Frame-Options`. | `next.config.ts:17-27` |
| L5 | Low | The HMAC key for signed stories falls back to a public constant and reuses other secrets (`ANTHROPIC_API_KEY`, `SUPABASE_SECRET_KEY`, `CRON_SECRET`). | `server/story/sign.ts:17` |
| L6 | Low | A model missing from `PRICES` costs $0. Realtime text and transcription tokens are not priced. | `server/ai/pricing.ts:240-242` |
| L7 | Low | Anyone can read `/api/status`, which shows spend and recent AI routes. | `app/api/status/route.ts:12-21` |
| L8 | Low | Sign-up is open (`shouldCreateUser: true`, Google OAuth) in a single-learner app, which widens H3. | `app/login/page.tsx:25` |
| L9 | Low | Client free text reaches system prompts and realtime instructions. It is bounded and only affects the requester's own output. | `server/story/scene.ts:165`, `app/api/lifehook/route.ts:20` |

Counts: Critical 0, High 3, Medium 2, Low 9.

`npm audit --omit=dev`: 0 runtime issues. It still reports 1 critical (cross-spawn, Windows-only), 2 high (brace-expansion 1.1.12, flatted) and 1 moderate (@humanfs/node). All four come only through `eslint` / `@eslint/eslintrc`, which are dev dependencies. The flag `--omit=dev` is ignored because `.npmrc` sets `include=dev`. Running `npm audit fix` in the dev tree clears them.

---

## High

### H1. Realtime secrets are anonymous, unmetered and steerable (open proxy, unbounded spend)

**Code path.**
- `POST /api/realtime/session` (`app/api/realtime/session/route.ts:27-36`) has no auth. Any caller that names a valid scene, for example `{"scene":{"kind":"side_quest","id":"sq-sim-card"}}`, gets a live `ek_` secret. `premium: true` (line 24) is client-chosen and selects `gpt-realtime-2.1`.
- `mintRealtimeSecret` records the mint at `estCostUsd: 0` (`server/realtime/openai.ts:54`). Minutes are recorded only if the client later calls `/api/realtime/usage`.
- The 15-minute cap and the 90-second idle close exist only in the browser (`lib/realtime/webrtc.ts:101-102`). OpenAI's hard limit is 60 minutes per session (API_NOTES §1).
- The ephemeral key is not scoped to the instructions. Anyone holding it can send `session.update` or `role: "system"` items over the data channel, and Primer's own client does exactly that (`lib/realtime/webrtc.ts:81,124`). The comment "so the endpoint can't be used as an open proxy" (`server/realtime/openai.ts:4-5`) is therefore not true: the server builds the first instructions, but the token holder can replace them.

**Exploit.** A script loops `POST /api/realtime/session {scene:{kind:"side_quest",id:"sq-sim-card"},premium:true}`. That is 10 per minute per IP, and more from rotating IPs. Each secret opens a WebRTC call, sends `session.update` with its own instructions and stays connected for 60 minutes. The script never calls `/api/realtime/usage`, so the budget guard sees $0 and keeps minting. At the app's own price, each session costs about $9.60, billed to Primer's OpenAI key with no ceiling. The daily and monthly caps never trip.

**Minimal fix.**
1. Require the owner's session for `/api/realtime/session`, either a signed-in Supabase user on an allowlist such as `PRIMER_OWNER_EMAILS`, or a server-set owner cookie. Signed-out users keep the mock text scene.
2. Reserve the cost at mint time: `recordCall(... units: { minutes: maxSeconds/60 })` before returning the secret, then refund the difference at `/api/realtime/usage`. That makes the budget guard a hard ceiling.
3. Ignore `premium` unless the caller is the owner.
4. Medium term: switch to the unified `/v1/realtime/calls` flow (API_NOTES §1), so the server holds the call id and can hang up at the cap.

### H2. Anonymous budget exhaustion through `/api/realtime/usage` (proven)

**Code path.** `app/api/realtime/usage/route.ts:10-16` accepts `{seconds ≤ 3600, premium}` from any caller and records them as spend. It has no auth and no link to a real mint. All the other AI routes (`/api/feedback/*`, `/api/story/*`, `/api/notes/examples`, `/api/cards/leech`, `/api/news/discuss`, `/api/memory/extract`, `/api/lifehook`, `/api/tts`, `/api/speech/assess`) are also anonymous. Because the app is local-first, nothing gates them.

**Proof** (dev server with fake keys):
```
$ curl -X POST :3109/api/realtime/usage -d '{"seconds":3600,"premium":true}'
{"recorded":true,"estCostUsd":9.6}
$ curl :3109/api/status        → "spend":{"today":9.6,"month":9.6,"dailyCap":3,"monthlyCap":60}
$ curl -X POST :3109/api/notes/examples -d '{"words":[{"zh":"学习","en":"study"}]}'
{"error":"budget_exceeded","scope":"daily",...} [402]
$ curl -X POST :3109/api/realtime/session -d '{"scene":{"kind":"side_quest","id":"sq-sim-card"}}'
{"error":"budget_exceeded","scope":"daily",...} [402]
```
One request takes all AI away from Ivan for the day. Seven requests ($67) reach the monthly cap, so feedback, stories and voice stay off until the 1st. With a `SUPABASE_SECRET_KEY` the fake spend goes into `ai_calls` and reaches every instance. The client can also deflate spend: it can send a low `seconds`, send `premium:false` for a premium call, or never report at all.

**Minimal fix.** Have mint return a server-signed `usageTicket` holding `{mintId, premium, mintedAt}`. `/api/realtime/usage` should accept exactly one report per ticket, clamp `seconds` to `now − mintedAt` and the scene cap, and take `premium` from the ticket rather than the body. Put the same owner gate as H1 on this route and on the other paid routes when providers are live. Without the owner session, answer in mock mode.

### H3. Admin-signed URLs for user-controlled storage paths (cross-user audio read)

**Code path.** `signedAudioUrl(admin, path)` (`app/api/partner/_lib/context.ts:42-46`) uses the service-role client, so it bypasses storage RLS. It signs any path with no prefix check. The path comes from rows the caller can write directly through PostgREST with the publishable key from the client bundle:
- `partner_recordings` insert policy (`init.sql:362-363`): `recorded_by = auth.uid() AND (owner_id = auth.uid() OR is_partner_of(owner_id))`. Any signed-in user can insert a row they own themselves with `audio_url` set to anything. The `isPartnerAudioPath` check in `/api/partner/recordings` only covers the route, not direct inserts.
- `GET /api/partner/feedback` (`feedback/route.ts:23,29,35`) and `GET /api/partner/story-voices` (`story-voices/route.ts:28-33`) sign `audio_url` for every recording where `owner_id = caller`.
- `GET /api/partner/queue` (`queue/route.ts:23,28`) does the same for a partner's own rows, and `/api/partner/attempts:32` signs `attempts.audio_url`, which the owner writes.

**Exploit.**
1. Attacker signs up. Sign-up is open (L8).
2. Attacker POSTs to `https://<project>.supabase.co/rest/v1/partner_recordings` with their own JWT and the body `{"id":"x1234567","owner_id":"<attacker>","recorded_by":"<attacker>","sentence":"x","audio_url":"<victimUid>/accent-check/2026-12-07/p1.wav","notes":"line:a/b"}`. RLS allows the insert.
3. Attacker calls `GET /api/partner/feedback` and receives a one-hour service-role signed URL for the victim's recording.

The same route reads any object in the `audio` bucket. The only barrier is knowing the victim's UUID. Ivan's UUID is shown to his partner (`/api/partner/queue` returns `learnerId`, and accept returns it) and is part of every storage path. Through `/api/partner/queue`, a partner can read the learner's whole folder rather than only the `partner/` and `accent-check/` folders the storage policy allows. Today those two folders hold all of Ivan's audio, but `attempts.audio_url` is planned for every production.

I did not exercise this against the live Supabase project. The service-role key isn't configured locally, and the audit is read-only. The RLS policy, the routes and `createSignedUrl` all confirm the path in code.

**Minimal fix.** Pass the allowed prefixes into `signedAudioUrl` and refuse anything else:
- learner routes: `${userId}/partner/` and `${userId}/accent-check/`;
- partner routes: `${learnerId}/partner/` and `${learnerId}/accent-check/`.

Reject `..` as well. Defence in depth: add `check (audio_url is null or audio_url like owner_id::text || '/partner/%')` on `partner_recordings` and `partner_ratings`, and drop the `owner_id = auth.uid()` branch of the insert policy unless the learner really records into his own library.

---

## Medium

### M1. The budget guard undercounts and fails open

- `spendSince` (`server/ai/budget.ts:47`) runs `select est_cost_usd ... gte created_at` with no aggregate. Supabase's default PostgREST max-rows is 1000, so only 1000 rows come back, in no defined order. The judge route alone allows 90 calls a minute, and a month of normal use passes 1000 live calls. After that the monthly cap compares against part of the spend, and the daily cap does the same on a busy day. Each `assertBudget` also downloads up to 2000 rows.
- `recordCall` (lines 79-83) inserts fire-and-forget. On Vercel an unawaited promise after the response can be frozen or dropped, so spend is lost. Use `after()` or `await`.
- If the DB read errors, `spendSince` falls back to the per-instance in-memory ledger (line 50). That is nearly empty on a fresh lambda, so the check fails open.

**Fix.** Add a SQL function, executable by service_role only and with a fixed search_path: `select coalesce(sum(est_cost_usd),0) from ai_calls where created_at >= $1`. Call it with `.rpc()`. Await the insert inside `after()`. When providers are live and the DB read fails, throw `BudgetExceededError` (fail closed).

### M2. No way to revoke a partner

Accept sets the partner's `profiles.role='partner'` and `learner_id` with the admin client (`accept/route.ts:33`). The protect trigger (migration `20261208000000:55-77`) then stops anyone except the server from changing them. Nothing in the app, the API or the policies ever clears them. Deleting the invite row (the learner can, through RLS) leaves her access in place: she can still read his attempts (`is_partner_of`), his partner and accent-check audio, and through H3 any path. Each new invite can add another partner. **Fix:** add `DELETE /api/partner` for the learner. It should use the admin client to set the partner's `role='learner', learner_id=null` where `learner_id = caller`, and the Partner settings screen should show who has access.

---

## Low

- **L1. Open redirect** (`app/auth/confirm/route.ts:13`). `startsWith("/") && !startsWith("//")` accepts `/\evil.example` and `/%09/evil.example`. Next writes the string into `Location` unchanged (`next/dist/server/route-modules/app-route/module.js:255-261`), and browsers resolve it to `https://evil.example/` (checked with WHATWG `new URL`). The attack chain: the victim opens `/login?next=/%5Cevil.example`, enters their email, clicks the real magic link and lands on the attacker's page right after a trusted sign-in. Fix: `const u = new URL(nextParam, request.url); next = u.origin === new URL(request.url).origin ? u.pathname + u.search : "/"`. Also reject `\` and control characters.
- **L2. Size limit bypass** (`server/http/route.ts:59-62`). A 100 KB JSON body sent to `/api/feedback/judge` (limit 20 KB) returns 413 with `Content-Length`. Sent chunked, the same body reaches the handler: proven, the response was the handler's 402. Some schemas have unbounded strings (`JudgeRequest.accepted[]`, `targetPattern`), so the real cap is Vercel's 4.5 MB. `/api/speech/assess` calls `arrayBuffer()` before its size check. Fix: read the stream with a byte counter, for example `readCapped(req.body, max)`, as `server/news/ingest.ts` already does for feeds. Add `.max()` to every string.
- **L3. Service-worker caching of authenticated responses.** Serwist's `defaultCache` (spread into `app/sw.ts:39`) adds `NetworkFirst` caches for every same-origin `GET /api/*` ("apis", 24 h) and every cross-origin GET ("cross-origin", 1 h). Those caches pick up `/api/partner/invite` (live invite tokens), `/api/partner/queue` and `/api/partner/feedback` (learner id, signed URLs, ratings), and the Supabase `GET /auth/v1/user` response. Cache Storage keys by URL only and survives sign-out, so another account on the same browser gets these responses when offline. Fix: put a `NetworkOnly` rule for `/api/partner/`, `/api/status`, `/api/sync` and the Supabase origin before `...defaultCache`, and clear the `apis` cache on sign-out.
- **L4. No CSP or framing protection** (`next.config.ts:17-27`). I found no XSS sink: there is no `dangerouslySetInnerHTML`, React 19 blocks `javascript:` hrefs, and feed URLs only appear in `<a rel="noopener">`. But the Supabase session cookies can be read by JS by design, and IndexedDB holds the whole learner history, so a CSP is cheap insurance. Add `Content-Security-Policy` with at least `frame-ancestors 'none'; object-src 'none'; base-uri 'self'` and `connect-src 'self' https://*.supabase.co https://api.openai.com`.
- **L5. HMAC key fallback** (`server/story/sign.ts:17`). Without `PRIMER_CONTENT_SECRET`, `CRON_SECRET`, `SUPABASE_SECRET_KEY` and `ANTHROPIC_API_KEY`, the key is the public string `"primer-dev-content-secret"`. A deploy with only `OPENAI_API_KEY` set would then accept forged "signed" stories as realtime instructions. Today that is moot because of H1, but it would come back once H1 is fixed. Reusing provider keys as the HMAC key also means rotating any of them invalidates every stored remix and life hook. Fix: require `PRIMER_CONTENT_SECRET` whenever any provider is live, and refuse to sign otherwise. Add it to `.env.example`.
- **L6. Pricing gaps** (`server/ai/pricing.ts:240-242`). `estimateCost` returns 0 for any model not in `PRICES`, so setting `PRIMER_MODEL_STRONG` to an unlisted model turns the text budget off. Realtime text tokens and `gpt-4o-mini-transcribe` are not priced. Fix: when the model is unknown, fall back to the most expensive price and log once.
- **L7. `/api/status` is public.** It shows spend and caps, provider mode and the last 10 AI routes. This is minor, but the same owner gate as H1 and H2 applies.
- **L8. Open sign-up** (`app/login/page.tsx:25`, plus Google OAuth). Anyone can create an account in the project, which is the first step of H3. For a single learner plus a partner, switch off "Allow new users to sign up" in Supabase Auth and invite the partner from the dashboard, or use `shouldCreateUser: false` except on the invite flow.
- **L9. Client free text in prompts.** Realtime and scene-turn instructions include `memory.facts` (10 × 140 characters), `learner.weakPoints` and `structuresUsed` (`server/story/scene.ts:165-180`). They are wrapped as facts and not instructions. `/api/lifehook` accepts `partnerName` as `z.string().max(40)` rather than `SafeName`, and it reaches the story context and the signed chapter. Remix `premise` (400) and life hook `event` (300) are quoted as "story material only". `news/discuss` wraps the client-sent story in `<story>` tags. In every case the output goes back only to the requester: nothing is stored server-side or shown to another user, so there is no cross-user injection. Cost is bounded by `maxTokens` and the budget guard, apart from the realtime path in H1. Fix: use `SafeName` in `/api/lifehook`.

---

## Checked and fine

**Secrets and bundles**
- I built with canary values in `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `SUPABASE_SECRET_KEY`, `AZURE_SPEECH_KEY`, `CRON_SECRET`, `GEMINI_API_KEY` and `PRIMER_CONTENT_SECRET`. No canary appears in `.next/static` or in the service worker.
- `.next/static` contains no `ANTHROPIC`, `sk-ant`, `OPENAI_API_KEY`, `SUPABASE_SECRET`, `service_role` or `CRON_SECRET`. Its one `sb_secret` hit is supabase-js's key-prefix check. Its only key is the `sb_publishable_…` key.
- `NEXT_PUBLIC_*` is used only for the Supabase URL and the publishable key.
- No `"use client"` file and no `lib/` or `components/` file imports `@/server/*` or reads a server env var.
- Every `server/*` module that does I/O or reads env imports `server-only`. The nine that don't (`pricing`, `feedback/heuristics|mock|prompts`, `speech/tips`, `news/parse|text|samples|sources`, `db/mappers`) hold pure logic and no secrets.
- `.env.local` is git-ignored and untracked. It currently holds only the URL and the publishable key.
- The Azure key never leaves the server (`issueToken` exists but is unused), and only the `ek_` realtime secret reaches the phone.

**Routes** (all 39 read). Every POST goes through `jsonRoute`: rate limit, size check (see L2), JSON parse, then zod. Every GET calls `checkRate` and validates query and params with zod or a regex.

| Route | Auth | Notes |
|---|---|---|
| feedback/judge, turn, report, weekly; story/generate, judge-scene, scene-turn, narrator, remix; lifehook; memory/extract; news/discuss; notes/examples; cards/leech | none (H2) | zod and bounded. Static system prompts. Scene data rebuilt from the bible, a side quest or HMAC-verified content (`timingSafeEqual`). |
| realtime/session, realtime/usage | none (H1, H2) | |
| tts, accent/tts-ssml, story/accent-audio, speech/assess | none (H2) | SSML text escaped. Voice regex or allowlist. tts-ssml takes only allowlisted ids. accent-audio takes Han + ASCII pinyin only. Budget-guarded and recorded. |
| define, story/list, story/content/[slug], story/patterns, story/companions, accent/shadow-lines, news/today | none (fine, public content) | Slug regex plus directory allowlist, so no path traversal. news/today is idempotent per day with an in-flight lock. |
| status | none (L7) | |
| sync | Supabase session (RLS user client) | Table allowlist via zod enum on `SERVER_TABLE`. `user_id` and `profiles.id` forced from the session. The profile mapper never writes `role` or `learner_id`. Upserting another user's id fails RLS USING, so there is no cross-user write. |
| partner/* (9) | `requireUser`, `requireLearner` or `requirePartner` via `getClaims` | Path checks on accent-check, recordings and rate. Learner and partner ids are taken from the session, not the body. See H3 for signing. |
| cron/news | Bearer `CRON_SECRET` | Constant-time compare. A missing secret or header means 401. Excluded from the proxy matcher. `force-dynamic`. |
| auth/confirm | n/a | `verifyOtp` / `exchangeCodeForSession`. See L1. |

- **SSRF:** no route fetches a URL derived from user input. News feeds are a fixed list (`server/news/sources.ts`) with a timeout and a size cap. The Azure region and OpenAI URL come from env or constants.
- **Prompt injection through news:** feed text is sanitised, length-capped and wrapped in `<feed_item>`, with an explicit "untrusted data" rule (`server/news/grade.ts:32-62`). Output is zod-checked, and React blocks `javascript:` links. Only the cron job and the first `news/today` call of the day grade stories.
- **Error handling:** errors and logs carry only the error message. No `console.*` call in server code logs a prompt, transcript, audio, token or body. `errorResponse` returns a generic `server_error`. Realtime instructions are never returned or logged.
- **Cron:** checked as above.

**Partner invites:** 32 random bytes as base64url (256 bits). Strict regex before the DB lookup. Expires after 14 days. Single use, claimed with a conditional `update ... is accepted_by null`, so racing for one link is safe. Self-accept is refused. A partner of another learner is refused. The learner reads invites through RLS and only the admin client accepts them.

**Supabase**
- RLS is enabled on all 22 public tables.
- Owner tables use `using` and `with check` on `user_id = auth.uid()`.
- Reference tables are read-only for `authenticated`.
- `ai_calls` has no client insert, and users can read only their own rows.
- `profiles.role` and `learner_id` are locked by the `protect_profile_role` trigger. That closes the "declare yourself a partner" hole.
- `is_partner_of` and `handle_new_user` are SECURITY DEFINER with `set search_path = public`, and EXECUTE is revoked from `anon` and `public` (and from `authenticated` for the trigger function).
- Storage: the `audio` bucket is private. Owner policies are scoped by top-level folder, and partner policies by `role='partner' and learner_id = folder[1]`.
- One note I could not confirm: the `partner audio update` policy (`20261208000000:45-47`) does not pin `folder[1]`. If Storage's move API only checks UPDATE, a user could move their own object into another user's `<uid>/partner/` folder. I did not exercise this against Storage. Adding `and (storage.foldername(name))[1] in (select learner_id::text from profiles where id = auth.uid())` to `with check` closes it either way.

**Auth:** the proxy and routes use `getClaims()`, not `getSession()` (API_NOTES §6). `/partner/*` pages redirect to `/login`. `next` on the login redirect is built from the request path.

**Rate limiting:** there is a token bucket on every route, but it lives in each instance's memory (see the comment in `server/http/route.ts:8-10`) and is keyed on `x-forwarded-for`. Vercel overwrites that header, so it can't be spoofed there, but it can on a self-hosted deploy. It is fine as a safety net. The real control has to be the owner gate (H1, H2).

**Client storage:** IndexedDB (`lib/local/db.ts`) holds the learner's own data: notes, cards, attempts, feedback, memory, news, recordings and a sync queue. The KV keys are `accent.baseline`, `story:remixes`, `story:rewards` and `story:dial:*`. No tokens or keys are stored. `localStorage` and `sessionStorage` are unused. The `ek_` secret lives only in memory. The Supabase session sits in non-httpOnly cookies by @supabase/ssr design.

**Headers:** `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: microphone=(self), camera=(), geolocation=()` and `poweredByHeader: false`. The CSP is missing (L4).

**TTS responses:** `Cache-Control: public, immutable` is correct because the audio is content-addressed and not user-specific.

---

# Second pass (2026-12-07, after fix commit 53357df)

Method: I read the 53357df diff and every file it touched, plus the code added since (`3cfb988`, `8a581c7`, `63fc430`). I ran the existing `.next` build with `npx next start -p 3112`. The build predates `63fc430`, which changes only client code and a Narrator template. I used two modes. The first was production with fake keys (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY` and `AZURE_SPEECH_KEY` set to `fake`, and `PRIMER_OWNER_EMAILS=owner@example.com`). The second was `PRIMER_FORCE_MOCKS=1` with `ANTHROPIC_API_KEY=fake` as the signing root, which leaves the gate open so I could test tickets directly. I stopped the server afterwards. No code was changed.

## Status of first-pass findings

| ID | Status | Evidence |
|---|---|---|
| H1 | **Closed** (Low residue, R1) | Prod-with-keys: `POST /api/realtime/session` → 401 `sign_in` from the proxy, before the handler runs. Mint reserves $2.40 (premium) / $0.75 on the server. |
| H2 | **Closed** (Low residue, R1) | Anonymous `/api/realtime/usage` → 401. Gate open: no ticket, tampered MAC, or a ticket HMAC'd with the old public constant → `{"recorded":false}`. Same-instance replay → `recorded:false`. A 10-s-old ticket reporting 3600 s is billed 15 s. |
| H3 | **Open** (bypass, N1) | The new path check and CHECK constraints are defeated by encoded dot segments or backslashes. |
| M1 | **Partially closed** | `ai_spend_since` (service_role only, fixed search_path) fixes the 1000-row undercount. `recordCall` is still fire-and-forget (`server/ai/budget.ts:83`). A DB read error still falls back to the per-instance ledger, so the check fails open (`budget.ts:52-55`). |
| M2 | **Closed** | `/api/partner/revoke` resets role/learner_id only where `learner_id = caller` and deletes his invites. A partner gets 403 from `requireLearner`. Anonymous → 401. A chunked 300 KB body → 413. |
| L1 | **Partially closed** (bypass, N2) | `/\evil`, `//evil`, `/\t/evil` and `/\r\n/evil` → `/`. Dot segments still yield `//evil.example`. |
| L2 | **Closed** | 300 KB chunked (`Transfer-Encoding: chunked`) and plain bodies to a `jsonRoute` → 413 `too_large`. `/api/speech/assess` now streams through `readBodyLimited`. |
| L3 | **Partially closed** | Same-origin `/api/*` is now `NetworkOnly` (`app/sw.ts`). `...defaultCache` still caches every cross-origin GET for 1 h (`cross-origin`, NetworkFirst): Supabase `GET /auth/v1/user`, PostgREST reads and signed audio URLs. Caches are not cleared on sign-out. Fix: `NetworkOnly` for `url.origin === NEXT_PUBLIC_SUPABASE_URL`, and `caches.delete` on sign-out. |
| L4 | **Closed** | `X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'` are served (curl). `script-src` is deferred on purpose. |
| L5 | **Closed** | Purpose-derived HMAC keys, and a random per-process key when no secret is set. The old constant no longer verifies (proven above). Note: the variable was renamed from `PRIMER_CONTENT_SECRET` to `PRIMER_SIGNING_SECRET`. A deploy that set the old name now derives its key from another secret instead, so it silently changes key and invalidates stored remixes and life hooks. |
| L6 | **Closed** | An unknown model is priced at a pessimistic rate. Realtime transcription is still unpriced but falls inside the per-minute reservation. |
| L7 | **Closed** | Anonymous `/api/status` returns only `providers`. A spoofed `x-primer-owner: 1` (even sent twice) is stripped by the proxy: proven, no `spend` key. |
| L8 | Open (not in the fix scope) | `shouldCreateUser: true` (`app/login/page.tsx:25`). Still the first step of N1. |
| L9 | Unchanged (accepted) | Same pattern in the new placement route (see below). |

### Gate coverage (prod-with-keys, unauthenticated, GET and POST)

- **401 `sign_in` from the proxy:** accent/shadow-lines, accent/tts-ssml, cards/leech, feedback/{judge,report,turn,weekly}, lifehook, memory/extract, news/discuss, news/today, notes/examples, **placement/speaking**, realtime/{session,usage}, speech/assess, story/{accent-audio,companions,content/[slug],generate,judge-scene,list,narrator,patterns,remix,scene-turn}, tts.
- **Not gated (by design), and none spends money:** status (owner-only spend), define (lexicon), sync (RLS user client), partner/* (`requireUser`/`requireLearner`/`requirePartner`; I grepped them and none calls a provider), cron/news (Bearer → 401).
- **Matcher and normalisation tricks, all 401 or not routed:** `/api/%74ts`, `/api/./tts`, `/api/x/../tts`, `/api/cron/../tts`, `/api/cron/%2e%2e/tts`, `/api/partner/%2e%2e/tts`, `/_next/static/../../api/tts`, `/es/assets/../../api/tts`, `/api/realtime%2fusage`, `/api/tts?x=.png`.
  - Trailing and doubled slashes (`/api/tts/`, `//api/tts`, `/api//tts`) → 308 to the canonical path, which is then gated.
  - `/API/tts`, `/api/tts.mp3`, `/api/tts;.png` and `/api/realtime/usage.wav` → 404.
  - `x-middleware-subrequest` (`proxy:`×5, `middleware:`×5, `src/proxy:`×5) → still 401.
  - Forged `sb-<ref>-auth-token` cookies with `email: owner@example.com` (HS256, ES256 with an unknown kid, `alg:none`) → 401. `getClaims` verifies them via JWKS or `getUser`.
  - The only proxy-skipping API URL I found is `/api/story/content/<x>.(png|json…)`, which reaches the free content route. It is harmless: no cost, and that route doesn't read the owner header.
- Side effect, not a security issue: in production the free, cost-less content routes (story/list, content, patterns, companions, accent/shadow-lines) also return 401 to signed-out users. That contradicts "local-first, signed-out users keep the mock scene" in `proxy.ts`. If that is not intended, add them to `PUBLIC_API`.

## New findings

### N1. High. The H3 fix is bypassable: encoded dot segments and backslashes still sign another user's audio

**Where:** `app/api/partner/_lib/context.ts:46-50` (`audioPathAllowed`) and `supabase/migrations/20261208000100_security_fixes.sql:4-10` (the `like owner_id || '/partner/%'` CHECKs).

`audioPathAllowed` splits on `/` and rejects only literal `.` and `..` segments. The CHECK constraint is a prefix `LIKE`. storage-js builds `…/object/sign/audio/<path>` and the request goes out through WHATWG URL parsing. That parser treats `%2e%2e`, `.%2E` and `%2e.` as `..`, and `\` as `/` for https, and it collapses the dot segments before the request is sent.

**Proof:** I ran supabase-js 2.x `createSignedUrl` with a logging `fetch`, using the app's exact `audioPathAllowed` logic. Each of these paths is accepted by both the route check and the DB CHECK:
- `<A>/partner/%2e%2e/%2e%2e/<V>/accent-check/d/p1.wav`
- `<A>/partner/x\..\..\..\<V>\accent-check\d\p1.wav`
- `<A>/partner/.%2E/.%2e/<V>/accent-check/p1.wav`

All three produce the request `POST /storage/v1/object/sign/audio/<V>/accent-check/…` with the service-role key.

**Exploit:** same chain as H3.
1. The attacker signs up (L8).
2. With the publishable key, the attacker inserts a `partner_recordings` row with `owner_id = recorded_by = self` and `audio_url = "<self>/partner/%2e%2e/%2e%2e/<victim>/accent-check/<week>/<passageId>.wav"`. The insert policy still allows `owner_id = auth.uid()`. Week keys and passage ids follow a fixed scheme (`accent-check/route.ts:24`).
3. The attacker calls `GET /api/partner/feedback`, or `/api/partner/story-voices?story=x` with `notes = "line:x/1"`, and receives a one-hour signed URL for the victim's recording.

A partner gets the same effect through `attempts.audio_url` and `/api/partner/attempts`.

I did not run this against the live project, because no service key is configured and this audit is read-only. The client library behaviour is proven, and Storage signs whatever path it receives.

**Minimal fix:**
- In `audioPathAllowed`, allow only `^[0-9a-f-]{36}/(partner|accent-check)/[A-Za-z0-9_\-/]+\.wav$`, with no `%`, no `\` and no `.` other than the `.wav` extension. For learner/partner rows, reuse `isPartnerAudioPath` (`invites.ts:104`), which is already strict.
- Replace the CHECKs with `audio_url ~ ('^' || owner_id::text || '/partner/(notes/)?[A-Za-z0-9_-]{6,64}\.wav$')`.
- Drop the `owner_id = auth.uid()` branch of the `partner_recordings` insert policy.

### N2. Low. `safeNext` still allows a protocol-relative redirect through dot segments

**Where:** `server/http/redirect.ts:12`.

`new URL("/x/..//evil.example", base)` keeps the base origin and has the pathname `//evil.example`, so `safeNext` returns `//evil.example`. The same happens for `/.//evil.example`, `/%2e//evil.example`, `/x/../\evil.example` and `/x/%2e%2e//evil.example`. All were verified by running the real `safeNext`. A browser resolves `Location: //evil.example` to `https://evil.example/`. Next writes it unchanged (first pass, L1).

**Exploit:** the L1 chain. The victim opens `/login?next=/x/..//evil.example`, signs in through the real magic link, and lands on the attacker's page.

**Fix:** `return u.origin === base && !u.pathname.startsWith("//") ? … : "/"`, or collapse leading slashes to one.

### R1. Low. Realtime settlement can understate or go negative (owner-only)

**Where:** `app/api/realtime/usage/route.ts:21-32` and `server/realtime/openai.ts:65,79-81`.

The gate makes this owner-only, which is why it is Low.

1. The refund trusts a *lower* `seconds`. Reporting 0 refunds the whole reservation however long the call ran. Proven: a ticket 600 s old reporting 0 → `estCostUsd: 0`, refund −$2.40.
2. Single use is enforced per instance (`settled` Set). Replaying a ticket on N instances refunds N times.
3. If the fire-and-forget reservation insert is lost (M1), the refund lands alone.

Items 2 and 3 push net spend below zero. Proven on one instance with tickets that had no local reservation: `/api/status` showed `spend.today: -4.76`. Negative spend raises the effective cap.

The reservation also covers 15 minutes, while an `ek_` session can run 60 and accept `session.update` (client-side cap only).

**Fix:**
- Record settlement in the DB with a unique ticket id, for example `ai_calls.ticket_id unique`, or insert into a `realtime_tickets` table with `on conflict do nothing`.
- Refund only if that insert wins.
- Clamp the sum to ≥ 0 in `ai_spend_since`.
- Reserve the provider's 60-minute maximum, or move to `/v1/realtime/calls` so the server can hang up.

## New code since the first pass (reviewed)

- **`app/api/placement/speaking` + `server/placement/speaking.ts`:** owner-gated (proven 401). zod-bounded: `prompt` ≤ 300, `transcript` ≤ 2000, `durationSec` ≤ 180, `maxBytes` 20 KB, 6 requests a minute. Budget-guarded through `generateJson`, with `maxTokens: 1500`. The output is schema-checked and passed through `postProcess`. `prompt` and `transcript` reach the user message unwrapped. That is the same class as L9: it steers only the requester's own rating, nothing is stored server-side, and nothing is shown to another user. Optional hardening: wrap both in `<sample>` tags with a "data, not instructions" line. `partnerName` is accepted but unused.
- **`app/api/partner/story-voices`:** learner-only (signed-out or a partner → `{voices:[]}`). The slug regex keeps LIKE wildcards out. The owner check on signed paths is subject to N1.
- **`app/api/partner/revoke`:** see M2 above. A JSON POST with SameSite=Lax Supabase cookies is not cross-site forgeable.
- **`app/(app)/session/**`, `components/session/**`, `components/today/**`, `lib/session/**`, `app/(app)/story/lifehook/**`, `app/onboarding/**`, `components/onboarding/**`, `lib/placement/**`:**
  - All client-side and IndexedDB-only. There is no `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `window.open`, and no `localStorage`.
  - `?done=` is only used as an IndexedDB key. Every `router.push` target and `href` is a constant or a slug from local content.
  - Network calls go only to `/api/story/narrator` (every field bounded by `NarratorInput`) and `/api/placement/speaking`.
  - The Life Hook player only shape-checks the stored chapter. The server re-verifies the HMAC whenever the chapter is sent back.
  - Onboarding `partnerName` is capped at 16 characters client-side and rendered as React text.
- **`server/story/narrator.ts` change:** a template tweak only.

Counts for this pass: High 1 (N1, a regression of H3), Low 2 new (N2, R1). Still partially open: M1 and L3. Still open: L8.
