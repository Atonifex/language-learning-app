# Engagement audit: story library

Auditor role 7 (Engagement Auditor), spec "Subagent plan" → "Engagement rubric". Scope: the three complete stories (`meet-the-family`, `chengdu-after-dark`, `shanghai-deal`) scored per chapter and overall; the four skeletons scored at premise level. One fix round was needed; the re-score passes.

## Method

- **Rubric**: the 10 categories in the spec, 1-5 each. Agency (spec principle 5, "the agency fix") is reported as an extra line and is not part of the average.
- **Pacing estimate**: about 15 s per narration or dialogue line read with audio. A "passive stretch" is the run of lines between two Ivan actions (choice, speak, live scene, challenge). Choice response lines count toward the next stretch. `requires`-gated alternatives (for example `clock: hidden` vs `clock: given`) count once, as the longer one. Primer Tales are 2-4 minute interludes by design, so they are exempt; each one sits next to an active beat (a chengyu duel, a speak or a choice).
- **Scoring bands for pacing**: 5 = no stretch over 90 s; 4 = at most 2 stretches of 105 s; 3 = several of 105-135 s; 2 = many over 135 s.
- **Choices**: every flag that a choice sets was traced to see whether any later beat reads it (`requires.flags`) or whether the response shows the effect on screen.
- Scripts used (scratch, not committed): a beat-run analyser and a targeted beat inserter. The inserter re-reads each act file right before writing it, so the Language & Culture auditor's parallel edits are kept.

## Overall scores (before → after)

| Category | Meet the Family | Chengdu After Dark | Shanghai Deal |
| --- | --- | --- | --- |
| 1 Hook in first 60 s | 4 → 4 | 5 → 5 | 4 → 4 |
| 2 Clear stakes | 5 → 5 | 4 → 4 | 4 → 4 |
| 3 Distinct characters | 4 → 4 | 5 → 5 | 4 → 4 |
| 4 Choices change something visible | 4 → 5 | **3** → 4 | **3** → 4 |
| 5 Chapter ends on a reason to come back | 5 → 5 | 5 → 5 | 4 → 4 |
| 6 Pacing (no stretch > 90 s) | **2** → 4 | **2** → 4 | **2** → 4 |
| 7 Humour and warmth | 5 → 5 | 4 → 5 | 4 → 5 |
| 8 Romance tension builds believably | 4 → 4 | 4 → 5 | **3** → 4 |
| 9 Challenges feel part of the fiction | 5 → 5 | 5 → 5 | 4 → 4 |
| 10 Variety of activity types | 4 → 5 | 4 → 4 | 4 → 4 |
| **Average** | **4.2 → 4.6** | **4.1 → 4.6** | **3.6 → 4.1** |
| Agency (extra) | 3 → 4 | 3 → 4 | 4 → 4 |
| Min category | 2 → 4 | 2 → 4 | 2 → 4 |

**Pass criterion** (every category ≥ 3 and average ≥ 4 for each complete story): failed before (pacing was 2 in all three; Shanghai Deal averaged 3.6), **passes after**.

Measured pacing, all chapters:

| | Chapters with a stretch > 90 s | Worst stretch | Active beats (all chapters) |
| --- | --- | --- | --- |
| Meet the Family | 12/15 → 2/15 | 195 s → 105 s | 50 → 73 |
| Chengdu After Dark | 15/15 → 2/15 | 240 s → 105 s | 42 → 72 |
| Shanghai Deal | 14/16 → 1/16 | 180 s → 105 s | 51 → 74 |

The three remaining 105 s stretches are deliberate: the opening reveal in MTF ch-1-1 (the "thirty relatives" punchline needs its build-up), 舅舅's machine-gun pitch in MTF ch-2-5 (Ivan *must* mishear it), and 陈阿婆 singing the lost verse in CAD ch13. The other 105 s stretch (SD ch12) only appears in the analyser because its two board-meeting branches are mutually exclusive; in play it is 90 s.

