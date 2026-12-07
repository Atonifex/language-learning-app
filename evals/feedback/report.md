# Feedback Engine eval

Run 2026-12-07 14:04 · mode **mock** · 53 seeded errors, 42 must-not-flag sentences · 0.0 s

| Metric | Value | Target | Result |
| --- | --- | --- | --- |
| Precision on the must-not-flag set (share left green) | 100.0% | 90.0% | PASS |
| Recall on seeded errors (expected category returned) | 88.7% | 80.0% | PASS |
| Standard precision (flagged seeded / all flagged) | 100.0% | n/a | info |
| Error-log key match among caught | 100.0% | n/a | info |

## Recall by kind

| Kind | Caught | Total |
| --- | --- | --- |
| grammar | 22 | 25 |
| word_choice | 6 | 7 |
| register | 5 | 6 |
| tone | 9 | 10 |
| complexity | 5 | 5 |

## Missed seeded errors

- **g23** 我们讨论了这个问题很长时间。 → green: no items
- **g24** 他介绍我他的朋友。 → green: no items
- **g25** 我的中文是不好。 → green: no items
- **w07** 我要问你一个帮忙。 → green: no items
- **r06** 好的呀，人家等你哦~ → green: no items
- **t10** 我的女朋友很喜欢骑骂。 → green: no items

## False flags on must-not-flag sentences

None.

## Note on mock mode

The mock is the rule-based detector set in server/feedback/heuristics.ts. Its rules were written alongside these fixtures, so mock recall overstates how it does on unseen sentences; the seeded items marked "mock not expected to catch" show its real blind spots (duration placement, double objects, unusual tone slips). Run with ANTHROPIC_API_KEY set for the number that matters.
