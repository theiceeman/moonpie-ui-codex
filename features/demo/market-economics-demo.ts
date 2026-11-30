import type { TokenChain } from "../../constants/types.ts";
import {
  bridgeAmountFromUnits,
  bridgeAmountToUnits,
} from "../../lib/bridge-amount.ts";

const zero = BigInt(0);
const one = BigInt(1);
const tokenScale = BigInt(10) ** BigInt(18);
/** Sample supply/reserves/rates only; none are quotes or real pool balances. */
export const MARKET_TOKEN_SUPPLY = "1000000000";
export const MARKET_SUPPLY_UNITS = BigInt(MARKET_TOKEN_SUPPLY) * tokenScale;
/** User-defined sample bonding target: $50,000, expressed in exact cents. */
export const MARKET_BONDING_GOAL_CENTS = BigInt(5_000_000);
export const MARKET_PAYMENT_USD = Object.freeze({
  assetchain: "0.25",
  bnb: "1",
});

export type MarketPool = Readonly<{
  usdReserveCents: string;
  /** Authoritative 18-decimal amounts; cents remain display projections. */
  usdReserveUnits?: string;
  tokenReserveUnits: string;
  raisedCents: string;
  raisedUsdUnits?: string;
  goalCents: string;
  completed: boolean;
  trades: number;
}>;

function ceilDivide(value: bigint, divisor: bigint) {
  return (value + divisor - one) / divisor;
}

function bound(value: bigint, minimum: bigint, maximum: bigint) {
  return value < minimum ? minimum : value > maximum ? maximum : value;
}

export function marketSeed(key: string) {
  let seed = 2_166_136_261;
  for (const character of key)
    seed = Math.imul(seed ^ character.charCodeAt(0), 16_777_619) >>> 0;
  return seed;
}

/** The opening pool and the visible catalog must agree, including tiny prices. */
export function marketBaselineCap(cap: number) {
  return Math.round(cap * 100) / 100;
}

export function createMarketPool(cap: number, bonded: number): MarketPool {
  const capCents = BigInt(Math.round(marketBaselineCap(cap) * 100));
  const completion = Math.min(100, Math.max(0, Math.floor(bonded * 10)) / 10);
  // A zero-funded launch starts with its entire unsold supply in the virtual
  // curve. Virtual USD depth preserves its starting price without claiming
  // actual deposits; only subsequently observed trades raise funding.
  const reserve =
    completion === 0
      ? capCents
      : bound(capCents / BigInt(40), one, BigInt(100_000_000));
  const goal = MARKET_BONDING_GOAL_CENTS;
  return Object.freeze({
    usdReserveCents: String(reserve),
    tokenReserveUnits: String((reserve * MARKET_SUPPLY_UNITS) / capCents),
    raisedCents: String(
      (goal * BigInt(Math.round(completion * 10))) / BigInt(1_000),
    ),
    goalCents: String(goal),
    completed: completion === 100,
    trades: 0,
  });
}

export function marketPoolCap(pool: MarketPool) {
  return Number(
    bridgeAmountFromUnits(
      ((pool.usdReserveUnits === undefined
        ? BigInt(pool.usdReserveCents) * (tokenScale / BigInt(100))
        : BigInt(pool.usdReserveUnits)) *
        MARKET_SUPPLY_UNITS) /
        BigInt(pool.tokenReserveUnits),
      18,
    ),
  );
}

export function marketPoolBonded(pool: MarketPool) {
  const cent = tokenScale / BigInt(100);
  const raised =
    pool.raisedUsdUnits === undefined
      ? BigInt(pool.raisedCents) * cent
      : BigInt(pool.raisedUsdUnits);
  const goal = BigInt(pool.goalCents) * cent;
  return pool.completed
    ? 100
    : Number((raised * BigInt(1_000_000)) / goal) / 10_000;
}

