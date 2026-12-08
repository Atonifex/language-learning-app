# Primer: project conventions

Primer is a Mandarin-first (Spanish behind a toggle) tutor PWA for one learner, Ivan. Read `docs/BUILD_SPEC.md` for the product spec, `docs/PLAN.md` for the architecture and milestones, `docs/API_NOTES.md` for verified third-party API shapes, and `docs/LEARNINGS.md` for decisions already made.

## Priorities
Feedback and engagement outrank everything else. Every learner output gets feedback that says what was right, what to change and how a native would say it.

## Code standards
- TypeScript strict (`noUncheckedIndexedAccess` on). No `any` without an eslint-disable comment explaining why.
- Every module starts with a short header comment on its purpose. Comment the non-obvious decisions inline (why, not what). Ivan reads the code to learn, so never delete explanatory comments.
- Small files, clear names. Server-only code lives in `server/` (imports `"server-only"`) or route handlers. Client-safe logic lives in `lib/`.
- Every AI response and API body goes through a zod schema from `lib/schemas`.
- AI calls go through `server/ai/text.ts` `generateJson({ task, schema, system, prompt, mock })`. Always provide a realistic `mock`, so features work with no keys. Never send `temperature` or assistant prefill (Claude 5.5 models reject them).
- Learner data is local-first: read and write IndexedDB via `lib/local/db.ts`; use `localWrite()` for synced tables so the change is queued for Supabase.
- Content (stories, curriculum) is JSON under `content/<lang>/` validated by `npm run content:validate`.

## UI rules
Light theme by default, body text ≥ 16 px, tap targets ≥ 44 px, WCAG AA contrast (never grey text on a coloured background; use the `*-tint` backgrounds with their dark text colour), one-thumb reach, haptics on answer feedback (`haptic()` in components/ui/primitives). Chinese text renders through `<ZhText>` (tap-to-define + pinyin modes).

## Commands
`npm run dev` · `npm run lint` · `npm run typecheck` · `npm test` · `npm run build` · `npm run e2e` · `npm run content:validate`

## Environment notes
- The container sets `NODE_ENV=production`; `.npmrc` has `include=dev` so dev dependencies still install.
- Next 16: `proxy.ts` replaces middleware, `next lint` is gone (we call `eslint .`), request APIs are async.
- Next's version-matched docs are in `node_modules/next/dist/docs/`.
