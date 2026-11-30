import type { Token } from "../../constants/types.ts";
import { bridgeAmountToUnits } from "../../lib/bridge-amount.ts";
import { poolPriceUsdExact, swapDemoPool } from "../../lib/demo-pool-swap.ts";
import { isDemoWalletAccount } from "../../lib/demo-wallet-identities.ts";
import { tokenChainKey } from "../../lib/token-chains.ts";
import type {
  TokenChartObservation,
  TokenChartTrade,
} from "../../lib/token-chart-observations.ts";
import { applyDemoHolderTrade } from "../../lib/token-holder-ledger.ts";
import {
  settleTokenPositionTrade,
  type TokenPositionSession,
  tokenPositionTradeKey,
} from "../../lib/token-position-demo.ts";
import {
  createDemoTradeQuote,
  type DemoTradeQuote,
  demoTradeQuoteProblem,
} from "../../lib/trade-demo.ts";
import {
  initialPreview,
  initialVolume,
  MARKET_MAX_ACTIVITY,
  type MarketSnapshot,
} from "./market-demo.ts";
import {
  MARKET_TOKEN_SUPPLY,
  marketPoolBonded,
  marketPoolCap,
} from "./market-economics-demo.ts";

export const personalPositionKey = (account: string, tokenKey: string) =>
  `${account.toLowerCase()}:${tokenKey}`;

export function initializeMarketObservations(
  current: MarketSnapshot,
  now: number,
): MarketSnapshot {
  return Object.freeze({
    ...current,
    observations: Object.freeze(
      Object.fromEntries(
        current.tokens.map((token) => {
          const key = tokenChainKey(token);
          return [
            key,
            current.observations[key] ??
              appendMarketObservation(
                undefined,
                token,
                now,
                `${key}:opening-current`,
                token.marketCap,
              ),
          ];
        }),
      ),
    ),
  });
}

/** Only known hourly fixture marks precede the first timed observation. No minute backfill. */
export function appendMarketObservation(
  current: readonly TokenChartObservation[] | undefined,
  token: Token,
  now: number,
  id: string,
  cap: number,
): readonly TokenChartObservation[] {
  const preview = token.marketPreview ?? initialPreview(token, token.marketCap);
  const lastStep = preview.movement.at(-1)?.step ?? 24;
  const opening =
    current ??
    preview.movement.map((point, index) =>
      Object.freeze({
        id: `${tokenChainKey(token)}:opening:${index}`,
        createdAt: Math.max(0, now - 1 - (lastStep - point.step) * 3_600_000),
        marketCap: point.movement,
        priceUsd: point.movement / Number(MARKET_TOKEN_SUPPLY),
      }),
    );
  return Object.freeze(
    [
      ...opening,
      Object.freeze({
        id,
        createdAt: now,
        marketCap: cap,
        priceUsd: cap / Number(MARKET_TOKEN_SUPPLY),
      }),
    ].slice(-4096),
  );
}

