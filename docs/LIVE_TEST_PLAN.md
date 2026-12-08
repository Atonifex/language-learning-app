# Live test plan (once the API keys exist)

Everything already runs against mocks. This plan turns on one provider at a time, so when something breaks we know which key caused it. Budget for the whole plan: about **$3–5** in API spend and **~2 hours** of Ivan's time, mostly on the phone.

## 0. Keys to add to `.env.local` (and to Vercel later)

| Key | Where to get it | Unlocks |
|---|---|---|
| `ANTHROPIC_API_KEY` | console.anthropic.com → API keys | Feedback Engine, stories, Upgrade Reports, news grading |
| `OPENAI_API_KEY` | platform.openai.com → API keys (needs Realtime access) | Live voice scenes, Free Talk by voice |
| `AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION` | Azure portal → create a **Speech** resource (F0 free tier is fine to start; `eastus`) | Male neural voices, pronunciation scores, family-accent audio |
| `SUPABASE_SECRET_KEY` | Supabase → project `primer` → Settings → API keys → secret key | Server sync, TTS audio cache, cron writes, Partner Mode |
| `CRON_SECRET` | Any long random string (`openssl rand -hex 32`) | Protects `/api/cron/news` |
| `PRIMER_OWNER_EMAILS` | Your sign-in email (comma-separate to add more) | **Required once deployed with keys.** Only these accounts can use the paid AI routes. Ignored in `npm run dev` |
| `PRIMER_SIGNING_SECRET` | Another `openssl rand -hex 32` | Signs Story Remix / Life Hook chapters and voice-session tickets. Set it once and never rotate it casually: rotating invalidates saved remixes |
| `GEMINI_API_KEY` (optional) | aistudio.google.com | Scene images, only if `PRIMER_ENABLE_IMAGES=true` |

Leave `DAILY_AI_BUDGET_USD=3` and `MONTHLY_AI_BUDGET_USD=60` as they are for testing. The guard returns HTTP 402 and the app shows "daily budget reached" instead of spending more.

## 1. Smoke check (5 min, laptop)
1. `npm run dev`, open `http://localhost:3000/api/status`. Every provider you added should say `live`, the rest `mock`.
2. The MOCK badge in the top bar disappears once Anthropic is live.
3. `npm test` still passes (tests force mocks, so keys never change test results).

## 2. Anthropic, one feature at a time (20 min, ~$0.50)
| Test | How | Pass if |
|---|---|---|
| Judge | Cards → review → a `say_it` card, type a slightly wrong answer | Feedback in < 2 s, ≤ 3 items, a natural version, the right verdict colour |
| Turn chips | Story → meet-the-family ch. 1 → a speak beat | Chips appear under your line without blocking the scene |
| Upgrade Report | Finish chapter 1 | 3 priorities with said → corrected → native → B2 version, one specific "did well" |
| Feedback evals | `npm run eval:feedback` | Precision ≥ 0.9 on correct sentences, recall ≥ 0.8 on seeded errors. Read `evals/feedback/report.md` for misses |
| Story evals | `npm run eval:story` | ≥ 90% of generated scenes pass the validator first try, known-word share 85–95% |
| Spend log | `/more/settings` → AI spend | Every call above is listed with a cost estimate |

If evals miss targets, the fix is in the prompts (`server/feedback/engine.ts`, `server/story/generate.ts`), not the app. Log what changed in `LEARNINGS.md`.

## 3. Azure Speech (20 min, phone recommended)
1. **Voice check**: tap any Chinese word → play. It should be a male neural voice (Yunxi by default), not the robotic browser voice. Change it in Settings and confirm it switches.
2. **Pronunciation**: Accent Lab → Drills → "Half third tone". Record 你好 / 我想. Expect per-character colours, Azure accuracy numbers, and our own tone verdicts in the pitch tuner.
3. **Sanity check the tone grader against Azure**: deliberately say 买 (mǎi) as 卖 (mài). Azure accuracy may stay high (it has no tone score for Chinese); **our** tone verdict should flag it. If it doesn't, collect the recording (Settings → export) and we tune `lib/accent/tones.ts` thresholds.
4. **Family accent**: Accent Lab → Family accent. 牛奶 should sound like "liú lǎi". That confirms SSML phoneme tags work on your region.
5. **TTS cache**: play the same sentence twice; the second time comes from IndexedDB with no network call (DevTools → Network).

