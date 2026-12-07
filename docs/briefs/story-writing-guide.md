# Story Writing Guide (for story subagents)

You are writing a story for **Primer**, a Mandarin tutor PWA for one adult learner, Ivan (about B1 / real HSK 4; strong listening, weak at producing longer, more complex sentences; wants a natural **male** register; musician; builder; visiting his partner's family in eastern Anhui in mid-2027). Stories are the main engagement engine: people come back for characters they care about, open questions, stakes and surprise.

## Read first
1. `docs/BUILD_SPEC.md`: sections "Mission and the learner", "Design principles", "6.4 Story Engine v2", "6.5 Mini-game catalog", "6.8 Register and male speech", "Story library" (your story's section), "Subagent plan" → "Engagement rubric".
2. `lib/schemas/story.ts` and `lib/schemas/common.ts`: the exact JSON shape. Your output must validate.
3. `content/zh/curriculum/pattern-ids.seed.tsv`: canonical pattern ids (`id<TAB>pattern`). Use these ids in `curriculum.patterns` and `chapter.targets.patterns`. If you need a structure that isn't listed, use an ascii pinyin slug like the others and list it in your final report.

## How to author (file layout)
Author in parts, then assemble:
- `content/zh/stories/<slug>/src/meta.json`: every top-level field EXCEPT `acts` (meta, setting, cast, curriculum, branchPoints, primerTales, rewards).
- `content/zh/stories/<slug>/src/act-1.json` … `act-5.json`: one `Act` object each (`{ number, name, title, chapters: [...] }`).
- Build: `npx tsx scripts/build-bible.ts <slug>` → writes `bible.json`.
- Validate: `npx tsx scripts/validate-content.ts --only stories --slug <slug>`. Fix every ERROR; fix warnings where reasonable.
Write one act per Write call (or smaller) to keep each output a manageable size.

## Content rules
- **Characters**: ids are lowercase ascii (`mom`, `dad`, `lin_xia`). State real ages; romance characters are adults (25+). `voice.azureVoice` from: male `zh-CN-YunxiNeural` (young, bright), `zh-CN-YunjianNeural` (deep, sporty), `zh-CN-YunyangNeural` (newsreader, mature), `zh-CN-YunyeNeural` (older storyteller), `zh-CN-YunzeNeural` (older man); female `zh-CN-XiaoxiaoNeural` (warm, young), `zh-CN-XiaoyiNeural` (lively), `zh-CN-XiaochenNeural` (casual), `zh-CN-XiaohanNeural` (gentle, mature), `zh-CN-XiaoruiNeural` (older woman). Give each character a distinct `speechStyle` (pace, fillers, catchphrases) so you could tell who's speaking without names. Add `portraitPrompt` (a fixed visual description for consistent illustrations).
- The learner is speaker `"you"`. The narrator is speaker `"narrator"`. Use `{partnerName}` as a placeholder anywhere the partner's name appears (never a real name).
- **Level**: B1 to B1+ (Story 3 reaches B2). Target 85-95% known words for an HSK-4 reader: mostly HSK 1-5 vocabulary, with a few new words per chapter that the chapter teaches. Short sentences in narration; dialogue is natural spoken Mandarin (contractions, fillers like 那个, 就是说, 哎呀, 行吧), never textbook-stiff.
- **"you" lines and modelAnswers are in a natural male register**: 行, 没问题, 搞定, 靠谱, 其实吧, 我跟你说. Never 人家, dragged 啦~, 哒, doubled words (吃饭饭).
- **Romance**: flirting, attraction, tension and kissing are fine; intimacy is implied and fades to black. No explicit sexual content.
- **Culture**: accurate, respectful, specific (gift taboos like 送钟, 夹菜, seating order, 敬酒, 红包). No stereotypes; minority cultures and Tibet are human-scale and respectful; no politics.
- **Every line** has `zh` and `en`; add `pinyin` only for ambiguous readings (多音字) or names.

## Chapter shape (complete stories)
Each chapter: 5-8 minutes, **6-10 beats**, and:
- Opens with a hook in the first 60 seconds (`hook` field plus the first beat delivers it).
- At least **one speaking turn** (`speak` beat with 2-3 `modelAnswers`, or a `live_scene` with goal, successCriteria, openingLine, hints, targetPatterns).
- At least one **challenge** (a mini-game from the GameId enum, framed inside the fiction via `framing`) or **choice** (options written in Chinese; meaningful `effects` on meters/flags; `response` lines showing the reaction).
- Key target structures land in emotionally memorable lines (`keyLine: true`).
- **No stretch longer than ~90 seconds without Ivan acting.** Alternate reading and doing.
- Ends with a `cliffhanger` beat (and the `cliffhanger` field says why he'll come back).
- Use `generated` beats only for connective prose (brief + characters + targetPatterns); the key moments must be scripted.
- Use `requires` conditions for branch-dependent beats (for example, Dad only warms up when meterMin.dad ≥ 60). Branches converge so authoring stays manageable.
- Challenge `config` examples: tone_sniper `{ "words": ["奶奶","舅舅"] }`; haggle `{ "item": "西瓜", "startPrice": 30, "targetPrice": 20 }`; menu_rush `{ "dishes": [...], "order": [...] }`; family_tree `{ "relations": [{"term":"舅舅","en":"mother's brother"}] }`; say_it_like_a_local `{ "prompt": "...", "options": [{"zh":"...","kind":"textbook|natural|too_slangy","why":"..."}] }`; toast_master `{ "occasion": "...", "mustInclude": ["福如东海","寿比南山"] }`; sentence_forge `{ "chunks": [...], "answer": "..." }`; upgrade_it `{ "plain": "...", "pattern": "<pattern id>", "model": "..." }`; retell/debate `{ "prompt": "...", "seconds": 45 }`; speed_decoder `{ "careful": "...", "natural": "..." }`; accent_listening `{ "lines": [{ "heard": "liu lai", "meant": "牛奶" }] }`.

## Primer Tales
At least one per story, `lines` holding a 2-4 minute retelling (15-30 BilingualLines) in simple, vivid Chinese, with `parallel` explaining how it mirrors the story moment, and `chengyu` listing the idioms it teaches. Place it with a `primer_tale` beat.

## Quality bar (you'll be audited)
A Language and Culture Auditor (native-speaker lens) and an Engagement Auditor will score your story against the rubric in the spec (every category ≥ 3, average ≥ 4). Write for that: distinct voices, humour and warmth, visible consequences of choices, believable romance tension, challenges that feel like part of the fiction.
