// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its record carries no token at all (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board.
//
// Implied value follows only from the snapshot's own figures:
//
//   base       = tvl_usd x category multiple
//   growthMult = 1 + clamp(change_7d, -40, 40) / 100 x 0.5
//   maturity   = 1.6 at listing, falling linearly to 0.8 after 5 years (1.2 when age is unrecorded)
//   implied    = max(1, round(base x growthMult x maturity))
//
// The category multiple comes from a fixed table of protocol families (Dexs 1.6, Lending 1.4,
// RWA/LRT 1.3, Bridge 1.2, Yield 1.0, everything else 1.1). The rules are stated in the dashboard and
// changeable in one place; no protocol name is ever special-cased, and one function scores every row.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** One category family: a set of lowercase substrings and the multiple they earn. */
export interface CategoryRule {
  label: string;
  match: string[];
  multiple: number;
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  category_rules: CategoryRule[];
  unknown_category_multiple: number;
  growth_floor: number;
  growth_cap: number;
  growth_weight: number;
  maturity_min: number;
  maturity_max: number;
  maturity_days: number;
  unknown_age_days: number;
}

export const MODEL: ModelConstants = {
  category_rules: [
    { label: 'Dexs', match: ['dex'], multiple: 1.6 },
    { label: 'Lending / CDP / collateral', match: ['lend', 'cdp', 'collateral'], multiple: 1.4 },
    { label: 'RWA / liquid restaking', match: ['rwa', 'restak'], multiple: 1.3 },
    { label: 'Bridge', match: ['bridge'], multiple: 1.2 },
    { label: 'Yield', match: ['yield'], multiple: 1.0 },
  ],
  unknown_category_multiple: 1.1,
  growth_floor: -40,
  growth_cap: 40,
  growth_weight: 0.5,
  maturity_min: 0.8,
  maturity_max: 1.6,
  maturity_days: 1826,
  unknown_age_days: 912,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    base_value_usd: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, including the plan the model wrote for it. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  base_multiple: number;
  base_value_usd: number;
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  protocol_count: number;
  watchlist_size: number;
  watchlist_shown: number;
  board_size: number;
  early_size: number;
  live_size: number;
  total_implied_usd: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The category multiple a protocol earns: the first family rule it matches, else the default. */
export function categoryMultiple(category: string | null, model: ModelConstants): number {
  const c = (category ?? '').toLowerCase();
  for (const rule of model.category_rules) {
    if (rule.match.some((m) => c.includes(m))) return rule.multiple;
  }
  return model.unknown_category_multiple;
}

/** The model's inputs and results for one protocol. */
export interface Score {
  implied: number;
  baseMultiple: number;
  baseValue: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  age: number | null;
}

/** The three multipliers and the implied value one protocol gets under `model`. */
export function impliedValue(protocol: SnapshotProtocol, asOf: string, model: ModelConstants): Score {
  const age = ageDays(asOf, protocol.listed_at);
  const baseMultiple = categoryMultiple(protocol.category, model);
  const baseValue = protocol.tvl_usd * baseMultiple;
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const fraction = Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days;
  const maturityMult = model.maturity_max - fraction * (model.maturity_max - model.maturity_min);
  const implied = Math.max(1, Math.round(baseValue * growthMult * maturityMult));
  return { implied, baseMultiple, baseValue, growthPct, growthMult, maturityMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a replacement
  // for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const s = impliedValue(p, snapshot.as_of, model);
    return { p, s };
  });
  scored.sort((a, b) => b.s.implied - a.s.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map(({ p, s }, i) => ({
    rank: i + 1,
    slug: p.slug,
    name: p.name,
    category: p.category,
    chains: p.chains,
    tvl_usd: p.tvl_usd,
    change_7d: p.change_7d,
    mcap_usd: p.mcap_usd,
    listed_at: p.listed_at,
    gecko_id: p.gecko_id,
    symbol: p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      category_multiple: s.baseMultiple,
      base_value_usd: Math.round(s.baseValue),
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** A chain's gas token and a realistic budget for a few transactions. */
function gasFor(chain: string): { token: string; budget: string } {
  const c = chain.toLowerCase();
  if (c.includes('ethereum') && !c.includes('polygon')) return { token: 'ETH', budget: '$8-15' };
  if (c.includes('solana')) return { token: 'SOL', budget: 'under $0.10' };
  if (c.includes('bitcoin')) return { token: 'BTC', budget: '$2-5' };
  if (c.includes('binance') || c.includes('bsc')) return { token: 'BNB', budget: 'under $0.50' };
  if (c.includes('polygon')) return { token: 'POL', budget: 'under $0.10' };
  if (c.includes('avalanche')) return { token: 'AVAX', budget: 'under $0.50' };
  if (c.includes('tron')) return { token: 'TRX', budget: '$1-2' };
  if (c.includes('sui')) return { token: 'SUI', budget: 'under $0.10' };
  if (c.includes('aptos')) return { token: 'APT', budget: 'under $0.10' };
  if (c.includes('algorand')) return { token: 'ALGO', budget: 'under $0.05' };
  if (c.includes('stellar')) return { token: 'XLM', budget: 'under $0.05' };
  if (c.includes('flare')) return { token: 'FLR', budget: 'under $0.10' };
  if (c.includes('monad')) return { token: 'MON', budget: 'under $0.10' };
  if (c.includes('hyperliquid')) return { token: 'HYPE', budget: 'under $0.10' };
  if (c.includes('plume')) return { token: 'PLUME', budget: 'under $0.10' };
  if (c.includes('sei')) return { token: 'SEI', budget: 'under $0.10' };
  if (c.includes('core')) return { token: 'CORE', budget: 'under $0.50' };
  if (c.includes('berachain')) return { token: 'BERA', budget: 'under $0.20' };
  if (c.includes('sonic')) return { token: 'S', budget: 'under $0.20' };
  if (c.includes('mantle')) return { token: 'MNT', budget: 'under $0.20' };
  if (c.includes('base') || c.includes('arbitrum') || c.includes('optimism') || c.includes('linea') || c.includes('scroll') || c.includes('zk') || c.includes('unichain') || c.includes('ink') || c.includes('katana') || c.includes('blast') || c.includes('mode')) {
    return { token: 'ETH', budget: 'under $0.50' };
  }
  return { token: 'the chain\'s native token', budget: 'under $5' };
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 500;
  if (p.tvl_usd >= 1_000_000_000) return 300;
  if (p.tvl_usd >= 250_000_000) return 200;
  if (p.tvl_usd >= 100_000_000) return 150;
  if (p.tvl_usd >= 25_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 60;
  if (age < 180) return 90;
  if (age < 365) return 75;
  if (age < 730) return 60;
  return 45;
}

/** The category's concrete action in the app, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lending') || c.includes('cdp') || c.includes('collateral')) {
    return `Supply $${capital} USDC to ${name}'s market on ${chain}, then borrow about 30% of it back in the same app so both supply and borrow count.`;
  }
  if (c.includes('liquidity manager')) {
    return `Open a managed ${name} position with $${capital} USDC on ${chain} and keep the position receipt in the farm wallet.`;
  }
  if (c.includes('dex') || c.includes('leveraged farming')) {
    return `Swap half of $${capital} USDC into the protocol's deepest pair on ${chain}, add both sides to its main pool, and leave the LP receipt in the farm wallet.`;
  }
  if (c.includes('bridge')) {
    return `Bridge $${capital} USDC across ${name} to ${chain} on its official route, then bridge a small amount back so both directions count.`;
  }
  if (c.includes('yield') || c.includes('farm')) {
    return `Deposit $${capital} USDC into ${name}'s main vault on ${chain} and leave the vault receipt token in the farm wallet.`;
  }
  if (c.includes('restak') || c.includes('liquid staking') || c.includes('staking pool') || c.includes('staking')) {
    return `Deposit $${capital} of ETH or ${chain}'s staking asset into ${name}, and keep the liquid receipt token unstacked in the farm wallet.`;
  }
  if (c.includes('basis trading')) {
    return `Deposit $${capital} USDC into ${name}'s delta-neutral basis vault on ${chain} and keep the vault shares.`;
  }
  if (c.includes('risk curator') || c.includes('allocator')) {
    return `Deposit $${capital} USDC into one ${name} curated vault on ${chain}, pick a strategy whose lock-up you can hold, and keep the shares.`;
  }
  if (c.includes('rwa')) {
    return `Mint or buy $${capital} of ${name}'s yield-bearing asset on ${chain}, hold it in the farm wallet, and do not wrap it in another protocol.`;
  }
  if (c.includes('stable')) {
    return `Mint or swap $${capital} of the stable asset through ${name} on ${chain} and hold the balance through two weekly snapshots.`;
  }
  if (c.includes('insurance')) {
    return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy or cover receipt active.`;
  }
  if (c.includes('perpetual') || c.includes('derivative') || c.includes('option') || c.includes('synthetic')) {
    return `Deposit $${capital} USDC as margin on ${name}, make one small hedge on ${chain}, and keep the position open through the qualifying window.`;
  }
  if (c.includes('prediction')) {
    return `Fund $${capital} USDC and place one position on a liquid market in ${name}; add a second position each week to show repeat use.`;
  }
  if (c.includes('launchpad')) {
    return `Stake or lock $${capital} on ${name} and join one launch so both the lock and the launch count.`;
  }
  if (c.includes('index')) {
    return `Mint $${capital} of ${name}'s index token on ${chain} and hold the token rather than the underlying basket.`;
  }
  if (c.includes('locker')) {
    return `Lock $${capital} of the token ${name} supports for the shortest qualifying term and keep the lock receipt.`;
  }
  if (c.includes('governance')) {
    return `Deposit $${capital} into ${name}'s governance vault on ${chain} and vote on one live proposal each week.`;
  }
  if (c.includes('payments')) {
    return `Open a payment channel or route $${capital} through ${name} on ${chain} and repeat a small payment each week.`;
  }
  if (c.includes('privacy')) {
    return `Shield $${capital} through ${name} on ${chain}, wait one epoch, then withdraw once so both deposit and withdrawal count.`;
  }
  if (c === 'ai agents' || c.includes('decentralized ai')) {
    return `Stake $${capital} with ${name} on ${chain} and run one paid or staked agent task each week.`;
  }
  if (c.includes('nft')) {
    return `Buy or list $${capital} of assets on ${name} on ${chain}, then make one small trade each week.`;
  }
  if (c === 'chain') {
    return `Bridge $${capital} USDC to ${name}, use one native app on the chain, and keep the chain's gas token for the qualifying window.`;
  }
  if (c.includes('cex')) {
    return `Deposit $${capital} USDC to ${name} and make one small trade each week while the balance stays on the venue.`;
  }
  return `Deposit $${capital} USDC into ${name}'s app on ${chain}, use the main function once, and keep the position open.`;
}

/**
 * A protocol's farm plan: five steps, each an action with a cost and a time. Every step is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const gas = gasFor(chain);
  const action = actionFor(p, capital, chain);
  const chainCount = p.chains.length === 1 ? '1 chain' : `${p.chains.length} chains`;
  return [
    {
      text: `Bridge or withdraw about $${capital} of USDC to ${chain}, the first chain in ${p.name}'s record (${chainCount} in all), keep ${gas.budget} of ${gas.token} for gas, and confirm the app address on its own docs before approving.`,
      cost: `$${capital} of capital plus ${gas.budget} of gas`,
      time: '10 to 20 minutes',
    },
    {
      text: action,
      cost: `$${capital} deployed and a few dollars of gas`,
      time: '10 to 30 minutes',
    },
    {
      text: `Repeat one qualifying action on ${p.name} each week for at least ${hold} days; points programs usually count TVL-days, distinct weeks and both sides of a position, so leave the $${capital} working instead of churning it between wallets.`,
      cost: 'about $2-5 of gas a week',
      time: `${hold} days`,
    },
    {
      text: `Watch ${p.name}'s official app for its points page and snapshot date; most airdrops snapshot at an unannounced block and weight steady TVL over ${hold}+ days, and a claim is made only inside the official app or the link in its docs.`,
      cost: 'no fee to check and never a fee to claim',
      time: '10 minutes',
    },
    {
      text: `Keep ${gas.budget} of ${gas.token} to unwind, check ${p.name}'s withdrawal queue or lock-up before you exit, and log the wallet, dates and transaction hashes so the activity can be proved.`,
      cost: 'exit gas plus any protocol withdrawal fee',
      time: '15 to 30 minutes plus the queue',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, carrying the plan and every input the page re-checks. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    base_multiple: row.model.category_multiple,
    base_value_usd: row.model.base_value_usd,
    growth_pct: row.model.growth_pct,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const watch = new Set(snapshot.watchlist);
  const early = board.filter((r) => !watch.has(r.slug)).length;
  const total = board.reduce((n, r) => n + r.implied_value_usd, 0);
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    protocol_count: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    watchlist_shown: board.filter((r) => watch.has(r.slug)).length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    total_implied_usd: total,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
