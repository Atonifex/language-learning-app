# UX audit: Primer on a phone

Auditor role: UX Auditor. Scope: every main screen and key state of the production build, judged against BUILD_SPEC "Design principles" (feedback within 1 s for taps and 3 s for speech, engagement through story not guilt, respect the 15 minutes) and the CLAUDE.md UI rules (light theme, body ≥ 16 px, tap targets ≥ 44 px, WCAG AA, no grey text on colour, one-thumb reach, haptics on answers).

## Method

- **Build**: `PRIMER_FORCE_MOCKS=1 npx next start -p 3111` on the existing production build (rebuilt after the fixes).
- **Device**: Playwright Chromium, 412×915, deviceScaleFactor 1, mobile + touch, fake microphone, Galaxy/Chrome user agent. Overflow re-checked at 360 px wide.
- **States covered (92 measured states before, same scripts after)**: Today (fresh and seeded); Daily 15 mood check, warm-up, story step, Upgrade Report step, accent micro-drill, end screen; Cards hub (empty and seeded), review (card front, feedback banner and rating bar for 6 cards of mixed types), Rip Through, notes browser; Sort the Pile; Story library, chapter player (narration, dialogue, choice before and after, speak before and after feedback, challenge, mini-game answer and result, cliffhanger, chapter end with the Upgrade Report); Arcade and Tone Sniper, Menu Rush, Say It Like a Local; Accent home, drill list, a drill before and after a recorded take, Pitch Tuner, fast speech, intonation, family, shadowing; News list and reader; Talk; Progress; More; Settings; Life Hooks; Onboarding hub, Narrator (4 steps), Placement (intro and word grid); Partner and Login; offline page.
- **Contrast**: a script walks every visible text node, composites the element's colour (with inherited opacity) over the stacked ancestor backgrounds (colours parsed through a canvas, so `oklab`/`color-mix` values from Tailwind v4 resolve correctly), and computes the WCAG ratio against 4.5:1 (3:1 for ≥ 24 px or ≥ 18.66 px bold). The script was self-tested on known failing pairs (grey on blue 2.27, #999 on canvas 2.66). Text inside disabled controls is reported separately (WCAG exempts inactive controls, but some of it carries meaning).
- **Tap targets**: every visible `a`, `button`, input, select and ARIA control, counted when width or height < 44 px. Inline links inside a sentence are exempt (WCAG 2.5.8). The Chinese tap-to-define word buttons from `<ZhText>` are counted separately: they are inline text and get the inline exemption (see U-19).
- **Other checks**: font sizes below 16 px and below 14 px; horizontal overflow at 412 and 360 px; tab-key focus rings; `prefers-reduced-motion: reduce` (sampled animation opacity); the Dark theme option; API failure (all `/api/**` aborted with `page.route`) and browser offline; timing from tap to feedback.

## Flow judgement

- **Steps to start a session**: 2 taps (Today "Start today's 15" → a mood). The start button paints in about 0.4 s from IndexedDB, nothing on the network blocks it. Resume is one tap and names the next step. Good.
- **Next action clarity**: Today, the mood check, every Daily 15 step (Pause / Step x of n / Skip) and the story player always show one obvious primary button. Two exceptions, both fixed: the empty Cards hub led with a disabled "Practice ahead" while the real next step (starter deck) was a secondary button lower down, and the accent drill's Record button started below the fold.
- **Feedback with the why**: measured tap → verdict 40-90 ms on cards, 30-85 ms on story speak lines (mock judge), about 0.3 s for a recorded accent take. Every card answer, choice, speak line, game answer and drill take shows the right answer with audio and a one-line reason; speak lines add a recast and a second try. The one gap was on phones: after a card answer the verdict and its why landed under the sticky rating bar (fixed, U-03).
- **Mock mode**: reads honestly. A small MOCK pill in the top bar links to Settings, accent scores say "(mock)", and a mock Upgrade Report is labelled "offline check". Two oddities, content not UI: the end screen's "Your own sentence from today, upgraded" shows the mock's canned B2 sentence, which is not his; and the mock speak judge says a line "doesn't say what the prompt asked" while the mock Upgrade Report praises the same line.
- **Copy tone**: warm and concise throughout. No streak guilt: "Start a streak today", "2 streak freezes saved", "Today was reps", "The story carries on, and the misses are in your cards". A scan of all components for guilt phrasing found none. Error copy was the weak spot (raw "offline" on the story player, fixed).

