import { Tokens } from "../constants/index.ts";
import type { Token } from "../constants/types.ts";
import {
  createMarketSnapshot,
  type MarketSnapshot,
} from "../features/demo/market-demo.ts";
import {
  createMarketPool,
  MARKET_PAYMENT_USD,
  marketPoolBonded,
} from "../features/demo/market-economics-demo.ts";
import {
  initializeMarketObservations,
  personalPositionKey,
  settlePersonalMarketTrade,
} from "../features/demo/personal-market-demo.ts";
import { bridgeAmountFromUnits, bridgeAmountToUnits } from "./bridge-amount.ts";
import {
  poolPriceUsdExact,
  poolRaisedUnits,
  poolUsdUnits,
} from "./demo-pool-swap.ts";
import { isDemoWalletAccount } from "./demo-wallet-identities.ts";
import { generateWalletAvatar } from "./generate-avatar.ts";
import { getTokenChain } from "./token-chains.ts";
import { createDemoHolderLedger } from "./token-holder-ledger.ts";
import { createTokenPositionSession } from "./token-position-demo.ts";
import {
  createDemoTradeQuote,
  type DemoTradeQuote,
  demoTradeQuoteProblem,
} from "./trade-demo.ts";

export const LAUNCHPAD_BONDING_DEMO_TOKEN_KEY = "assetchain:1";
export const LAUNCHPAD_BONDING_SWAP_TOKEN_ID = "assetchain:dfk";
const scale = BigInt(10) ** BigInt(18);
const maxOrders = 120;
export type LaunchpadBondingOrder = Readonly<{
  account: string;
  direction: "buy" | "sell";
  amount: string;
  createdAt: number;
  confirmedAt: number;
}>;
/** A bounded replay journal, never an imported wallet balance or real migration proof. */
export type LaunchpadBondingJournal = Readonly<{
  version: 1;
  source: "demo";
  id: string;
  generation: number;
  startedAt: number;
  account: string;
  orders: readonly LaunchpadBondingOrder[];
}>;
export type LaunchpadDexMigration = Readonly<{
  source: "demo";
  id: string;
  generation: number;
  revision: number;
  tokenId: "1";
  swapTokenId: "assetchain:dfk";
  chain: "assetchain";
  paymentTokenId: "assetchain:rwa";
  priceUsd: string;
  /** Same demo xRWA denomination and $0.25 rate as the launchpad model. */
  paymentPriceUsd: "0.25";
  tokenReserve: string;
  paymentReserve: string;
  completedAt: number;
  accountBalances: Readonly<
    Record<string, Readonly<{ token: string; payment: string }>>
  >;
}>;
export type LaunchpadBondingReplay = Readonly<{
  journal: LaunchpadBondingJournal;
  snapshot: MarketSnapshot;
  migration?: LaunchpadDexMigration;
}>;

function timestamp(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value > 0 &&
    value < 8_640_000_000_000_000
  );
}

/** The known token starts at 99.5%; the existing exact curve still settles every purchase. */
export function prepareLaunchpadBondingDemo(
  account: string,
  now: number,
  generation: number,
): LaunchpadBondingReplay {
  if (
    !isDemoWalletAccount(account) ||
    !timestamp(now) ||
    !Number.isSafeInteger(generation) ||
    generation < 1
  )
    throw new Error(
      "Choose a connected demo account before preparing the bonding flow.",
    );
  return replayLaunchpadBondingDemo(
    Object.freeze({
      version: 1,
      source: "demo",
      id: `bonding:${generation}:${now}`,
      generation,
      startedAt: now,
      account: account.toLowerCase(),
      orders: Object.freeze([]),
    }),
  );
}

export function curveCompletionAmount(
  pool: MarketSnapshot["pools"][string],
): string | undefined {
  if (pool.completed) return;
  const remaining =
    BigInt(pool.goalCents) * (scale / BigInt(100)) - poolRaisedUnits(pool);
  const rate = bridgeAmountToUnits(MARKET_PAYMENT_USD.assetchain, 18) as bigint;
  if (remaining <= BigInt(0)) return;
  const netPayment = (remaining * scale + rate - BigInt(1)) / rate;
  // Existing 1% demo transaction fee rounds upward, so net input is conservative.
  return bridgeAmountFromUnits(
    (netPayment * BigInt(100) + BigInt(98)) / BigInt(99),
    18,
  );
}