## Weakest chapters (before)

| Story | Chapter | Why |
| --- | --- | --- |
| MTF | ch-5-2 The Platform | 195 s run at the end (舅舅 + recap + envelope), and only 2 activity types |
| MTF | ch-2-5 Enter the Uncle | 180 s from the deal choice to the cliffhanger |
| MTF | ch-4-2 Old Drunkard's Pavilion | 165 s; Ivan's answer to "do you like my family?" was scripted, not his |
| CAD | ch10 The Seventh Face | 240 s: face-changing, the bandage, the roof and Lin Xia's backstory with no input from Ivan |
| CAD | ch09 Sleeping on Brushwood | 165 s opening (fake tape, bad news, apology) before Ivan acts |
| CAD | ch12 Unmasked | 165 s; the recording is played at the climax without Ivan triggering it |
| SD | ch14 Garden Bridge | 180 s from the near-kiss to the cliffhanger |
| SD | ch04 / ch06 | 150 s openings; the "take Xiao Liu's raw data" choice was never referred to again |

## Per-chapter scores

H = hook, C = cliffhanger (1-5, unchanged by the fixes unless noted). Pace = longest passive stretch, before → after. Act = active beats, before → after.

### Meet the Family

| Chapter | H | C | Pace | Act | What was added |
| --- | --- | --- | --- | --- | --- |
| 1-1 Hongqiao | 4 | 5 | 150 → 105 s | 3 → 5 | Choice: first reaction to "thirty relatives" (flag `first_reaction`, pays off in 3-2); speak: Ivan sets his "never just say 好" rule (不管…都…) |
| 1-2 Doorway | 5 | 5 | 135 → 75 s | 3 → 5 | Slippers choice (Mom reacts); Auntie Liu photo choice (comedy) |
| 1-3 First Dinner | 5 | 5 | 120 → 75 s | 3 → 5 | Stinky-mandarin-fish dare (flag `ate_stinky_fish`, pays off at the station in 5-2); speak: accept Dad's 6 a.m. invitation |
| 2-1 Fishing | 5 | 5 | 105 → 90 s | 4 → 6 | Bucket choice (Dad: "Mm." "That is the entire conversation"); first-fish choice: release or photo |
| 2-2 Market | 5 | 5 | 120 → 75 s | 5 → 6 | Speak: modest, funny comeback to "not a son-in-law yet" |
| 2-3 Skewers | 5 | 5 | 90 → 90 s | 4 → 5 | **Debate Corner**: should Ajie stream full time? (agency) |
| 2-4 Grandma | 5 | 5 | 105 → 90 s | 3 → 4 | Speak: Ivan opens the conversation with Grandma alone |
| 2-5 Uncle | 5 | 5 | 180 → 105 s | 3 → 5 | Speak: whisper to {partnerName} what happened (恐怕); choice: accept the toast "bold" or "modest" (Grandma: "whoever laughs at you, I'll smack them") |
| 3-1 Toast prep | 5 | 5 | 90 → 90 s | 4 → 4 | — |
| 3-2 Banquet | 5 | 5 | 150 → 90 s | 4 → 5 | Gated callbacks: `first_reaction` WeChat; Grandma brags that Ivan `served_grandma` on night 1; longevity-noodle etiquette choice |
| 3-3 Southern Mountain | 5 | 5 | 105 → 90 s | 3 → 4 | Speak: greet the room before the "partnership" |
| 4-1 Chess | 5 | 5 | 90 → 90 s | 4 → 4 | Gated callback: the old men have heard about Ivan's funny or poetic toast (`toast_style`) |
| 4-2 Pavilion | 4 | 5 | 165 → 75 s | 2 → 3 | Ivan's scripted "I really like them" became a speak beat (joke first, then sincere); gated memory of Mom's words (`knows_jiujiu_story`) |
| 5-1 Last Night | 5 | 5 | 120 → 75 s | 3 → 5 | Speak: accept Dad's one-yuan clock deal; Auntie Liu catches you on the stairs (choice) |
| 5-2 Platform | 5 | 5 | 195 → 90 s | 2 → 7 | Stinky-fish callback; promise to Grandma about the notebook; parting choice with Dad ("Bring rain boots."); shout to 舅舅/Ajie; group-chat goodbye; platform announcement Gist Grab |