## Issues

Severity: **1** blocks use or fails AA · **2** friction · **3** polish. All severity 1 and 2 issues are fixed.

| id | screen | sev | evidence | fix | status |
| --- | --- | --- | --- | --- | --- |
| U-01 | Settings → Theme: Dark (every screen) | 1 | Dark only changed `body` colours; components stay on light tokens and no `dark:` variants exist, so light text sat on white cards. 116 AA failures over 12 screens (story titles 1.1:1, section titles 1.84:1, links 2.4:1). | Removed the `.dark body` override and hid the Theme picker until a real dark palette exists (profile field kept). | fixed |
| U-02 | Cards review, Daily 15 warm-up: rating bar | 1 | Non-suggested rating buttons had `opacity-90`: "Good" and its interval on green tint measured 4.01:1. | Dropped the opacity; the suggested rating keeps its ring. | fixed |
| U-03 | Cards review, warm-up: after answering | 2 | On 412×915 the choice grid fills the screen; the verdict, answer audio and why started at y = 681 and the sticky rating bar covered them, so the natural next tap (rate) skipped the explanation. | Feedback block scrolls into view on every answer (`scroll-mt-20`, instant under reduced motion). | fixed |
| U-04 | Cards (ChoiceGrid), game kit, Directions Dash: answered options | 2 | Options not picked were dimmed with opacity (4.33:1 and 3.34:1 for sub-labels). They are disabled but carry the explanation (what the distractor means). | Plain `text-ink-soft` on paper, no opacity. | fixed |
| U-05 | Global: reduced motion | 2 | Reduced motion set `animation-duration: 1ms` but kept `infinite`, so skeleton pulses and the audio glow strobed (sampled opacity jumping 0.57 ↔ 1.0 every frame). | Also force `animation-iteration-count: 1` and `scroll-behavior: auto`. | fixed |
| U-06 | Today, offline or API down on a first run | 2 | Narrator line and story card skeletons pulsed forever (nothing cached, fetches failed). | Today tracks when its after-paint fetches settle; then the Narrator shows a short fallback line and the story slot becomes a door to the library. | fixed |
| U-07 | Story player, offline | 2 | A red raw error "offline" and a link, nothing else. | Plain-language message, "your place is saved", Try again button and library link. | fixed |
| U-08 | Accent drill, Daily 15 accent step | 2 | Record (the action every take needs) started at y = 953, below the fold and under the tab bar. | Record row is sticky above the tab bar (same pattern as the card rating bar). | fixed |
| U-09 | Cards → Browse | 2 | Long sentence notes (`shrink-0`) pushed the page to 482 px wide: horizontal scroll. | Chinese column truncates at 60 % width. | fixed |
| U-10 | Arcade | 2 | Skill and "n sets" chips wrapped mid-word and overflowed the card (page 415 px at 412, 389 px at 360). | Chips wrap as units (`flex-wrap`, `whitespace-nowrap`). | fixed |
| U-11 | Pitch Tuner at 360 px | 2 | Sentence input's intrinsic width pushed "Use" off screen (page 393 px). | `min-w-0` on the input. | fixed |
| U-12 | Progress: skills radar | 2 | Axis labels clipped at the SVG edge ("plexity 35", "cy 50", "Reading 5", "Speak"). | Side padding in the viewBox, labels 15 units. | fixed |
| U-13 | Top bar (every screen) | 2 | MOCK badge 60×26, language toggle 48×40 and 52×40. | MOCK pill wrapped in a 44 px link with a spoken label; toggle `min-h-11`. | fixed |
| U-14 | Cards hub, review, Rip Through, Browse | 2 | "Browse all" 69×20, "search and manage" 152×20, Done 41×44, Stop 36×44, Back 38×44. | 44 px minimums on each. | fixed |
| U-15 | Story lines, News reader, Tone Sniper, Menu Rush | 2 | "EN" toggle 19×44 on every dialogue line; key-word play buttons 40×44; "Hear it again" 43×44 and order 🔊 41×44 (`Button size="sm"`). | `min-w-11` on the EN toggle and word buttons, and on `Button size="sm"` (fixes every small icon button at once). | fixed |
| U-16 | Cards hub, empty deck | 2 | First visit shows a disabled blue "Practice ahead" and a disabled "Rip Through" as the top actions; the one useful action (starter deck) is a secondary button below. | Empty deck: one line of guidance and the starter deck as the primary button in the top card. | fixed |
| U-17 | Login (also reached from Partner Mode) | 2 | Dead end: no way back to the app, although the page says sign-in is optional. | "← Back to Primer without signing in" link. | fixed |
| U-18 | Disabled primary buttons (Send, Say it, Fire, Serve, Write my story, Make a rehearsal chapter) | 3 | White on 50 % accent: 2.52:1. WCAG-exempt (inactive), but the label tells him what to do next. | Consider a disabled style with dark text on `accent-tint`. | open |
| U-19 | `<ZhText>` tap-to-define words | 3 | 784 word buttons are 22-42 px wide and 28 px tall. Inline text, so WCAG-exempt, and padding them would break reading. | Keep; if mis-taps show up, grow the vertical hit area with a pseudo-element. | open |
| U-20 | Pinyin ruby (Always mode), bottom nav labels, MOCK pill, note-kind chips, CC-CEDICT credit, Progress chart labels | 3 | 12 px text (ruby `rt` is 0.6 em of 20 px); radar labels render about 12.5 px now that the viewBox is padded. Not body text, but pinyin is a reading aid. | Ruby at 0.65-0.7 em; nav labels 13 px; radar labels 17 units. | open |
| U-21 | News reader, story lines | 3 | Word buttons break CJK line rules: lines start with "，" or "。". | Attach trailing punctuation to the previous word segment in `ZhText`. | open |
| U-22 | Accent drill result | 3 | The Tip card repeats the first per-syllable note word for word. | Skip the tip when it equals the first issue. | open |
| U-23 | Rip Through | 3 | "Got it" works without flipping, so a self-rating can happen with no answer shown (by design for speed, but it is the one tap without feedback). | Flash the meaning for 600 ms after an unflipped "Got it". | open |
| U-24 | Notes browser | 3 | Raw enum labels ("fast_speech", "register"). | Map to the TYPE_LABEL wording. | open |
| U-25 | Cards hub and others | 3 | `<Link><Button/></Link>` nests a button inside a link (two focus stops, invalid HTML). | Style the link as a button. | open |
| U-26 | Sheets (define, chest, note) | 3 | No Escape key and focus is not moved into the sheet. Touch use is unaffected. | Focus the close button on open, close on Escape. | open |
| U-27 | Talk, Life Hooks | 3 | "Couldn't load companions." has no retry; Talk's back link says "Stories" although it is reached from Today and More. | Add Try again; back link to the previous screen. | open |
| U-28 | Story library | 3 | A second 中文/Español toggle duplicates the top bar's. | Drop one. | open |
| U-29 | Inputs | 3 | Placeholder text uses the browser default (about 3.5:1) and the Life Hooks example placeholder reads like filled-in text. | `placeholder:text-ink-soft`. | open |
| U-30 | Partner Mode | 3 | Not seen on this install: Supabase is configured, so /partner redirects to Login (U-17). The needs-cloud copy was read in code (`app/partner/page.tsx`): clear, with a Back to More button; the env-var line is developer copy on a user screen. | Move the env-var line behind a "For setup" disclosure. | open |

