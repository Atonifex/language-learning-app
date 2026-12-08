# Common rules for builder subagents

Several builders work in the same repo at the same time (`/home/user/language-learning-app`, branch `primer-v1`). To avoid clobbering each other:

1. **Only create or edit files inside the paths your brief says you own.** If you need a change elsewhere (a schema field, a shared component), don't make it: describe it in your final report and work around it locally.
2. **Do not run `npm install`/`npm uninstall`.** All dependencies are installed: next 16.5, react 19.3, zod 4, ts-fsrs 5.4.2 (old API: `createEmptyCard`, `fsrs`, `generatorParameters`, `Rating`, `State`), pinyin-pro, pitchy, dexie 4, fast-xml-parser 5, @tanstack/react-query 5, zustand 5, @anthropic-ai/sdk, @supabase/ssr, vitest 5, @testing-library/react, msw 3 (`http`/`HttpResponse` from `msw/http`?—check node_modules), @playwright/test 1.63, fake-indexeddb, clsx. If something is truly missing, say so in your report.
3. **Do not git commit.** The orchestrator commits.
4. Read `CLAUDE.md` (conventions), `docs/PLAN.md` (architecture), and the parts of `docs/BUILD_SPEC.md` your brief names. `docs/API_NOTES.md` has verified third-party API details.
5. Reuse the foundation instead of re-inventing it:
   - Schemas: `lib/schemas/*` (feedback, story, curriculum, srs, learner, session, news).
   - Local DB: `lib/local/db.ts` (`db()`, `localWrite()`, `kvGet/kvSet`, `newId()`), `lib/local/profile.ts` (`getProfile`, `getLearnerModel`, `personalize`, `knownWordSet`).
   - AI: `server/ai/text.ts` `generateJson({ task, schema, system, prompt, tier, mock })`. Always give a realistic, deterministic `mock`. No temperature parameter.
   - HTTP: `server/http/route.ts` `jsonRoute({ name, schema, perMinute }, handler)` for every POST route.
   - Speech: `server/speech/azure.ts`, client `lib/audio/speak.ts` (`speak`, `prefetchAudio`), `lib/audio/recorder.ts` (`startRecording` → samples + 16 kHz WAV), `lib/audio/pitch.ts`.
   - Feedback client contract: `lib/feedback/client.ts` (`judgeAnswer`, `getTurnFeedback`, `getUpgradeReport`, `scorePronunciation`).
   - Chinese: `lib/zh/text.ts` (`segment`, `toPinyin`, `syllables`, `surfaceTones`, `knownRatio`, `numberedToMarks`).
   - UI: `components/ui/primitives.tsx` (`Button`, `Card`, `Chip`, `ProgressBar`, `Sheet`, `SectionTitle`, `haptic`), `components/zh/zh-text.tsx` (`<ZhText>`), `lib/store/ui.ts` (`useUi().toast`, `useUi().reward`), `lib/client/api.ts`.
6. UI rules: light theme, ≥ 16 px body text, ≥ 44 px tap targets, AA contrast (dark text on `*-tint` backgrounds; never grey on colour), mobile-first at 412 px wide, one-thumb reach, haptics on answers. Every answer gets feedback with the *why*, never a bare score.
7. Quality gates before you finish: `npx tsc --noEmit` has no errors **in your files** (other builders may have transient errors; ignore theirs), `npx vitest run <your dirs>` passes, `npx eslint <your dirs>` has no errors. Write unit tests for your logic (`*.test.ts` next to the code).
8. Code comments: header comment on every module, inline comments explaining *why*. Ivan reads the code to learn.
9. Final report (under 40 lines): files created, what works end to end in mock mode, tests added and their status, anything you needed from outside your paths, known gaps.