### Chengdu After Dark

| Chapter | H | C | Pace | Act | What was added |
| --- | --- | --- | --- | --- | --- |
| 01 Mild Is a Lie | 4 | 5 | 120 → 105 s | 3 → 4 | Observation choice after 老K bumps 张老板: gloves / sandalwood / ice jelly (flag `firstClue`, pays off in 03) |
| 02 Mixing Desk | 5 | 5 | 105 → 90 s | 3 → 5 | Speak: introduce yourself to 林夏; speak: fire back at the chipmunk threat |
| 03 Ninety Seconds | 5 | 5 | 150 → 90 s | 3 → 6 | Soundcheck Shadow Chase; **blackout choice**: listen / shout / torch (flag `darkMove`, pays off in 04); speak: give 张老板 an alibi; gated sandalwood/gloves realisation |
| 04 Sound of 90 s | 5 | 5 | 135 → 90 s | 3 → 5 | Bobo-chicken choice; **Ivan proposes the next move** (agency) |
| 05 People's Park | 5 | 5 | 135 → 75 s | 2 → 5 | Speak: greet 陈阿婆 with 您; ear-cleaning nerves choice ("forty years, hasn't deafened anyone yet"); Ivan names 柯 → 老K himself (果然) |
| 06 Kuanzhai Alleys | 5 | 5 | 120 → 90 s | 4 → 5 | Speak: accept 林夏's plan and add a condition |
| 07 Underworld | 5 | 5 | 120 → 75 s | 2 → 4 | Speak: deny 胖哥's "heh heh heh"; how-do-you-get-there choice |
| 08 Chase | 5 | 5 | 150 → 90 s | 3 → 5 | Romance-tension choice: hold the rail or her waist; grab the case or call 小吴 by name (flag `wuMoment`, pays off in 11) |
| 09 Brushwood | 5 | 5 | 165 → 90 s | 3 → 4 | Speak: react to the fake tape (居然) |
| 10 Seventh Face | 5 | 5 | 240 → 75 s | 3 → 6 | Ivan spots the bandage (speak, 果然); watch the VIP box or slip away (flag `sawBuyer`, pays off in 11); choose which of 林夏's recordings to hear first (the rain one: "I've never played this for anyone") |
| 11 Backstage | 5 | 5 | 135 → 90 s | 2 → 3 | Radio check-in speak; gated callbacks for `sawBuyer` and `wuMoment` |
| 12 Unmasked | 5 | 5 | 165 → 90 s | 3 → 5 | 老K quotes Ivan's ch02 answer back at him (`answeredK`, three variants); **Ivan triggers the playback over the radio** (agency at the climax); stand up for 小吴 choice |
| 13 Returned Whole | 5 | 5 | 120 → 105 s | 3 → 4 | **Retell** the whole case to the freed 张老板; 胖哥 remembers your ch01 spice order (`spice`, four variants) |
| 14 Jinjiang Moon | 5 | 5 | 120 → 75 s | 3 → 5 | Flirt-back speak; who sings, from ch13 (`singer`, three variants); Ivan names the final track |
| 15 Daybreak | 5 | 5 | 135 → 90 s | 2 → 6 | Speak: one line as the restored song plays; chilli-noodle choice; Sichuanese group-chat Slang Decode; group-chat reply |

### Shanghai Deal