**Counts**: 30 issues: severity 1: 2 (2 fixed) · severity 2: 15 (15 fixed) · severity 3: 13 (open).

## Numbers, before → after

Same scripts, same 412×915 device, same 92 states (fresh browser profile per flow), run against the rebuilt production build.

| Measure | Before | After |
| --- | --- | --- |
| Text AA failures, light theme (unique element × route) | 4 | 0 |
| Informative text in disabled controls below AA | 15 | 0 (only inactive buttons remain, U-18: 7 labels) |
| AA failures with the Dark theme on (12 screens) | 116 | 0 (option hidden, `.dark` class is inert) |
| Tap targets < 44 px (excluding inline `<ZhText>` words) | 16 | 0 |
| Screens with horizontal overflow at 412 px | 2 (Arcade, Browse) | 0 |
| Screens with horizontal overflow at 360 px | 2 (Arcade, Tuner) | 0 |
| Reduced-motion skeleton opacity (12 samples) | 0.57-1.0, changing every frame | 1.0 steady |
| Card verdict + why visible right after the tap | no (y = 681, under the rating bar) | yes (scrolled to y = 85, rating bar below it) |
| Accent Record button top edge | y = 953 (below the fold) | y = 751 (sticky above the tab bar) |
| Tap → feedback, card / speak line / drill take | 40-90 ms / 30-85 ms / 0.3 s | unchanged |
| Today start button visible | 0.37 s | unchanged |

