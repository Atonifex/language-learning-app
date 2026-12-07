# Story generation eval

Run: 2026-12-07T14:23:40.348Z · mode: **mock** · 10 generated beats across 3 stories.

> Mock mode: the writer is the deterministic offline mock, so these numbers test the pipeline (validator, retries, fallback), not Claude's prose. Set ANTHROPIC_API_KEY and re-run for the real numbers.

| Metric | Value | Target |
| --- | --- | --- |
| First-try pass rate | 80% (8/10) | ≥ 70% |
| Final pass rate (no fallback) | 80% (8/10) | ≥ 95% |
| Mean known-word share | 89% | 85–95% |
| Beats inside the 85–95% band | 60% | most |

## Validator issues (all attempts' final state)

- `too_hard`: 2
- `too_easy`: 2
- `missing_pattern`: 1

## Beats

Beats marked * are synthetic briefs (a chapter summary as the brief) added because the bibles author only a few generated beats.

| Story | Ch | Beat | Attempts | Fallback | Known | Han chars | First line |
| --- | --- | --- | --- | --- | --- | --- | --- |
| chengdu-after-dark | 5 | b5 | 1 | no | 92% | 31 | 大家都安静了一会儿。 |
| meet-the-family | 15 | b6 | 1 | no | 93% | 45 | 大家都安静了一会儿。 |
| shanghai-deal | 4 | b2 | 1 | yes | 84% | 41 | 空气里有一点儿紧张，也有一点儿好笑。 |
| shanghai-deal | 14 | b2 | 1 | no | 86% | 41 | 空气里有一点儿紧张，也有一点儿好笑。 |
| chengdu-after-dark | 2 | eval_gen_ch02* | 1 | yes | 70% | 39 | 空气里有一点儿紧张，也有一点儿好笑。 |
| meet-the-family | 2 | eval_gen_ch-1-2* | 1 | no | 86% | 32 | 空气里有一点儿紧张，也有一点儿好笑。 |
| shanghai-deal | 2 | eval_gen_ch02* | 1 | no | 91% | 46 | 你深吸一口气，告诉自己：慢慢来。 |
| chengdu-after-dark | 4 | eval_gen_ch04* | 1 | no | 95% | 29 | 你深吸一口气，告诉自己：慢慢来。 |
| meet-the-family | 4 | eval_gen_ch-2-1* | 1 | no | 92% | 27 | 大家都安静了一会儿。 |
| shanghai-deal | 4 | eval_gen_ch04* | 1 | no | 98% | 34 | 你深吸一口气，告诉自己：慢慢来。 |
