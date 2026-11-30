import { Tokens } from "../../constants/index.ts";
import type {
  Token,
  TokenChain,
  TokenMarketPreview,
} from "../../constants/types.ts";
import { bridgeAmountToUnits } from "../../lib/bridge-amount.ts";
import {
  getTokenChain,
  TOKEN_CHAIN_IDS,
  TOKEN_CHAINS,
  type TokenPaymentSymbol,
  tokenChainKey,
} from "../../lib/token-chains.ts";
import type {
  TokenChartObservation,
  TokenChartTrade,
} from "../../lib/token-chart-observations.ts";
import {
  applyDemoHolderTrade,
  createDemoHolderLedger,
  type DemoHolderSnapshot,
  demoHolderBuyerAddress,
  demoHolderSeller,
} from "../../lib/token-holder-ledger.ts";
import type { TokenPositionSession } from "../../lib/token-position-demo.ts";
import { sampleTokenMovement } from "../explore/token-history-demo.ts";
import { tokenDemoMetrics } from "../explore/token-metrics-demo.ts";
import {
  createMarketPool,
  type MarketPool,
  marketPoolCap,
  marketSeed,
  tradeMarketPool,
} from "./market-economics-demo.ts";
import { MARKET_TOKEN_CATALOG } from "./market-token-catalog.ts";
import { appendMarketObservation } from "./personal-market-demo.ts";

export type MarketSpeed = "calm" | "normal" | "fast";

export const MARKET_INTERVAL_MS: Readonly<Record<MarketSpeed, number>> =
  Object.freeze({ calm: 6_000, normal: 3_000, fast: 1_500 });
export const MARKET_MAX_ARRIVALS = 12;
export const MARKET_MAX_ACTIVITY = 48;
export const MARKET_TRADES_PER_TICK = 4;
const historyLength = 25;
const baselineStep = 24;

/** Shared sample market events. Confirmed personal trades join the same pool. */
type MarketActivityIdentity = Readonly<{
  id: string;
  tokenId: string;
  tokenName: string;
  symbol: string;
  image: string;
  chain: TokenChain;
  createdAt: number;
}>;

export type MarketTradeActivity = MarketActivityIdentity &
  Readonly<{
    kind: "trade";
    side: "buy" | "sell";
    amount: string;
    paymentAmount: string;
    paymentSymbol: TokenPaymentSymbol;
    /** Sample-rate USD notional, reconciled with this event's payment amount. */
    volumeUsd: number;
    /** Fictional public actor or selected sample wallet; never verified onchain ownership. */
    actorAddress?: string;
  }>;

export type MarketLaunchActivity = MarketActivityIdentity &
  Readonly<{
    kind: "launch";
  }>;

export type MarketActivity = MarketTradeActivity | MarketLaunchActivity;

type MarketVolume = Readonly<{ step: number; usd: number; cents: string }>;

export type MarketSnapshot = Readonly<{
  tokens: readonly Token[];
  activity: readonly MarketActivity[];
  tick: number;
  sequence: number;
  revision: number;
  generation: number;
  lastTokenId?: string;
  rotationTokenId?: string;
  lastTokenKey?: string;
  rotationTokenKey?: string;
  volumeHistory: Readonly<Record<string, readonly MarketVolume[]>>;
  pools: Readonly<Record<string, MarketPool>>;
  holderLedgers: Readonly<Record<string, DemoHolderSnapshot>>;
  positions: Readonly<Record<string, TokenPositionSession>>;
  personalTrades: readonly TokenChartTrade[];
  observations: Readonly<Record<string, readonly TokenChartObservation[]>>;
  settledPersonalIds: readonly string[];
}>;