function replayLaunchpadBondingDemo(
  journal: LaunchpadBondingJournal,
): LaunchpadBondingReplay {
  const base = createMarketSnapshot();
  const fixture = Tokens.find(
    (token) => token.id === "1" && getTokenChain(token) === "assetchain",
  );
  if (!fixture) throw new Error("The bonding demo token is unavailable.");
  const token: Token = Object.freeze({ ...fixture, bonded: 99.5 });
  const pool = createMarketPool(token.marketCap, 99.5);
  const ledger = createDemoHolderLedger(token, pool);
  if (!ledger) throw new Error("The bonding demo inventory is unavailable.");
  let snapshot: MarketSnapshot = initializeMarketObservations(
    Object.freeze({
      ...base,
      generation: journal.generation,
      tokens: Object.freeze(
        base.tokens.map((record) =>
          record.id === token.id && record.chain === token.chain
            ? token
            : record,
        ),
      ),
      pools: Object.freeze({
        ...base.pools,
        [LAUNCHPAD_BONDING_DEMO_TOKEN_KEY]: pool,
      }),
      holderLedgers: Object.freeze({
        ...base.holderLedgers,
        [LAUNCHPAD_BONDING_DEMO_TOKEN_KEY]: ledger,
      }),
    }),
    journal.startedAt,
  );
  let completedAt: number | undefined;
  for (const order of journal.orders) {
    const currentPool = snapshot.pools[LAUNCHPAD_BONDING_DEMO_TOKEN_KEY];
    if (currentPool.completed)
      throw new Error("This bonded token now trades on Swap.");
    const currentToken = snapshot.tokens.find(
      (record) => record.id === "1" && getTokenChain(record) === "assetchain",
    ) as typeof token;
    const position =
      snapshot.positions[
        personalPositionKey(order.account, LAUNCHPAD_BONDING_DEMO_TOKEN_KEY)
      ] ??
      createTokenPositionSession({
        account: order.account,
        source: "demo",
        token: currentToken,
        tokens: snapshot.tokens,
        quantity:
          snapshot.holderLedgers[LAUNCHPAD_BONDING_DEMO_TOKEN_KEY].nodes.find(
            (row) => row.address === order.account,
          )?.quantity ?? "0",
      });
    if (!position) throw new Error("The bonding demo account is unavailable.");
    const quote = createDemoTradeQuote(
      {
        account: order.account,
        network: "assetchain",
        tokenId: "1",
        symbol: token.symbol,
        direction: order.direction,
        amount: order.amount,
        balances: position.balances,
        priceUsd: poolPriceUsdExact(currentPool),
        pool: currentPool,
        marketGeneration: journal.generation,
      },
      order.createdAt,
    );
    const next = settlePersonalMarketTrade(
      snapshot,
      quote,
      position,
      generateWalletAvatar(order.account),
      order.confirmedAt,
    ).snapshot;
    if (
      !currentPool.completed &&
      next.pools[LAUNCHPAD_BONDING_DEMO_TOKEN_KEY].completed
    )
      completedAt = order.confirmedAt;
    snapshot = next;
  }
  const settled = snapshot.pools[LAUNCHPAD_BONDING_DEMO_TOKEN_KEY];
  const migration =
    completedAt === undefined || !settled.completed
      ? undefined
      : Object.freeze({
          source: "demo" as const,
          id: `${journal.id}:migration`,
          generation: journal.generation,
          revision: journal.orders.length,
          tokenId: "1" as const,
          swapTokenId: LAUNCHPAD_BONDING_SWAP_TOKEN_ID,
          chain: "assetchain" as const,
          paymentTokenId: "assetchain:rwa" as const,
          priceUsd: poolPriceUsdExact(settled),
          paymentPriceUsd: "0.25" as const,
          tokenReserve: bridgeAmountFromUnits(
            BigInt(settled.tokenReserveUnits),
            18,
          ),
          paymentReserve: bridgeAmountFromUnits(
            poolUsdUnits(settled) * BigInt(4),
            18,
          ),
          completedAt,
          accountBalances: Object.freeze(
            Object.fromEntries(
              Object.values(snapshot.positions).map((position) => [
                position.account.toLowerCase(),
                position.balances,
              ]),
            ),
          ),
        });
  return Object.freeze({ journal, snapshot, migration });
}