## 4. OpenAI Realtime (20 min, phone + headphones, ~$1)
1. Story → a `live_scene` beat. The scene should connect in < 3 s and the character speaks first.
2. Talk normally for 2 minutes. Check: your transcript appears line by line, chips arrive a few seconds later, the conversation never waits for them.
3. Tap **Hint**: you get a simpler Chinese whisper, then English.
4. Stay silent for 90 s: the scene should close itself (idle cap). Start another and let it run to the 4-minute wrap-up.
5. Afterwards check Settings → spend shows realtime minutes. The default model is `gpt-realtime-2.1-mini`; try one scene on premium (`gpt-realtime-2.1`) to compare the voice quality vs cost.
6. On a bad connection (turn Wi-Fi off mid-scene) the app should offer to reconnect or fall back to text mode, never hang.

## 5. Supabase (20 min)
1. `/login` → magic link to your email → you land back signed in.
2. Do 10 card reviews offline (airplane mode), then reconnect. Settings shows "synced", and the Supabase table editor shows rows in `reviews` and `cards` under your user id.
3. Sign in on a second device (laptop) and confirm your cards and story progress appear.
4. RLS check: in the Supabase SQL editor run `select count(*) from cards;` as the `anon` role. It must return 0.
5. Run the Supabase security advisor again after any new migration.

## 6. Partner Mode (15 min, needs your partner's phone)
1. Settings → Partner Mode → create invite link → send it to her.
2. She signs in, lands on the partner pages, records 3 of your most-used sentences.
3. You see her recordings in your cards; she can rate one of your attempts and it shows up in your error log as "partner".
4. Confirm she **can't** see anything else (cards list, spend, settings).

## 7. News Desk cron (10 min)
1. `curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/news` → 3 graded stories.
2. Without the header → 401.
3. Open News Desk: B1/B2 toggle, comprehension questions with explanations, "Read the original" link works. No full article text anywhere.
4. After deploy, Vercel → Cron Jobs shows the daily run.

## 8. Deploy to Vercel (20 min)
1. Import the repo, framework Next.js, Node 22.
2. Add every key from section 0 in Project → Environment Variables (Production + Preview), including `PRIMER_OWNER_EMAILS` and `PRIMER_SIGNING_SECRET`.
3. Check the owner gate: signed out, `curl -X POST https://<domain>/api/feedback/turn` must return **401**. Signed in as you, the app works normally.
4. In Supabase → Auth → URL configuration, add the Vercel URL and `https://<domain>/auth/confirm` to redirect URLs.
5. On the Galaxy: open the site in Chrome → "Add to home screen". It should launch full-screen, open in < 2 s, and the Cards hub should work in airplane mode.

## 9. One real week (the test that matters)
Do the Daily 15 for 7 days. At the end, check:
- Did the Weekly Report name a mistake that actually stopped recurring (error log → "improving" or "fixed")?
- Did you want to open the next chapter? Which cliffhanger worked best?
- Daily AI spend stayed under $3 (Settings → spend).
- Anything that felt slow (> 3 s) or nagging goes into `LEARNINGS.md` as the next round of fixes.

## If something fails
1. `/api/status` → is the provider live?
2. Server logs (terminal or Vercel → Logs). Prompts and audio are never logged, only task name, model, tokens, cost and errors.
3. Set `PRIMER_FORCE_MOCKS=1` to confirm the rest of the app still works, then turn providers back on one by one.