function round(value: number, digits = 6) {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

function timestamp(now: number) {
  if (!Number.isSafeInteger(now) || now < 0 || now > 8_640_000_000_000_000)
    throw new RangeError("A valid demo market timestamp is required.");
  return now;
}

function freezeToken(token: Token): Token {
  if (Object.isFrozen(token)) return token;
  const preview = token.marketPreview;
  return Object.freeze({
    ...token,
    ...(preview
      ? {
          marketPreview: Object.freeze({
            ...preview,
            movement: Object.freeze(
              preview.movement.map((point) => Object.freeze({ ...point })),
            ),
          }),
        }
      : {}),
  });
}

function snapshot(value: MarketSnapshot): MarketSnapshot {
  return Object.freeze({
    ...value,
    tokens: Object.freeze(value.tokens.map(freezeToken)),
    activity: Object.freeze(
      value.activity.map((activity) =>
        Object.isFrozen(activity) ? activity : Object.freeze({ ...activity }),
      ),
    ),
    volumeHistory: Object.freeze(
      Object.fromEntries(
        Object.entries(value.volumeHistory).map(([key, volumes]) => [
          key,
          Object.freeze(volumes.map((volume) => Object.freeze({ ...volume }))),
        ]),
      ),
    ),
    pools: Object.freeze(
      Object.fromEntries(
        Object.entries(value.pools).map(([key, pool]) => [
          key,
          Object.freeze(pool),
        ]),
      ),
    ),
    holderLedgers: Object.freeze({ ...value.holderLedgers }),
  });
}

/** Opening prices remain unchanged until a personal or scheduled market trade. */
export function createMarketSnapshot(): MarketSnapshot {
  const pools = Object.fromEntries(
    Tokens.map((token) => [
      tokenChainKey(token),
      createMarketPool(token.marketCap, token.bonded),
    ]),
  );
  return snapshot({
    tokens: Tokens.map((token) => ({ ...token })),
    activity: [],
    tick: 0,
    sequence: 0,
    revision: 0,
    generation: 0,
    volumeHistory: {},
    pools,
    positions: {},
    personalTrades: [],
    observations: {},
    settledPersonalIds: [],
    holderLedgers: Object.fromEntries(
      Tokens.map((token) => [
        tokenChainKey(token),
        createDemoHolderLedger(
          token,
          pools[tokenChainKey(token)],
        ) as DemoHolderSnapshot,
      ]),
    ),
  });
}

export function initialPreview(token: Token, cap: number): TokenMarketPreview {
  // Always ask the fixture helpers for their original source, never projections.
  const fixture = { id: token.id, chain: token.chain };
  const metrics = tokenDemoMetrics(fixture);
  const history = sampleTokenMovement(fixture) ?? [
    { step: baselineStep, movement: cap },
  ];

  const latest = history[history.length - 1].movement;
  const movement = history.map((point) => ({
    step: point.step,
    movement: latest > 0 ? round((point.movement / latest) * cap) : 0,
  }));
  const scale = cap / token.marketCap;
  return {
    chain: getTokenChain(token),
    movement,
    athMarketCap: Math.max(
      (metrics.athMarketCap ?? token.marketCap) * scale,
      cap,
      ...movement.map((point) => point.movement),
    ),
    ageSeconds: metrics.ageSeconds ?? 0,
    transactions: metrics.transactions ?? 0,
    volume24h: round((metrics.volume24h ?? 0) * scale, 2),
  };
}

export function initialVolume(
  preview: TokenMarketPreview,
): readonly MarketVolume[] {
  // Divide a fixture's existing rolling-day notional across its 24 sample hours.
  const cents = BigInt(Math.round(preview.volume24h * 100));
  return Array.from({ length: 24 }, (_, index) => {
    const amount =
      cents / BigInt(24) +
      (BigInt(index) < cents % BigInt(24) ? BigInt(1) : BigInt(0));
    return {
      step: index + 1,
      usd: Number(amount) / 100,
      cents: String(amount),
    };
  });
}

function insertMarketToken(
  current: MarketSnapshot,
  now = Date.now(),
  requestedChain?: TokenChain,
): MarketSnapshot {
  timestamp(now);
  const sequence = current.sequence + 1;
  const chain =
    requestedChain ?? TOKEN_CHAIN_IDS[(sequence - 1) % TOKEN_CHAIN_IDS.length];
  if (!TOKEN_CHAIN_IDS.includes(chain))
    throw new RangeError("Choose a supported demo market chain.");
  const fixtures = Tokens.filter((token) => getTokenChain(token) === chain);
  const fixture =
    fixtures[
      Math.floor((sequence - 1) / TOKEN_CHAIN_IDS.length) % fixtures.length
    ];

  const { name, symbol, image } =
    MARKET_TOKEN_CATALOG[(sequence - 1) % MARKET_TOKEN_CATALOG.length];
  const marketCap = 5_000 + ((sequence * 325) % 45_000);
  const token: Token = {
    id: `demo-market-${sequence}`,
    chain,
    name,
    symbol,
    image,
    marketCap,
    bonded: 0,
    verified: false,
    description: "A little cosmic chaos with a very loyal crew.",
    owner: fixture.owner,
    createdAt: new Date(now).toISOString(),
    marketPreview: {
      chain,
      movement: [{ step: baselineStep + current.tick, movement: marketCap }],
      athMarketCap: marketCap,
      ageSeconds: 0,
      transactions: 0,
      volume24h: 0,
    },
  };
  const existingArrivals = current.tokens.filter((record) =>
    record.id.startsWith("demo-market-"),
  );
  const base = current.tokens.filter(
    (record) => !record.id.startsWith("demo-market-"),
  );
  const tokens = [
    token,
    ...existingArrivals.slice(0, MARKET_MAX_ARRIVALS - 1),
    ...base,
  ];

  const retained = new Set(tokens.map(tokenChainKey));
  const arrival: MarketLaunchActivity = {
    kind: "launch",
    id: `demo-arrival-${current.revision}-${sequence}`,
    tokenId: token.id,
    tokenName: token.name,
    symbol: token.symbol,
    image: token.image,
    chain,
    createdAt: now,
  };
  const arrivalPool = createMarketPool(marketCap, 0);
  const arrivalLedger = createDemoHolderLedger(token, arrivalPool);
  if (!arrivalLedger)
    throw new Error("The public arrival holder seed is invalid.");
  return snapshot({
    ...current,
    tokens,
    sequence,
    activity: [
      arrival,
      ...current.activity.filter((event) =>
        retained.has(tokenChainKey({ id: event.tokenId, chain: event.chain })),
      ),
    ].slice(0, MARKET_MAX_ACTIVITY),
    volumeHistory: Object.fromEntries(
      Object.entries(current.volumeHistory).filter(([key]) =>
        retained.has(key),
      ),
    ),
    pools: Object.fromEntries([
      ...Object.entries(current.pools).filter(([key]) => retained.has(key)),
      [tokenChainKey(token), arrivalPool],
    ]),
    holderLedgers: Object.fromEntries([
      ...Object.entries(current.holderLedgers).filter(([key]) =>
        retained.has(key),
      ),
      [tokenChainKey(token), arrivalLedger],
    ]),
  });
}

/** A public sample arrival never calls the trusted user-launch registration. */
export function addMarketToken(
  current: MarketSnapshot,
  now = Date.now(),
  chain?: TokenChain,
): MarketSnapshot {
  return insertMarketToken(
    { ...current, revision: current.revision + 1 },
    now,
    chain,
  );
}

/** Accelerated day metrics use illustrative hours; chart observations use event time. */
export function tickMarket(
  current: MarketSnapshot,
  now = Date.now(),
): MarketSnapshot {
  timestamp(now);
  const tick = current.tick + 1;
  const step = baselineStep + tick;
  const groups = TOKEN_CHAIN_IDS.map((chain) =>
    current.tokens.filter((token) => getTokenChain(token) === chain),
  );
  const rotation = Array.from(
    { length: Math.max(...groups.map((group) => group.length)) },
    (_, index) =>
      groups.flatMap((group) => (group[index] ? [group[index]] : [])),
  ).flat();
  const previousIndex = rotation.findIndex(
    (record) => tokenChainKey(record) === current.rotationTokenKey,
  );
  if (!rotation.length) return current;
  // Give the oldest young arrival up to a day's observed trades, then keep
  // three/four regular slots advancing through both chains. No backfilled data.
  const recentArrival = [...current.tokens]
    .reverse()
    .find(
      (record) =>
        record.id.startsWith("demo-market-") &&
        (current.pools[tokenChainKey(record)]?.trades ?? 0) < 24 &&
        (record.marketPreview?.ageSeconds ?? 0) < 24 * 3_600,
    );
  const targets: Token[] = recentArrival ? [recentArrival] : [];
  let cursor = previousIndex;
  let rotationTarget: Token | undefined;
  for (
    let count = 0;
    targets.length < MARKET_TRADES_PER_TICK && count < rotation.length;
    count++
  ) {
    cursor = (cursor + 1) % rotation.length;
    const candidate = rotation[cursor];
    if (
      targets.some(
        (target) => tokenChainKey(target) === tokenChainKey(candidate),
      )
    )
      continue;
    targets.push(candidate);
    rotationTarget = candidate;
  }
  const pools = { ...current.pools };
  const observations = { ...current.observations };
  const holderLedgers = { ...current.holderLedgers };
  const events: MarketTradeActivity[] = [];
  const changes = new Map<string, ReturnType<typeof tradeMarketPool>>();
  for (const [index, target] of targets.entries()) {
    const chain = getTokenChain(target);
    if (!chain) continue;
    const key = tokenChainKey(target);
    const ledger = holderLedgers[key];
    if (!ledger) throw new Error("The public market holder ledger is missing.");
    const seller = demoHolderSeller(ledger, target.owner);
    const trade = tradeMarketPool(
      pools[key] ?? createMarketPool(target.marketCap, target.bonded),
      key,
      chain,
      bridgeAmountToUnits(seller?.quantity ?? "0", 18),
    );
    const actorAddress =
      trade.side === "sell" && seller
        ? seller.address
        : demoHolderBuyerAddress(
            ledger,
            marketSeed(key) + (pools[key]?.trades ?? 0) * 7,
          );
    const eventId = `demo-activity-${current.revision}-${tick}-${index}`;
    holderLedgers[key] = applyDemoHolderTrade(ledger, {
      id: `${eventId}:transfer`,
      side: trade.side,
      actorAddress,
      quantity: trade.amount,
      step,
      createdAt: now,
      pool: trade.pool,
    });
    pools[key] = trade.pool;
    changes.set(key, trade);
    observations[key] = appendMarketObservation(
      current.observations[key],
      target,
      now,
      eventId,
      trade.marketCap,
    );
    events.push({
      kind: "trade",
      id: eventId,
      tokenId: target.id,
      tokenName: target.name,
      symbol: target.symbol,
      image: target.image,
      chain,
      side: trade.side,
      amount: trade.amount,
      paymentAmount: trade.paymentAmount,
      paymentSymbol: TOKEN_CHAINS[chain].paymentSymbol,
      volumeUsd: trade.volumeUsd,
      actorAddress,
      createdAt: now,
    });
  }
  const volumeHistory: Record<string, readonly MarketVolume[]> = {};
  const tokens = current.tokens.map((token) => {
    const key = tokenChainKey(token);
    const baselineCap = marketPoolCap(
      current.pools[key] ?? createMarketPool(token.marketCap, token.bonded),
    );
    const previous = token.marketPreview ?? initialPreview(token, baselineCap);
    const trade = changes.get(key);
    const cap = trade?.marketCap ?? baselineCap;
    const volumes = [
      ...(current.volumeHistory[key] ??
        (token.marketPreview ? [] : initialVolume(previous))),
      {
        step,
        usd: trade?.volumeUsd ?? 0,
        cents: String(trade?.volumeCents ?? BigInt(0)),
      },
    ].filter((volume) => volume.step > step - 24);
    volumeHistory[key] = volumes;
    return {
      ...token,
      marketCap: cap,
      bonded: trade?.bonded ?? token.bonded,
      marketPreview: {
        chain: getTokenChain(token),
        movement: [...previous.movement, { step, movement: cap }].slice(
          -historyLength,
        ),
        athMarketCap: Math.max(previous.athMarketCap, cap),
        ageSeconds: previous.ageSeconds + 3_600,
        transactions: previous.transactions + (trade ? 1 : 0),
        volume24h:
          Number(
            volumes.reduce(
              (total, volume) => total + BigInt(volume.cents),
              BigInt(0),
            ),
          ) / 100,
      },
    };
  });
  const next = snapshot({
    ...current,
    tick,
    revision: current.revision + 1,
    tokens,
    activity: [...events, ...current.activity].slice(0, MARKET_MAX_ACTIVITY),
    lastTokenId: targets[0]?.id,
    lastTokenKey: targets[0] ? tokenChainKey(targets[0]) : undefined,
    rotationTokenId: rotationTarget?.id ?? current.rotationTokenId,
    rotationTokenKey: rotationTarget
      ? tokenChainKey(rotationTarget)
      : current.rotationTokenKey,
    volumeHistory,
    pools,
    holderLedgers,
    observations,
  });
  return tick % 6 === 0 ? insertMarketToken(next, now) : next;
}

export function resetMarket(current: MarketSnapshot): MarketSnapshot {
  return snapshot({
    ...createMarketSnapshot(),
    revision: current.revision + 1,
    generation: current.generation + 1,
  });
}
