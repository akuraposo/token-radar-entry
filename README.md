# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/akuraposo/token-radar-entry/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/akuraposo/token-radar-entry/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Entry for [make.fun's token-radar-01 bounty](https://make.fun/bounty/token-radar-01).

Reads the sealed DefiLlama snapshot, scores every pre-token protocol with one stated model
(TVL x category multiple x 7-day momentum x maturity), keeps live-token protocols apart, and writes a
ranked board plus a static dashboard that shows the board, each row's arithmetic and its farm steps.

```bash
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json
```
