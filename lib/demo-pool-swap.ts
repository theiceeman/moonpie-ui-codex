import type { TokenChain } from "../constants/types.ts";
import {
  MARKET_PAYMENT_USD,
  MARKET_SUPPLY_UNITS,
  type MarketPool,
} from "../features/demo/market-economics-demo.ts";
import { bridgeAmountFromUnits, bridgeAmountToUnits } from "./bridge-amount.ts";

const scale = BigInt(10) ** BigInt(18);
const centsScale = scale / BigInt(100);
const bps = BigInt(10_000);
const feeBps = BigInt(100);
const ceil = (value: bigint, divisor: bigint) =>
  (value + divisor - BigInt(1)) / divisor;

export function poolUsdUnits(pool: MarketPool): bigint {
  return pool.usdReserveUnits === undefined
    ? BigInt(pool.usdReserveCents) * centsScale
    : BigInt(pool.usdReserveUnits);
}
export function poolRaisedUnits(pool: MarketPool): bigint {
  return pool.raisedUsdUnits === undefined
    ? BigInt(pool.raisedCents) * centsScale
    : BigInt(pool.raisedUsdUnits);
}
export function poolPriceUsdExact(pool: MarketPool): string {
  return bridgeAmountFromUnits(
    (poolUsdUnits(pool) * scale) / BigInt(pool.tokenReserveUnits),
    18,
  );
}
export function poolContextKey(pool: MarketPool): string {
  return JSON.stringify([
    String(poolUsdUnits(pool)),
    pool.tokenReserveUnits,
    String(poolRaisedUnits(pool)),
    pool.goalCents,
    pool.completed,
    pool.trades,
  ]);
}

export type DemoPoolFill = Readonly<{
  poolBefore: string;
  pool: MarketPool;
  direction: "buy" | "sell";
  amount: string;
  receiveAmount: string;
  fee: string;
  paymentAmount: string;
  volumeUsdExact: string;
  priceUsdExact: string;
}>;

/** Exact-input virtual-pool execution. Fee leaves the pool; conservative output rounding. */
export function swapDemoPool(
  pool: MarketPool,
  chain: TokenChain,
  direction: "buy" | "sell",
  amount: string,
): DemoPoolFill {
  const usd = poolUsdUnits(pool);
  const tokens = BigInt(pool.tokenReserveUnits);
  const raised = poolRaisedUnits(pool);
  const goal = BigInt(pool.goalCents) * centsScale;
  const input = bridgeAmountToUnits(amount, 18);
  const rate = bridgeAmountToUnits(MARKET_PAYMENT_USD[chain], 18);
  if (
    !input ||
    !rate ||
    usd <= BigInt(0) ||
    tokens <= BigInt(0) ||
    tokens > MARKET_SUPPLY_UNITS ||
    raised < BigInt(0) ||
    goal <= BigInt(0)
  )
    throw new Error("The sample pool or amount is invalid.");
  let nextUsd: bigint;
  let nextTokens: bigint;
  let fee: bigint;
  let receive: bigint;
  let payment: bigint;
  let notional: bigint;
  let nextRaised: bigint;
  if (direction === "buy") {
    fee = ceil(input * feeBps, bps);
    const netUsd = ((input - fee) * rate) / scale;
    if (netUsd <= BigInt(0))
      throw new Error("This amount is too small to trade.");
    // Curve-completing orders are capped by an explicit new amount, never silently truncated.
    if (!pool.completed && netUsd > goal - raised)
      throw new Error(
        "This amount exceeds the remaining curve funding. Enter a smaller amount.",
      );
    nextUsd = usd + netUsd;
    nextTokens = ceil(usd * tokens, nextUsd);
    receive = tokens - nextTokens;
    payment = input;
    notional = (input * rate) / scale;
    nextRaised = raised + netUsd;
  } else if (direction === "sell") {
    nextTokens = tokens + input;
    if (nextTokens > MARKET_SUPPLY_UNITS)
      throw new Error("This sale exceeds the circulating token supply.");
    nextUsd = ceil(usd * tokens, nextTokens);
    const grossUsd = usd - nextUsd;
    if (!pool.completed && grossUsd > raised)
      throw new Error("This sale exceeds the curve's funded reserve.");
    const grossPayment = (grossUsd * scale) / rate;
    fee = ceil(grossPayment * feeBps, bps);
    receive = grossPayment - fee;
    payment = receive;
    notional = grossUsd;
    nextRaised = raised > grossUsd ? raised - grossUsd : BigInt(0);
  } else throw new Error("Choose a supported trade direction.");
  if (receive <= BigInt(0) || nextTokens <= BigInt(0) || nextUsd <= BigInt(0))
    throw new Error("This amount is too small to trade.");
  const next = Object.freeze({
    ...pool,
    usdReserveCents: String(nextUsd / centsScale),
    usdReserveUnits: String(nextUsd),
    tokenReserveUnits: String(nextTokens),
    raisedCents: String(nextRaised / centsScale),
    raisedUsdUnits: String(nextRaised),
    completed: pool.completed || nextRaised >= goal,
    trades: pool.trades + 1,
  });
  return Object.freeze({
    poolBefore: poolContextKey(pool),
    pool: next,
    direction,
    amount,
    receiveAmount: bridgeAmountFromUnits(receive, 18),
    fee: bridgeAmountFromUnits(fee, 18),
    paymentAmount: bridgeAmountFromUnits(payment, 18),
    volumeUsdExact: bridgeAmountFromUnits(notional, 18),
    priceUsdExact: poolPriceUsdExact(next),
  });
}
