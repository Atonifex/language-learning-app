# Language and culture audit (auditor #6)

Scope: `content/zh/curriculum/` (patterns.json, 8 packs, fast-speech.json, accent-drills.json, can-do.json), the 3 complete stories (meet-the-family, chengdu-after-dark, shanghai-deal), the 4 skeletons (road-to-lhasa, time-post-office, livehouse-brothers, mountain-school) and side-quests.json.
Lens: native speaker, B1 to B1+ learner, male register for Ivan, eastern-Anhui family visit.
Edits are line-level, in `src/` files only, and each file was re-read immediately before writing. Bibles were rebuilt with `scripts/build-bible.ts`, and `scripts/validate-content.ts` ends with `content OK`.

Severity: 1 = wrong, offensive, meaning-breaking or inaccurate culture. 2 = unnatural or a level misfit. 3 = polish.
Paths are written `story act-N chapter beat field`. Abbreviations: MF = meet-the-family, CD = chengdu-after-dark, SD = shanghai-deal.

## Summary

| Severity | Found R1 | Found R2 | Total found | Fixed | Open |
|---|---|---|---|---|---|
| 1 | 10 | 0 | 10 | 10 | 0 |
| 2 | 18 | 1 | 19 | 19 | 0 |
| 3 | 13 | 0 | 13 | 7 | 6 (2 won't fix, 4 note only) |

Pass criterion met: zero open severity-1 issues.

## Severity 1

| id | file / path | problem | fix | status |
|---|---|---|---|---|
| L-01 | MF act-2 ch-2-4 b9 text[1] | 舅舅 shouts "妈！我回来了！". 奶奶 is Dad's mother, so she is not 舅舅's mother (he is Mom's brother). This kinship error runs through the whole story. | "姐！我回来了！…"; en "Sis! I'm back!" | fixed |
| L-02 | MF act-2 ch-2-5 b1 lines[1] | "姐！姐夫！妈！" has the same kinship error. | "姐！姐夫！大娘！"; en "…Grandma!" | fixed |
| L-03 | MF act-2 ch-2-5 b7 lines[1] | "后天妈大寿…给妈敬酒祝寿" has the same kinship error. | "后天老太太八十大寿…给老太太敬酒祝寿"; en "Grandma's big birthday" | fixed |
| L-04 | MF act-3 ch-3-2 b4 lines[1] | "今天妈大寿，咱俩先走一个" has the same kinship error. | "今天老太太大寿…"; en updated | fixed |
| L-05 | MF act-3 ch-3-2 b9 text[1] | "今天除了妈大寿" has the same kinship error. | "今天除了老太太大寿"; en updated | fixed |
| L-06 | MF act-4 ch-4-1 b10 text[1] | Mom shouts to Dad "你弟开车", but 舅舅 is her brother, not Dad's. | "建国开车！" (English "My brother's driving" was already right) | fixed |
| L-07 | MF act-3 ch-3-2 b5 hints[0] | The hint teaches the wrong toast order: "先敬舅舅，再敬叔叔阿姨". It skips 奶奶, the guest of honour and most senior person, and puts the younger 舅舅 before her parents. | "舅舅先敬你，先接住他这一杯；自己敬酒时按辈分来，从奶奶开始。…"; en matched | fixed |
| L-08 | MF act-3 ch-3-2 b6 options[1] (sip) | "我抿一口，表示心意，您随意" reverses the formula. A junior says 您随意 only when he drinks more than the elder (我干了，您随意). Here he sips and tells the elder to drink as he likes. | "我抿一口，意思一下，您别见怪。" | fixed |
| L-09 | SD act-2 ch05 b6 options[1] (half) | "我喝一半…您随意" makes the same reversed 您随意 error, to the host. | dropped "您随意" (zh and en) | fixed |
| L-10 | SD act-3 ch10 b4 config.pairs[2] | The chengyu-matching game pairs 求贤若渴 with "looking for a reliable partner". 求贤 means seeking talent to recruit, so the item teaches the wrong meaning. | "马克特别想找一个懂中国的顾问，到处打听，急得睡不着觉。" | fixed |

## Severity 2

| id | file / path | problem | fix | status |
|---|---|---|---|---|
| L-11 | MF act-3 ch-3-1 cliffhanger, ch-3-1 b9 text[2] en, ch-3-2 b4 lines[2] en | 五十二度 is translated "52-proof" (that would be 26% alcohol). | "52% baijiu" | fixed |
| L-12 | CD act-1 ch01 b2 lines[0] | "第一次来成都噻？": Sichuanese 噻 marks assertions and urging, not yes/no questions. | "第一次来成都嗦？"; the gloss now explains 嗦 | fixed |
| L-13 | CD act-2 ch04 b1 lines[1] | "饿了噻？" has the same misuse of 噻. | "饿了噻！" (an assertion: "you must be starving") | fixed |
| L-14 | CD act-3 ch12 b3 lines[1] | "你在里面噻？" has the same misuse of 噻. | "你在里面不？" (natural Sichuanese question) | fixed |
| L-15 | CD act-1 ch02 b4 lines[3] | 哪怕 is used with a known fact ("哪怕你说话的声调跑了"). 哪怕 is hypothetical. | "你说话声调会跑，唱歌倒是一点不跑。哪怕上台唱，也不丢人。" (keeps the chapter's 哪怕 target, used correctly) | fixed |
| L-16 | CD act-1 ch02 b5 modelAnswers[1] | "说得这么难" is unidiomatic for an awkward compliment. | "夸得这么费劲" | fixed |
| L-17 | CD act-1 ch02 b6 lines[3] + meta lao_k.speechStyle | 明珠暗投 means a talent serving an unworthy master or a treasure in the wrong hands. It does not mean "locked away unseen". | 明珠蒙尘 ("pearl gathering dust"), also in the speechStyle | fixed |
| L-18 | CD act-4 ch14 b2s modelAnswers[1] (R2, new content) | "我的三弦不准" reads as the instrument 三弦, not "third string". | "我的第三根弦不准" | fixed |
| L-19 | SD 19 lines across act-1..5 (ch03 b5/b6, ch06 b1, ch09 b1, ch11 b2, ch12 title/b3/b7, ch13 b2/b3, act-4 valuation lines, act-5) | Number forms like "两个亿八千万", "四个亿两千万" and "一个亿两千六百万" are substandard. The business pack teaches 亿 counting, so the forms should match. | 两亿八千万, 两亿三千八百万, 一亿一千万, 四亿两千万, 一亿两千六百万 ("一点五个亿" kept: natural) | fixed |
| L-20 | SD act-3 ch12 b8 lines[1] | "五个半亿" is not idiomatic. | "五亿五" | fixed |
| L-21 | SD act-2 ch05 b2 lines[1] en | "Fifty-three-proof" is wrong (53度 = 53% ABV). | "53% baijiu" | fixed |
| L-22 | SD act-2 ch08 b3 options[0].response[0] | 周华健《朋友》 came out in 1997, but Chen says he listened to it every day in '92. | 九七年 / '97 | fixed |
| L-23 | SD act-2 ch08 b7 modelAnswers[2] | "你帮我盯着点…，靠谱吗？" misuses 靠谱 as "OK?". | "…，行不？" | fixed |
| L-24 | road-to-lhasa act-2 lhasa-ch05 title + targets.vocab; meta curriculum note | 边防证 is the Chinese citizens' frontier pass. A foreigner's group permit for Namtso is the 入藏函 (TTP), and the travel pack already teaches 入藏函. | 入藏函上的一个数字; vocab and meta updated | fixed |
| L-25 | time-post-office meta bai_mei.bio; act-2 post-ch06 targets.culture | The chapter is 百乐门, but the text puts it "on the Bund". The Paramount is on Yuyuan Road, Jing'an. | "the Paramount (百乐门) dance hall"; culture "dance halls such as the Paramount (百乐门)" | fixed |
| L-26 | livehouse-brothers act-2 band-ch07 b2 modelAnswers[0] | "后来是因为我非学会不可，我想…" is a muddled clause chain. | "…后来觉得非学会不可，因为我想真正听懂你们。" | fixed |
| L-27 | livehouse-brothers act-3 band-ch11 b2 modelAnswers[1] | "鼓手的手比电还硬" is nonsensical. | "没电也没事，鼓不用插电！大家给大刘鼓个掌！" | fixed |
| L-28 | mountain-school act-1 school-ch02 b2 modelAnswers[0] | "不管多远，我都觉得值了" is missing its subject (路) and sounds stiff. | "你们的酒太好喝了。不管路多远，来这一趟都值了！" | fixed |
| L-29 | curriculum fast-speech.json + packs/fast-speech.json | Four dubious romanizations: 怎么样 "zěyàng", 我觉得 "juě'd" (觉 does not dip), 等下 "děng'ia", and 这么 "zèn me" for Beijing (it is zhènme). | Removed or corrected these, and rewrote the two notes. | fixed |

## Severity 3

| id | file / path | problem | fix | status |
|---|---|---|---|---|
| L-30 | MF meta tale zuiweng-ting line 10 | In 醉翁亭记, 水落石出 is the winter image (风霜高洁 is autumn). | 冬天 / "In winter" | fixed |
| L-31 | MF meta curriculum note | The gloss "表弟 a cousin through a mother or aunt" is imprecise. | "a younger male cousin on the mother's side or through the father's sister" | fixed |
| L-32 | CD act-1 ch03 b5 lines[3] (narration) | "一片小小的金片片": reduplicated 片片 is Sichuanese colloquial and odd in standard narration. | 金色亮片 (the dialogue use in act-2 is kept) | fixed |
| L-33 | CD act-2 ch06 b6b lines[1] | "他嘴大" | "他是个大嘴巴" | fixed |
| L-34 | SD act-1 ch03 b5 lines[2] | "你算算，三十年": counting from 1992 gives 30+ years, and the line invites the maths. | 三十多年 / "over thirty years" | fixed |
| L-35 | time-post-office act-2 post-ch06 b2 modelAnswers[0] | "我的心越来越近" (closer to what?) | "我离你越来越近" | fixed |
| L-36 | packs/fast-speech.json fsp-linking-a notes | It gives 是呀 as the ya example, but after the apical i of 是 the particle sounds like ra. | Examples changed to 来呀/去呀/写呀, with a ra note added | fixed |
| L-37 | MF act-3 ch-3-3 b9 lines | {partnerName} is "在门口" while the main table stands. | Plausible (she was on door duty) | won't fix |
| L-38 | road-to-lhasa meta tale_old_horse line 2 | "下起了大雪" embellishes 韩非子 (春往冬反，迷惑失道). | Acceptable retelling; the parallel relies on the snow | won't fix |
| L-39 | patterns.json [44] zaiye commonErrors | "*再忙都…" is starred, yet it is common in speech. The note already says so. | Note only | open (note) |
| L-40 | patterns.json [80] bujiande | The note says 得 is light. 现汉 gives bùjiàn·dé, so both readings are fine. | Note only | open (note) |
| L-41 | accent-drills ad-u-umlaut | 去/处 and 句/住 also differ in initial, so they are not clean ü/u minimal pairs. 绿/路, 女/努 and 旅/鲁 are clean. | Note only | open (note) |
| L-42 | packs/internet-language il-emo | Pinyin "yìmó" for the loanword emo is fanciful; the note gives the real pronunciation. | Note only | open (note) |

## Verification actions

- **fast-speech.json:** all 28 items are now `verified: true` after the L-29 fixes. The mirror items in packs/fast-speech.json are retagged `verified` and the pack description is updated. All of these were checked: zhèige/nèige/něige, m'men/wǒm, zěm, shém, 啥, 干嘛, bùr dào, 酱/酱紫/酿 (Taiwan-origin, online), 甭/俩/仨, light 不, 没, yìhuǐr, diǎr, duōshao, devoiced neutral tones, 等下, zhèm/zhènme, 咱俩.
- **accent-drills.json:** pinyin, the sandhi explanations (3+3, 一/不 and the half third), neutral-tone pairs (东西, 地道, 大意, 兄弟) and n/ng pairs (心/星, 人/扔, 林/零, 金/京) are correct.

## Checked and found sound (no change)

- **Ivan's lines:** every Ivan line, option and modelAnswer in all 7 stories was scanned. None contains 人家, 哒, a dragged 啦~, 嗯嗯 or doubled nouns, and the male register is consistent throughout.
- **Etiquette:**
  - 送钟 and the 1-yuan "purchase"
  - 梨/伞 and fours
  - 红包 (1001)
  - 改口/改口费
  - the seat of honour facing the door
  - 先干为敬
  - 我干了您随意 (when used correctly)
  - 以茶代酒
  - the rim kept lower when clinking
  - 客气 refusals two or three times
  - 夹菜 with 公筷
  - 长寿面 served to the birthday star first
  - Chengdu teahouse lid signal
  - 采耳
  - clockwise 转经
  - butter-tea refills
- **Regional:**
  - Sichuanese 巴适/安逸/要得/莫得/晓得/啥子/嬢嬢/耙耳朵/惨了 (intensifier)
  - Shanghainese 侬/阿拉/伐
  - Anhui n/l merger, -eng/-en and -ing/-in, flattened retroflexes (recognition only)
  - 蚌埠住了
- **Tibet and Miao content:** respectful and non-political. The permit wording is fixed (L-24).
- **Curriculum:**
  - patterns.json: all 84 entries were read. Examples, pinyin (including 一/不 sandhi notes) and usage notes are accurate, and the HSK estimates are flagged as estimates.
  - The 8 packs and can-do.json have no errors.
  - side-quests.json has no errors.

## Remaining (outside language scope)

- (Resolved in Round 3, L-49.) `validate-content` warned that shanghai-deal targets unknown pattern ids such as `baifenzhi`.
- Some of this round-2 review covered new beats added in parallel by the engagement auditor (MF act-1..5 and CD act-1..5). These were read for language: the only issue was L-18 (fixed). Male register, Sichuanese usage and etiquette in the new choices are sound.

## Round 3: engagement-auditor beats and pattern ids

**Scope.** This round covered every letter-suffixed beat in the 7 stories: 206 in total. They are the 76 new active beats in meet-the-family, chengdu-after-dark and shanghai-deal, the 56 new skeleton challenge and primer_tale beats, and older suffixed beats.

**Gated callbacks.** A script checked every `requires` beat. Each required flag or value is set by an earlier choice, challenge or live scene in the same story, and each callback line fits the choice that set it.

**Register, dialect and etiquette.**
- No cutesy markers appear in any `you` line, option or modelAnswer.
- Sichuanese usage is correct: 要得, 巴适惨了, 耙耳朵, 嬢嬢, 莫得, 晓得, 啥子 and 还算数不. 噻 now appears only in assertions.
- 王师傅's Shanghainese is correct: 老灵额, 阿拉, 侬, 伐.
- Kinship terms and the noodle, slipper and seating etiquette in the new meet-the-family beats are correct.

| id | file / path | sev | problem | fix | status |
|---|---|---|---|---|---|
| L-43 | mountain-school act-4 school-ch12 b1g (say_it_like_a_local, "natural" option) | 1 | The option teaches the reversed formula 这碗我喝一半，您随意. | "…这碗我喝一半，您别见怪！" | fixed |
| L-44 | SD act-2 ch05 b2b | 2 | Chen says 那我先干为敬 after Mark has already drunk first, which is illogical. | "来，我陪马克干一杯！" | fixed |
| L-45 | SD act-2 ch08 b1s modelAnswers[1] | 2 | A junior tells the boss 今晚一定给面子; 给面子 is granted by the senior, so this is presumptuous. | "今晚一定准时到！" | fixed |
| L-46 | livehouse-brothers act-3 band-ch10 b1g (chengyu_duel) | 2 | 将相和 is a story title, not a chengyu. | 握手言和 | fixed |
| L-47 | road-to-lhasa act-1 lhasa-ch03 b1g (accent_listening) | 2 | "heard: 洗早" is a homophone of 洗澡, so the item tests nothing. | Replaced with a realistic L2 word-order item: "今天你洗澡不要" | fixed |
| L-48 | mountain-school act-4 school-ch13 b1g (upgrade_it) | 2 | The pattern id `budanerqie` does not exist. | `bujinerqie`; the model now uses 不仅…而且 | fixed |
| L-49 | shanghai-deal targets, live-scene targetPatterns, speak targetPattern, meta curriculum | 2 | Six unknown pattern ids produced 30 validator warnings: baifenzhi, wanyi_numbers, weiwan_hedge, zaiyanjiuyanjiu, geimianzi, buhaoyisimafan. | See the pattern-id changes below. | fixed |
| L-50 | livehouse-brothers act-2 band-ch06 b1g model | 3 | 话说回来 after a concession needs 不过. | "…是好听，不过话说回来，…" | fixed |
| L-51 | time-post-office act-4 post-ch12 b1g | 3 | 有情人终成眷属 is a saying (俗语), not a chengyu. | Acceptable in a matching game | note |
| L-52 | SD act-1 ch01 b2b | 3 | 王师傅's joke "也差一点点就好了" is loose. | It reads as banter | note |
| L-53 | livehouse-brothers act-2 band-ch05 b1g | 3 | Beijing 今儿 comes from a Shanghai band member. | Plausible for a northern player | note |

**Pattern-id changes for L-49.** All story pattern references now resolve.
- **New `baifenzhi` pattern.** Added to patterns.json (now 85 entries): 占…的百分之… / 比…增长了百分之…, other, HSK 4, B1+. It has 3 examples drawn from the deal story, common errors (word order, 增长了 vs 增长到, 亿), a drill template and sources.
- **wanyi_numbers → baifenzhi.** The new pattern's notes now cover 万/亿.
- **weiwan_hedge → kongpa.** The ch12 b4 upgrade_it model now hedges with 恐怕.
- **zaiyanjiuyanjiu → zaishuo** (以后再说 brush-off). In ch05 b5, one modelAnswer now says "研究研究再说".
- **geimianzi → removed.** The ch03 b4 speak beat now targets nanguai, which its modelAnswer uses. 给面子 stays in the business pack.
- **buhaoyisimafan → removed.** The targetPattern was dropped from 2 speak beats; 不好意思麻烦您 is a pack chunk.

| Round 3 | Found | Fixed | Open |
|---|---|---|---|
| Severity 1 | 1 | 1 | 0 |
| Severity 2 | 6 | 6 | 0 |
| Severity 3 | 4 | 1 | 3 (notes) |

**Build and validation.** All 7 bibles were rebuilt. `validate-content` ends with `content OK` and shows **0 warnings**. Cumulative open severity-1 count: **0**.