/** Rebuild quotes, holdings and pool changes from known commands; never trust persisted balances. */
export function parseLaunchpadBondingDemo(
  raw: string | null,
): LaunchpadBondingReplay | undefined {
  if (!raw || raw.length > 80_000) return;
  try {
    const value = JSON.parse(raw);
    if (
      value?.version !== 1 ||
      value.source !== "demo" ||
      !isDemoWalletAccount(value.account) ||
      !timestamp(value.startedAt) ||
      !Number.isSafeInteger(value.generation) ||
      value.generation < 1 ||
      typeof value.id !== "string" ||
      value.id !== `bonding:${value.generation}:${value.startedAt}` ||
      !Array.isArray(value.orders) ||
      value.orders.length > maxOrders
    )
      return;
    let previous = value.startedAt;
    const orders: LaunchpadBondingOrder[] = [];
    for (const order of value.orders) {
      if (
        !isDemoWalletAccount(order?.account) ||
        (order.direction !== "buy" && order.direction !== "sell") ||
        typeof order.amount !== "string" ||
        order.amount.length > 80 ||
        !bridgeAmountToUnits(order.amount, 18) ||
        !timestamp(order.createdAt) ||
        order.createdAt <= previous ||
        !timestamp(order.confirmedAt) ||
        order.confirmedAt < order.createdAt
      )
        return;
      previous = order.confirmedAt;
      orders.push(
        Object.freeze({
          account: order.account.toLowerCase(),
          direction: order.direction,
          amount: order.amount,
          createdAt: order.createdAt,
          confirmedAt: order.confirmedAt,
        }),
      );
    }
    return replayLaunchpadBondingDemo(
      Object.freeze({
        version: 1,
        source: "demo",
        id: value.id,
        generation: value.generation,
        startedAt: value.startedAt,
        account: value.account.toLowerCase(),
        orders: Object.freeze(orders),
      }),
    );
  } catch {
    return;
  }
}

export function appendLaunchpadBondingTrade(
  current: LaunchpadBondingReplay,
  quote: DemoTradeQuote,
  confirmedAt = quote.createdAt,
): LaunchpadBondingReplay {
  if (
    current.migration ||
    quote.tokenId !== "1" ||
    quote.network !== "assetchain" ||
    quote.marketGeneration !== current.journal.generation ||
    current.journal.orders.length >= maxOrders
  )
    throw new Error("Reset the bonding demo before starting another session.");
  const token = current.snapshot.tokens.find(
    (record) => record.id === "1" && getTokenChain(record) === "assetchain",
  );
  const position =
    current.snapshot.positions[
      personalPositionKey(quote.account, LAUNCHPAD_BONDING_DEMO_TOKEN_KEY)
    ] ??
    (token &&
      createTokenPositionSession({
        account: quote.account,
        source: "demo",
        token,
        tokens: current.snapshot.tokens,
        quantity:
          current.snapshot.holderLedgers[
            LAUNCHPAD_BONDING_DEMO_TOKEN_KEY
          ].nodes.find((row) => row.address === quote.account.toLowerCase())
            ?.quantity ?? "0",
      }));
  const pool = current.snapshot.pools[LAUNCHPAD_BONDING_DEMO_TOKEN_KEY];
  if (
    !token ||
    !position ||
    demoTradeQuoteProblem(
      quote,
      {
        ...quote,
        symbol: token.symbol,
        balances: position.balances,
        pool,
        priceUsd: poolPriceUsdExact(pool),
      },
      quote.createdAt,
    )
  )
    throw new Error("The bonding demo changed. Review the trade again.");
  const order = Object.freeze({
    account: quote.account.toLowerCase(),
    direction: quote.direction,
    amount: quote.amount,
    createdAt: quote.createdAt,
    confirmedAt,
  });
  const journal = Object.freeze({
    ...current.journal,
    account: order.account,
    orders: Object.freeze([...current.journal.orders, order]),
  });
  const replay = parseLaunchpadBondingDemo(JSON.stringify(journal));
  if (
    !replay ||
    marketPoolBonded(replay.snapshot.pools[LAUNCHPAD_BONDING_DEMO_TOKEN_KEY]) <
      0
  )
    throw new Error("The bonding demo changed. Review the trade again.");
  return replay;
}
