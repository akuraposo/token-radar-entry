# Task: make this token-radar entry win

Read first: `../token-radar-01-kit/RULES.txt`, `../token-radar-01-kit/input/README.md`,
`lib/model.ts`, `vendor/makefun-board.ts`, `dashboard/app.js`, `main.ts`.

## Goal
Improve the entry so a pairwise AI judge (five criteria, coverage and stated value model weighted first)
prefers it over a strong baseline. Do not change the gate's shape: `main.ts` stays at the repo root,
output stays `board.json`, `data.js`, `dashboard/` (3 files), `screenshots/` (3 images), `dossier.json`,
dashboard has no network calls, text cap 65,536 bytes per text asset, screenshots <= 4 files, <= 524,288 bytes each.

## Improve the model (`lib/model.ts`)
1. Implied launch value must be defensible and explained: base = TVL x category multiple (e.g. Dexs 1.6, Lending 1.4,
   Bridge 1.2, Yield 1.0, LRT/RWA 1.3, unknown 1.1), then momentum from change_7d (clamped), then maturity from
   age since listed_at (younger = higher multiple, clamped 0.8-1.6). Round to whole USD, min 1.
2. Never special-case a protocol name; one function scores every row.
3. Keep the live-token set-aside behaviour.

## Improve the farm plan
Give every ranked protocol 3-5 concrete, protocol-appropriate steps (bridge to the right chain, gas, what to do
in the app, what the typical points/airdrop qualification looks like). No generic filler.

## Improve the dashboard
- Header: totals (protocols, watchlist, ranked, total implied value), the value model stated in one paragraph,
  and coverage: how many watchlist protocols are shown.
- Board table: rank, name, chains, TVL, 7d change, implied value, and a small bar comparing implied value.
- Click a row: detail panel with the protocol's numbers, why it scored what it did (base x growth x maturity),
  and its farm steps. No network, no external fonts/scripts.
- Keep it readable on a 1440x900 screenshot and a 390x844 mobile screenshot.

## Verify
Run: `MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01-kit/input/snapshot.json`
It must print the counts and write all outputs. Then update `screenshots/` (3 PNG, <=512KB) by rendering
`out/dashboard/index.html` headless (google-chrome --headless --screenshot) at desktop, detail view, mobile.

Work directly in this directory. Commit nothing.