/** Exact integer reserves, conservative rounding, and no invented wallet settlement. */
export function tradeMarketPool(
  pool: MarketPool,
  key: string,
  chain: TokenChain,
  sellTokenLimitUnits?: bigint,
) {
  const cent = tokenScale / BigInt(100);
  const usd =
    pool.usdReserveUnits === undefined
      ? BigInt(pool.usdReserveCents) * cent
      : BigInt(pool.usdReserveUnits);
  const tokens = BigInt(pool.tokenReserveUnits);
  const raised =
    pool.raisedUsdUnits === undefined
      ? BigInt(pool.raisedCents) * cent
      : BigInt(pool.raisedUsdUnits);
  const goal = BigInt(pool.goalCents) * cent;
  const seed = marketSeed(key);
  const tradeNumber = pool.trades;
  if (sellTokenLimitUnits !== undefined && sellTokenLimitUnits < zero)
    throw new RangeError("A nonnegative public seller inventory is required.");
  // Some sample markets alternate/decline; incomplete positive-flow markets can
  // reach the goal. Completion latches, without claiming an on-chain migration.
  const bearish = seed % 5 === 0;
  const sell = pool.completed
    ? (tradeNumber + seed) % 4 < 2
    : bearish
      ? tradeNumber % 3 !== 0
      : tradeNumber % 4 === 2;
  let side: "buy" | "sell" = sell ? "sell" : "buy";
  const basisPoints = 175 + ((seed + tradeNumber * 83) % 251);
  let notional = bound(
    (usd * BigInt(basisPoints)) / BigInt(10_000),
    cent,
    BigInt(2_500_000) * cent,
  );
  if (side === "sell") {
    // Pre-completion sellers cannot withdraw more than observed/seeded raised
    // funds; reserve/token limits also prevent impossible negative inventories.
    const reserveLimit = usd / BigInt(20);
    const availableTokens =
      sellTokenLimitUnits === undefined ||
      tokens + sellTokenLimitUnits > MARKET_SUPPLY_UNITS
        ? MARKET_SUPPLY_UNITS
        : tokens + sellTokenLimitUnits;
    const supplyLimit = usd - ceilDivide(usd * tokens, availableTokens);
    notional = bound(
      notional,
      zero,
      reserveLimit < supplyLimit ? reserveLimit : supplyLimit,
    );
    if (!pool.completed && notional > raised) notional = raised;
    if (notional <= zero) side = "buy";
  }
  if (side === "buy") {
    notional = bound(
      // Positive-flow launches include larger funding orders; every dollar
      // enters the actual
      // virtual reserves, traded volume and net-funding ledger together.
      (usd *
        BigInt(!pool.completed && !bearish ? basisPoints * 10 : basisPoints)) /
        BigInt(10_000),
      cent,
      BigInt(2_500_000) * cent,
    );
    // The final curve order funds the remaining target; subsequent orders use
    // the completed-market path rather than overshooting the funding phase.
    if (!pool.completed && notional > goal - raised) notional = goal - raised;
  }
  // Automatic actors use cent-sized orders; personal orders retain all 18 decimals.
  if (notional >= cent) notional = (notional / cent) * cent;
  const nextUsd = side === "buy" ? usd + notional : usd - notional;
  const nextTokens = ceilDivide(usd * tokens, nextUsd);
  const quantity = side === "buy" ? tokens - nextTokens : nextTokens - tokens;
  const nextRaised =
    side === "buy"
      ? raised + notional
      : raised > notional
        ? raised - notional
        : zero;
  const next: MarketPool = Object.freeze({
    usdReserveCents: String(nextUsd / cent),
    usdReserveUnits: String(nextUsd),
    tokenReserveUnits: String(nextTokens),
    raisedCents: String(nextRaised / cent),
    raisedUsdUnits: String(nextRaised),
    goalCents: pool.goalCents,
    completed: pool.completed || nextRaised >= goal,
    trades: tradeNumber + 1,
  });
  // Explicit sample rates: one xRWA = $0.25; one USDT = $1. Never a live FX quote.
  const paymentRateCents = bridgeAmountToUnits(MARKET_PAYMENT_USD[chain], 2);
  if (!paymentRateCents)
    throw new RangeError("A positive sample payment rate is required.");
  const paymentUnits = ceilDivide(notional * BigInt(100), paymentRateCents);
  return Object.freeze({
    pool: next,
    side,
    amount: bridgeAmountFromUnits(quantity, 18),
    paymentAmount: bridgeAmountFromUnits(paymentUnits, 18),
    volumeCents: (notional + cent / BigInt(2)) / cent,
    volumeUsd: Number(notional) / Number(tokenScale),
    marketCap: marketPoolCap(next),
    bonded: marketPoolBonded(next),
  });
}
