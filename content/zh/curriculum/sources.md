# Curriculum sources

Sources consulted for `patterns.json`, the eight packs, `can-do.json`, `fast-speech.json` and `accent-drills.json`. The language auditor should re-check anything marked as estimated or unverified.

## HSK 3.0 standard (levels and syllabus)

- **国际中文教育中文水平等级标准 (GF0025-2021)**, the Chinese Proficiency Grading Standards for International Chinese Language Education, issued in March 2021 by the Ministry of Education and the State Language Commission. In force from 1 July 2021. It uses three stages and nine levels, with syllables, characters, vocabulary and grammar as the four dimensions.
  - Release report (Beijing News, citing the MOE announcement): https://www.bjnews.com.cn/detail/161717372515395.html
  - Release notice (Confucius Institute, La Rochelle): https://institut-confucius.univ-larochelle.fr/2021/03/31/publication-du-standard-for-chinese-proficiency-in-international-chinese-language-education-%e3%80%8a%e5%9b%bd%e9%99%85%e4%b8%ad%e6%96%87%e6%95%99%e8%82%b2%e4%b8%ad%e6%96%87%e6%b0%b4%e5%b9%b3/
  - Partial PDF extract (scope, terms and level descriptors): https://www.tuttocina.it/HSK/NuovoHSK-lineamenti.pdf
- **Machine-readable syllabus lists, ofou/hsk3.0 on GitHub** (语法.csv with 2,061 grammar entries, 词汇.csv with 11,000 words, both by level): https://github.com/ofou/hsk3.0. This was the main source for the `hsk` field on every pattern.
  - Each pattern's `sources[0]` says which list the level came from: grammar syllabus, vocabulary list, or "not listed separately; level estimated".
  - Examples of grammar-list levels: 既然……，就…… L4; 哪怕……，也…… L5; 除非……，否则…… L6; 宁可……，也不……, 一来……二来……, 动不动就……, 何必, 好在, 偏偏 and 幸亏 in band 7-9; 越……越…… and 在……看来 L3; 拿……来说 L4; 再……也…… L5; （你）还别说 band 7-9.
  - Examples of vocabulary-list levels: 之所以 L6, 要不是 L5, 不至于 L6, 难怪 and 怪不得 band 7-9, 恨不得 band 7-9, 免得 band 7-9, 以免 L6, 趁 L6, 未必 L6, 不见得 band 7-9.
  - Not in either list, so levels are estimates: 说白了, 讲真, 话说回来, 忍不住, 非…不可 as a frame, and 与其说…不如说….
- Background on HSK 3.0 and how it relates to HSK 2.0: https://en.wikipedia.org/wiki/Hanyu_Shuiping_Kaoshi
- Official HSK test site (CTI): https://www.chinesetest.cn

CEFR bands use this working mapping, which is not official: HSK 3.0 L2 = A2, L3 = B1, L4 = B1+, L5 = B2, L6 = B2+, band 7-9 = C1.

## Grammar references

- Chinese Grammar Wiki (AllSet Learning), for usage, word order and common learner errors: https://resources.allsetlearning.com/chinese/grammar/
- The HSK 3.0 syllabus example sentences in 语法.csv, used to check typical collocations (e.g. 随着…的发展, 并没有…那么…, 没来得及).

## Register and gendered speech

These sources underpin the male-register pack and the register notes.

- Callier, P. Gendered sentence-final particles in conversational Mandarin (NWAV 36): https://www.ling.upenn.edu/NWAVE/abstracts/nwav36_callier.pdf
- Baumel, Gendered sentence-final particles in Taiwan Mandarin: https://dash.harvard.edu/entities/publication/a7441a53-f97d-431b-9a1d-1f5ae2aae068
- PolyU thesis on sentence-final 了 and gender: https://theses.lib.polyu.edu.hk/bitstream/200/13810/3/8251.pdf
- Summary used in the packs:
  - Most sentence-final particles (吧, 啊, 呢, 嘛) are not exclusive to one gender. Women use them more often.
  - Some forms are tied to 撒娇 (coquettish) speech: 人家 for 'I', dragged 啦~, 哒, 嗯嗯, and doubled baby nouns.
  - Gender is also carried by prosody: pitch range and the length of particles.

## Phonology (Accent Lab and fast speech)

- Standard Chinese phonology, covering tone sandhi, the half third tone, the neutral tone, erhua and the apical vowels: https://en.wikipedia.org/wiki/Standard_Chinese_phonology
- Fast-speech reductions (酱/酱紫/酿, 不知道 → bùr dào, 我们 → m'men, 甭, 俩, 仨, zhèige/nèige) come from common descriptions of Beijing and northern colloquial speech and Taiwan-origin internet spellings. Every item in `fast-speech.json` has `verified: false` until the language auditor approves it.
- The family-accent recognition items (n/l merger, -eng/-ing heard as -en/-in, flattened zh/ch/sh) follow the learner profile in BUILD_SPEC.md and well-known features of Jianghuai and southern Mandarin.

## Not consulted or open items

- I could not reach the full official GF0025-2021 PDF from the Ministry of Education site. Grammar levels come from the community CSV transcription above. The auditor should spot-check a few levels against a printed copy of the standard (Beijing Language and Culture University Press, 2021).
- Slang currency (yyds, 芭比Q了, emo and similar) shifts year to year. Review the internet-language pack before the mid-2027 trip.
