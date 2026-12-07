# token-radar-01 — token launch radar

Entry for make.fun's token-radar-01 bounty (https://make.fun/bounty/token-radar-01).

Reads the sealed DefiLlama snapshot, scores every pre-token protocol with a stated value model
(TVL x category multiple x 7-day momentum x maturity), keeps live-token protocols apart, and writes
a ranked board plus a static dashboard that shows the board, each row's arithmetic, and its farm steps.

Run: `MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json`