Focus: every tabbed control shows the 3 px accent ring (`:focus-visible` is unlayered, so it beats `outline-none` utilities). Safe area: the tab bar uses `pb-safe`; the main column's 112 px bottom padding and the toasts and sticky bars at 96 px clear it.

## Verdict per screen

- **Today**: fast, one obvious button, story pull and Narrator above the fold, no guilt. Offline first run now degrades to fallbacks instead of endless skeletons.
- **Daily 15**: two taps to start, Skip and Pause on every step, resume works. Mood check is genuinely one tap. End screen is concrete (what got better, a sentence for tonight, a tease); the mock sentence attribution is a content issue.
- **Cards hub**: clear when seeded; the empty state now leads with the starter deck.
- **Review / warm-up**: excellent feedback content; the verdict now scrolls into view and the rating bar passes AA.
- **Rip Through**: fast and clear; the unflipped "Got it" is the one feedback-free tap (U-23).
- **Sort the Pile**: one clear action, privacy line reassures.
- **Story library**: rich cards, readable; duplicate language toggle.
- **Chapter player**: the strongest screen. Every beat type has one next action; speak lines give chips, recast, why and a retry; chapter end has the Narrator, the Upgrade Report and the cliffhanger. EN toggles are now full-size targets; offline error is human.
- **Upgrade Report**: three priorities with said / native / B2 versions and audio; clear.
- **Arcade and games**: varied, fast feedback with the why; chips no longer overflow; dimmed options now readable.
- **Accent Lab, drill, tuner**: strong tuner feedback within 0.3 s; Record is now always in thumb reach; the tuner fits 360 px.
- **News list and reader**: good level split and key words; punctuation wrap is polish.
- **Progress**: honest, no guilt; radar labels now fully visible.
- **More, Settings**: clear. Dark theme hidden until it is designed.
- **Onboarding hub, Narrator, Placement**: warm, skippable, time-boxed, one next action per step.
- **Partner, Login**: Login is no longer a dead end; needs-cloud copy is fine apart from the developer line.

## Files changed

`app/globals.css`, `components/settings/settings-view.tsx`, `components/ui/primitives.tsx`, `components/cards/parts.tsx`, `components/cards/review-session.tsx`, `components/cards/note-browser.tsx`, `components/games/kit.tsx`, `components/games/directions-dash.tsx`, `components/games/arcade.tsx`, `components/today/today-screen.tsx`, `components/today/narrator-line.tsx`, `components/today/story-card.tsx`, `components/story/story-player.tsx`, `components/story/line.tsx`, `components/news/reader.tsx`, `components/accent/practice-panel.tsx`, `components/progress/charts.tsx`, `components/shell/app-shell.tsx`, `app/(app)/cards/page.tsx`, `app/(app)/cards/review/page.tsx`, `app/(app)/cards/rip/page.tsx`, `app/(app)/cards/browse/page.tsx`, `app/(app)/accent/tuner/page.tsx`, `app/login/page.tsx`. No server logic, schemas, tests or dependencies changed.