/** Prepare every fallible calculation before either public or private state is committed. */
export function settlePersonalMarketTrade(
  current: MarketSnapshot,
  reviewed: DemoTradeQuote,
  position: TokenPositionSession,
  avatarSrc: string,
  now: number,
) {
  const key = tokenChainKey({ id: reviewed.tokenId, chain: reviewed.network });
  const token = current.tokens.find((record) => tokenChainKey(record) === key);
  const pool = current.pools[key];
  const ledger = current.holderLedgers[key];
  const id = tokenPositionTradeKey(reviewed);
  const positionKey = personalPositionKey(reviewed.account, key);
  const stored = current.positions[positionKey];
  if (
    !token ||
    !pool ||
    !ledger ||
    !reviewed.pool ||
    reviewed.marketGeneration !== current.generation ||
    !isDemoWalletAccount(reviewed.account) ||
    !avatarSrc ||
    demoTradeQuoteProblem(reviewed, reviewed, now) ||
    current.settledPersonalIds.includes(id) ||
    (stored && stored !== position)
  )
    throw new Error("This trade context changed. Refresh the quote.");
  if (
    position.balances.token !==
    (ledger.nodes.find((row) => row.address === reviewed.account.toLowerCase())
      ?.quantity ?? "0")
  )
    throw new Error("The wallet inventory does not match the market ledger.");
  const fill = swapDemoPool(
    pool,
    reviewed.network,
    reviewed.direction,
    reviewed.amount,
  );
  const received = bridgeAmountToUnits(fill.receiveAmount, 18) as bigint;
  const minimum = bridgeAmountToUnits(reviewed.minimumReceived, 18) as bigint;
  if (received < minimum)
    throw new Error(
      "The price moved beyond your minimum received amount. Refresh the quote.",
    );
  const executed = createDemoTradeQuote(
    { ...reviewed, pool, priceUsd: poolPriceUsdExact(pool) },
    reviewed.createdAt,
  );
  const nextPosition = settleTokenPositionTrade(position, executed);
  const quantity =
    reviewed.direction === "buy" ? fill.receiveAmount : reviewed.amount;
  const nextLedger = applyDemoHolderTrade(ledger, {
    id: `${id}:personal`,
    side: reviewed.direction,
    actorAddress: reviewed.account,
    quantity,
    step: 24 + current.tick,
    createdAt: now,
    pool: fill.pool,
  });
  const cap = marketPoolCap(fill.pool);
  const preview = token.marketPreview ?? initialPreview(token, token.marketCap);
  const movement = [...preview.movement];
  const last = movement.at(-1);
  if (last) movement[movement.length - 1] = { ...last, movement: cap };
  const trade: TokenChartTrade = Object.freeze({
    id,
    tokenKey: key,
    createdAt: now,
    side: reviewed.direction,
    priceUsd: Number(fill.priceUsdExact),
    avatarSrc,
    account: reviewed.account,
    quantity,
  });
  const event = Object.freeze({
    kind: "trade" as const,
    id,
    tokenId: token.id,
    tokenName: token.name,
    symbol: token.symbol,
    image: token.image,
    chain: reviewed.network,
    createdAt: now,
    side: reviewed.direction,
    amount: quantity,
    paymentAmount:
      reviewed.direction === "buy" ? reviewed.amount : fill.receiveAmount,
    paymentSymbol: reviewed.paymentSymbol,
    volumeUsd: Number(fill.volumeUsdExact),
    actorAddress: reviewed.account,
  });
  const next: MarketSnapshot = Object.freeze({
    ...current,
    revision: current.revision + 1,
    tokens: Object.freeze(
      current.tokens.map((record) =>
        record === token
          ? Object.freeze({
              ...token,
              marketCap: cap,
              bonded: marketPoolBonded(fill.pool),
              marketPreview: Object.freeze({
                ...preview,
                movement: Object.freeze(movement),
                athMarketCap: Math.max(preview.athMarketCap, cap),
                transactions: preview.transactions + 1,
                volume24h: preview.volume24h + Number(fill.volumeUsdExact),
              }),
            })
          : record,
      ),
    ),
    pools: Object.freeze({ ...current.pools, [key]: fill.pool }),
    holderLedgers: Object.freeze({
      ...current.holderLedgers,
      [key]: nextLedger,
    }),
    positions: Object.freeze({
      ...current.positions,
      [positionKey]: nextPosition,
    }),
    personalTrades: Object.freeze([...current.personalTrades, trade]),
    observations: Object.freeze({
      ...current.observations,
      [key]: appendMarketObservation(
        current.observations[key],
        token,
        now,
        id,
        cap,
      ),
    }),
    settledPersonalIds: Object.freeze([...current.settledPersonalIds, id]),
    volumeHistory: Object.freeze({
      ...current.volumeHistory,
      [key]: Object.freeze([
        ...(current.volumeHistory[key] ?? initialVolume(preview)),
        {
          step: 24 + current.tick,
          usd: Number(fill.volumeUsdExact),
          cents: String(
            (bridgeAmountToUnits(fill.volumeUsdExact, 18) as bigint) /
              BigInt(10_000_000_000_000_000),
          ),
        },
      ]),
    }),
    activity: Object.freeze(
      [event, ...current.activity].slice(0, MARKET_MAX_ACTIVITY),
    ),
  });
  return Object.freeze({
    snapshot: next,
    quote: executed,
    position: nextPosition,
    trade,
  });
}