| Chapter | H | C | Pace | Act | What was added |
| --- | --- | --- | --- | --- | --- |
| 01 Pudong | 5 | 4 | 135 → 60 s | 4 → 5 | Speak: greet 王师傅 (replaces the scripted line) |
| 02 Cards | 5 | 4 | 120 → 60 s | 3 → 5 | Comeback choice to the 127-item jab (three of 周敏's dry replies); Ivan buys time on the 5亿 himself (speak) |
| 03 Lunch | 4 | 5 | 120 → 75 s | 3 → 4 | Speak: deadpan "what was today's meal worth?" setup for "五个亿" |
| 04 Data Room | 4 | 5 | 150 → 75 s | 3 → 6 | Rules choice; greet the Hefei team (speak); "too neat" choice (flag `recheck`, pays off in 06) |
| 05 First Glass | 5 | 5 | 135 → 90 s | 3 → 5 | Ivan saves Mark's face himself (speak); `card_faux_pas` callback; strike-while-hot vs cover-for-周敏 choice (flag `covered_zhou`, pays off in 07) |
| 06 Counted Twice | 5 | 5 | 150 → 90 s | 3 → 4 | Where-to-dig choice (three investigative leads); gated `recheck` and `got_raw_data` callbacks (Xiao Liu panics about the file) |
| 07 Plum Rain | 5 | 5 | 105 → 90 s | 3 → 5 | Speak about her coffee rule; 周敏 repays `by_the_book` or `covered_zhou`; light reply to "it must be the coffee" |
| 08 Mic Hog | 4 | 5 | 120 → 90 s | 3 → 4 | Group-chat thank-you for the red packet |
| 09 Other Table | 5 | 5 | 75 → 75 s | 4 → 4 | — |
| 10 Third Visit | 5 | 5 | 90 → 90 s | 4 → 4 | — |
| 11 Rain Night | 5 | 5 | 135 → 90 s | 3 → 5 | What-to-order-her choice (coffee / ginger tea / whisky); gated parting line at the door |
| 12 280 Million | 5 | 5 | 120 → 105 s* | 3 → 4 | Morning jab with 赵总 (研究研究 callback) |
| 13 Four-Point-Eight | 4 | 5 | 135 → 75 s | 3 → 4 | Answer 周敏's invitation: three ways, including "ask Mark" ("Mark isn't invited") |
| 14 Garden Bridge | 5 | 5 | 180 → 75 s | 3 → 6 | Snack-rule choice ("that's called a bribe… accepted"); owe-you-snacks choice; **Ivan proposes the overnight plan** |
| 15 Headline | 5 | 5 | 105 → 75 s | 3 → 4 | Ivan answers Mark's "Do we walk?" |
| 16 Business Is People | 5 | 4 | 135 → 90 s | 3 → 5 | Hold 周敏's hand under the table; how to take 赵总's card; gated `near_kiss` callback ("we'll talk in Chengdu") |

\* Mutually exclusive branches; 90 s in play.

## Fixes by category (everything that scored below 4)

1. **Pacing (2 → 4, all three stories).** Long runs were split with short, in-fiction actions instead of cutting content. That meant 1-2 line choices with an immediate reaction, short speak turns, and scripted Ivan lines turned into speak beats so that Ivan says them himself (MTF 4-2, CAD 05/10, SD 01/02/03/05). 76 active beats were added across the three stories, and no scene or key line was removed. The only lines dropped are scripted "you" lines that are now produced by Ivan, plus four lines whose content moved into choice responses.
2. **Choices visible (CAD 3 → 4, SD 3 → 4; MTF 4 → 5).** Before, a dozen flags were set and never read. New `requires`-gated payoffs: MTF `first_reaction`, `served_grandma`, `toast_style`, `knows_jiujiu_story`, `ate_stinky_fish`. CAD `firstClue`, `darkMove`, `wuMoment`, `sawBuyer`, `answeredK`, `spice`, `singer`. SD `card_faux_pas`, `recheck`, `got_raw_data`, `by_the_book`, `covered_zhou`, `near_kiss`. Most payoffs are one line in a character's own voice, so they cost little time.
3. **Romance (SD 3 → 4).** 周敏's arc had four romance beats in 16 chapters and no thread connecting them. Added: covering for her at the banquet (she repays it in the data room), the drink she is ordered on the rain night, three ways to answer her invitation, the snack-rule flirt, holding her hand at the press conference, and her "we'll talk in Chengdu" callback to the near-kiss. Everything stays light, with no explicit content. CAD gained the waist/rail choice and the private-recording moment (4 → 5).
4. **Agency (MTF 3 → 4, CAD 3 → 4).** MTF: Debate Corner on Ajie's streaming plan, Ivan sets his own "never just say 好" rule, and he chooses how to accept the toast. CAD: Ivan proposes the investigation plan (ch04), makes the deductions himself (柯 → 老K, the bandage), triggers the climax playback, retells the whole case to 张老板 and names the final track. SD already had strong agency (the private-vs-table branch, the restructure proposal, the Debate Corner) and gained "Ivan proposes the overnight plan" and "answer Mark: do we walk?".
5. **Variety (low chapters).** MTF 5-2 and CAD 03/15 had only two activity types. Each gained a fitting mini-game (platform-announcement Gist Grab, soundcheck Shadow Chase, Sichuanese group-chat Slang Decode).

## Skeletons (premise level)

| Story | Hook | Stakes | Distinct characters | Variety plan | Avg |
| --- | --- | --- | --- | --- | --- |
| Road to the Roof of the World | 5 | 5 | 5 | 2 → 4 | 4.25 → 4.75 |
| The Time Post Office | 5 | 4 | 5 | 2 → 4 | 4.0 → 4.5 |
| Livehouse Brothers | 4 | 4 | 5 | 2 → 4 | 3.75 → 4.25 |
| The Mountain School | 4 | 5 | 5 | 2 → 4 | 3.75 → 4.25 |

All four premises are strong: specific hooks, a life-or-death or friendship-or-career climax, and cast voices built on distinct dialects and verbal tics (扎西's second-language Mandarin, 大刘's northeastern 老铁/整, 小马's deadpan Shanghainese, 龙飞's livestream patter, 钟伯's 莫急/且慢). The weakness was that every skeleton chapter was `generated → speak → cliffhanger`, with no mini-game planned anywhere. **Fix:** one in-fiction challenge per chapter (56 total, 10-12 different games per story), each framed by the scene, for example: decode 扎西's wind-torn instructions on the rope; text the county with one bar of signal (Sentence Forge); find the backup power switch in the blackout (Directions Dash); argue whether 陈建华 should quit his iron rice bowl (Debate Corner). **Still to do when the skeletons are expanded:** turn each `branchPoints` entry into a real `choice` beat with flags that later beats read, and keep the ≤ 90 s rule from the start.

## Notes for the other auditors and for Ivan

- **Language & Culture auditor:** all new lines are B1, in short spoken sentences, and every "you" line and modelAnswer uses a male register (行, 没问题, 少来, 成交, 其实). The new lines are worth a native pass. To find them, look for beat ids with a letter suffix (`b2r`, `b7s`, `b4c`, `b1g` and so on) in the files listed in `git diff --stat content/zh/stories`. In particular, check the Sichuanese in 胖哥/陈阿婆's new lines and 王师傅's register.
- **Chapter length:** complete chapters now have 9-16 beats, above the writing guide's 6-10. The new beats are short (one prompt, or a 2-3-option choice with a one-line reaction), so real chapter time grows by roughly 30-90 s. Most chapters stay inside 5-8 minutes. `estMinutes` was left unchanged and should be re-measured in playtesting.
- **Validation:** `npx tsx scripts/build-bible.ts` (all 7 stories) followed by `npx tsx scripts/validate-content.ts` ends with `content OK`. The new beats add no new warnings; the existing unknown-pattern-id warnings for Shanghai Deal and the skeletons are pre-existing.
- **Rounds:** one fix round. The re-score passes on all three complete stories, so nothing goes to `LEARNINGS.md`.
