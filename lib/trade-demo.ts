import type { Token, TokenChain } from "../constants/types.ts";
import {
  MARKET_PAYMENT_USD,
  MARKET_SUPPLY_UNITS,
  type MarketPool,
} from "../features/demo/market-economics-demo.ts";
import {
  bridgeAmountError,
  bridgeAmountFromUnits,
  bridgeAmountToUnits,
} from "./bridge-amount.ts";
import { poolContextKey, swapDemoPool } from "./demo-pool-swap.ts";
import {
  getTokenChain,
  TOKEN_CHAINS,
  type TokenPaymentSymbol,
} from "./token-chains.ts";

/** Known sample chains have isolated trade models, not live wallet execution. */
export function demoTradeConfiguredForToken(
  token: Pick<Token, "id" | "chain">,
): boolean {
  return getTokenChain(token) !== undefined;
}

export type TradeDirection = "buy" | "sell";
export type TradeBalances = { payment: string; token: string };
export type DemoTradeRequest = {
  account: string;
  network: TokenChain;
  tokenId: string;
  symbol: string;
  direction: TradeDirection;
  amount: string;
  balances: TradeBalances;
  /** Explicit sample USD price; optional only for the legacy Asset fixture. */
  priceUsd?: string;
  pool?: MarketPool;
  marketGeneration?: number;
};
export type DemoTradeQuote = DemoTradeRequest & {
  source: "demo";
  requestKey: string;
  receiveAmount: string;
  minimumReceived: string;
  fee: string;
  paymentSymbol: TokenPaymentSymbol;
  feeSymbol: TokenPaymentSymbol;
  createdAt: number;
  expiresAt: number;
};

// These are isolated UI fixtures, not decimals, prices or fees read from a chain.
export const DEMO_TRADE_DECIMALS = 18;
export const DEMO_TRADE_BALANCES: Readonly<TradeBalances> = {
  payment: "1250.420000000000000001",
  token: "50000.000000000000000001",
};
export const DEMO_TRADE_BALANCES_BY_CHAIN: Readonly<
  Record<TokenChain, Readonly<TradeBalances>>
> = Object.freeze({
  assetchain: DEMO_TRADE_BALANCES,
  bnb: Object.freeze({ ...DEMO_TRADE_BALANCES }),
});
export const DEMO_TRADE_QUOTE_TTL = 45_000;
const TOKEN_RATE = BigInt(1000);
const BPS = BigInt(10_000);
const FEE_BPS = BigInt(100);
export const DEMO_TRADE_SLIPPAGE_BPS = BigInt(100);

export function tradeRequestKey(request: DemoTradeRequest): string {
  return JSON.stringify([
    request.account,
    request.network,
    request.tokenId,
    request.symbol,
    request.direction,
    request.amount,
    request.balances.payment,
    request.balances.token,
    request.priceUsd ?? null,
    request.pool ? poolContextKey(request.pool) : null,
    request.marketGeneration ?? null,
  ]);
}

export function tradeAmountError(
  amount: string,
  balance: string,
): string | undefined {
  return bridgeAmountError(amount, balance, DEMO_TRADE_DECIMALS);
}

export function tradeBalancePercentage(
  balance: string,
  percent: number,
): string {
  const units = bridgeAmountToUnits(balance, DEMO_TRADE_DECIMALS);
  if (
    units === undefined ||
    !Number.isInteger(percent) ||
    percent < 0 ||
    percent > 100
  )
    throw new RangeError("Invalid trade balance percentage.");
  return bridgeAmountFromUnits(
    (units * BigInt(percent)) / BigInt(100),
    DEMO_TRADE_DECIMALS,
  );
}

export function createDemoTradeQuote(
  request: DemoTradeRequest,
  now: number,
): DemoTradeQuote {
  const tokenBalance = bridgeAmountToUnits(
    request.balances.token,
    DEMO_TRADE_DECIMALS,
  );
  if (
    !/^0x[\da-f]{40}$/i.test(request.account) ||
    (request.network !== "assetchain" && request.network !== "bnb") ||
    !request.tokenId ||
    !request.symbol ||
    !Number.isFinite(now) ||
    (request.direction !== "buy" && request.direction !== "sell") ||
    tradeAmountError(
      request.amount,
      request.direction === "buy"
        ? request.balances.payment
        : request.balances.token,
    ) ||
    bridgeAmountToUnits(request.balances.payment, DEMO_TRADE_DECIMALS) ===
      undefined ||
    tokenBalance === undefined
  )
    throw new Error("The trade amount or account is invalid.");

  const amount = bridgeAmountToUnits(request.amount, DEMO_TRADE_DECIMALS);
  if (amount === undefined) throw new Error("Invalid trade amount.");
  const price =
    request.priceUsd === undefined
      ? undefined
      : bridgeAmountToUnits(request.priceUsd, DEMO_TRADE_DECIMALS);
  const paymentPrice = bridgeAmountToUnits(
    MARKET_PAYMENT_USD[request.network],
    DEMO_TRADE_DECIMALS,
  );
  if (
    (request.priceUsd !== undefined && (!price || price <= BigInt(0))) ||
    (request.network === "bnb" && !price) ||
    !paymentPrice
  )
    throw new Error("The sample token price is invalid.");
  const gross =
    request.direction === "buy"
      ? amount
      : price
        ? (amount * price) / paymentPrice
        : amount / TOKEN_RATE;
  const fee = (gross * FEE_BPS + BPS - BigInt(1)) / BPS;
  const net = gross - fee;
  const receive =
    request.direction === "buy"
      ? price
        ? (net * paymentPrice) / price
        : net * TOKEN_RATE
      : net;
  const fill = request.pool
    ? swapDemoPool(
        request.pool,
        request.network,
        request.direction,
        request.amount,
      )
    : undefined;
  const actualReceive = fill
    ? (bridgeAmountToUnits(fill.receiveAmount, 18) as bigint)
    : receive;
  if (receive <= BigInt(0))
    throw new Error("This amount is too small to quote.");
  // Explicit prices use the shared sample supply; a fixed-price quote must
  // never create an inventory larger than the entire modelled token supply.
  if (
    price &&
    request.direction === "buy" &&
    tokenBalance + actualReceive > MARKET_SUPPLY_UNITS
  )
    throw new Error(
      "This amount exceeds the sample token supply. Enter a smaller amount.",
    );

  return Object.freeze({
    ...request,
    balances: Object.freeze({ ...request.balances }),
    ...(request.pool ? { pool: Object.freeze({ ...request.pool }) } : {}),
    source: "demo",
    requestKey: tradeRequestKey(request),
    receiveAmount:
      fill?.receiveAmount ??
      bridgeAmountFromUnits(receive, DEMO_TRADE_DECIMALS),
    minimumReceived: bridgeAmountFromUnits(
      (actualReceive * (BPS - DEMO_TRADE_SLIPPAGE_BPS)) / BPS,
      DEMO_TRADE_DECIMALS,
    ),
    fee: fill?.fee ?? bridgeAmountFromUnits(fee, DEMO_TRADE_DECIMALS),
    paymentSymbol: TOKEN_CHAINS[request.network].paymentSymbol,
    feeSymbol: TOKEN_CHAINS[request.network].paymentSymbol,
    createdAt: now,
    expiresAt: now + DEMO_TRADE_QUOTE_TTL,
  });
}

export function demoTradeQuoteProblem(
  quote: DemoTradeQuote,
  request: DemoTradeRequest,
  now: number,
): "context" | "invalid" | "expired" | undefined {
  if (quote.requestKey !== tradeRequestKey(request)) return "context";
  if (
    !Number.isFinite(now) ||
    !Number.isFinite(quote.createdAt) ||
    quote.createdAt > now ||
    quote.expiresAt !== quote.createdAt + DEMO_TRADE_QUOTE_TTL
  )
    return "invalid";
  try {
    const expected = createDemoTradeQuote(request, quote.createdAt);
    if (
      tradeRequestKey(quote) !== expected.requestKey ||
      quote.source !== "demo" ||
      quote.receiveAmount !== expected.receiveAmount ||
      quote.minimumReceived !== expected.minimumReceived ||
      quote.fee !== expected.fee ||
      quote.paymentSymbol !== expected.paymentSymbol ||
      quote.feeSymbol !== expected.feeSymbol
    )
      return "invalid";
  } catch {
    return "invalid";
  }
  return quote.expiresAt <= now ? "expired" : undefined;
}

/** Apply a confirmed local outcome only to the inventory the quote reviewed. */
export function settleDemoTrade(
  quote: DemoTradeQuote,
  balances: TradeBalances,
): TradeBalances {
  if (
    balances.payment !== quote.balances.payment ||
    balances.token !== quote.balances.token ||
    demoTradeQuoteProblem(quote, quote, quote.createdAt)
  )
    throw new Error("The trade inventory changed. Request a new quote.");
  const payment = bridgeAmountToUnits(balances.payment, DEMO_TRADE_DECIMALS);
  const token = bridgeAmountToUnits(balances.token, DEMO_TRADE_DECIMALS);
  const amount = bridgeAmountToUnits(quote.amount, DEMO_TRADE_DECIMALS);
  const receive = bridgeAmountToUnits(quote.receiveAmount, DEMO_TRADE_DECIMALS);
  if (
    payment === undefined ||
    token === undefined ||
    amount === undefined ||
    receive === undefined
  )
    throw new Error("Invalid trade inventory.");
  return {
    payment: bridgeAmountFromUnits(
      quote.direction === "buy" ? payment - amount : payment + receive,
      DEMO_TRADE_DECIMALS,
    ),
    token: bridgeAmountFromUnits(
      quote.direction === "buy" ? token + receive : token - amount,
      DEMO_TRADE_DECIMALS,
    ),
  };
}
