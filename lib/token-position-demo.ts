import type { Token, TokenChain } from "../constants/types.ts";
import { MARKET_PAYMENT_USD } from "../features/demo/market-economics-demo.ts";
import { bridgeAmountFromUnits, bridgeAmountToUnits } from "./bridge-amount.ts";
import { demoProfilePortfolio } from "./profile-portfolio-demo.ts";
import { getTokenChain, tokenChainKey } from "./token-chains.ts";
import { demoTokenDetails } from "./token-detail-data.ts";
import {
  DEMO_TRADE_BALANCES_BY_CHAIN,
  type DemoTradeQuote,
  settleDemoTrade,
  type TradeBalances,
} from "./trade-demo.ts";

const decimals = 18;
const scale = BigInt(10) ** BigInt(decimals);

/** Session marks are not the account's unknown historical acquisition costs. */
export type TokenPositionSession = Readonly<{
  account: string;
  tokenId: string;
  symbol: string;
  chain: TokenChain;
  balances: Readonly<TradeBalances>;
  initialQuantity: string;
  initialPriceUsd?: string;
  cashSpentUsd: string;
  cashReceivedUsd: string;
  settledKeys: readonly string[];
}>;

/** A real wallet or public account never inherits the private sample inventory. */
export function createTokenPositionSession({
  account,
  source,
  token,
  tokens,
  quantity: observedQuantity,
}: {
  account?: string;
  source: "demo" | "wallet" | "public";
  token: Token;
  tokens: readonly Token[];
  quantity?: string;
}): TokenPositionSession | undefined {
  const chain = getTokenChain(token);
  if (!chain || !account) return;
  const portfolio = demoProfilePortfolio({ account, source, chain, tokens });
  if (!portfolio) return;
  const quantity =
    observedQuantity ??
    portfolio.holdings.find(
      (holding) => tokenChainKey(holding.token) === tokenChainKey(token),
    )?.quantity ??
    "0";
  if (bridgeAmountToUnits(quantity, decimals) === undefined) return;
  return Object.freeze({
    account,
    tokenId: token.id,
    symbol: token.symbol,
    chain,
    balances: Object.freeze({
      payment: DEMO_TRADE_BALANCES_BY_CHAIN[chain].payment,
      token: quantity,
    }),
    initialQuantity: quantity,
    initialPriceUsd: demoTokenDetails(token)?.priceUsdExact,
    cashSpentUsd: "0",
    cashReceivedUsd: "0",
    settledKeys: Object.freeze([]),
  });
}

export function tokenPositionTradeKey(quote: DemoTradeQuote) {
  return `${quote.requestKey}:${quote.createdAt}`;
}

/** Pure, all-or-nothing inventory and cash-flow update after local confirmation. */
export function settleTokenPositionTrade(
  session: TokenPositionSession,
  quote: DemoTradeQuote,
): TokenPositionSession {
  const key = tokenPositionTradeKey(quote);
  if (
    quote.account.toLowerCase() !== session.account.toLowerCase() ||
    quote.tokenId !== session.tokenId ||
    quote.symbol !== session.symbol ||
    quote.network !== session.chain ||
    session.settledKeys.includes(key)
  )
    throw new Error(
      "The confirmed trade does not match this position session.",
    );
  // Keep the established exact-unit quote, balance and direction guards.
  const balances = settleDemoTrade(quote, session.balances);
  const payment = bridgeAmountToUnits(
    quote.direction === "buy" ? quote.amount : quote.receiveAmount,
    decimals,
  );
  const paymentPrice = bridgeAmountToUnits(
    MARKET_PAYMENT_USD[session.chain],
    decimals,
  );
  const spent = bridgeAmountToUnits(session.cashSpentUsd, decimals);
  const received = bridgeAmountToUnits(session.cashReceivedUsd, decimals);
  if (
    payment === undefined ||
    !paymentPrice ||
    spent === undefined ||
    received === undefined
  )
    throw new Error("Invalid session cash-flow valuation.");
  const cash = (payment * paymentPrice) / scale;
  return Object.freeze({
    ...session,
    balances: Object.freeze(balances),
    cashSpentUsd: bridgeAmountFromUnits(
      spent + (quote.direction === "buy" ? cash : BigInt(0)),
      decimals,
    ),
    cashReceivedUsd: bridgeAmountFromUnits(
      received + (quote.direction === "sell" ? cash : BigInt(0)),
      decimals,
    ),
    settledKeys: Object.freeze([...session.settledKeys, key]),
  });
}

function usd(units: bigint) {
  const cents = (units + scale / BigInt(200)) / (scale / BigInt(100));
  const digits = cents.toString().padStart(3, "0");
  return `$${digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${digits.slice(-2)}`;
}

/** Marked holdings plus net sale proceeds minus starting mark and purchase cash. */
export function tokenPositionDisplay(
  session: TokenPositionSession,
  priceUsd: string | undefined,
) {
  if (priceUsd === undefined) return;
  const quantity = bridgeAmountToUnits(session.balances.token, decimals);
  const price = bridgeAmountToUnits(priceUsd, decimals);
  if (quantity === undefined || !price) return;
  const value = (quantity * price) / scale;
  const initialQuantity = bridgeAmountToUnits(
    session.initialQuantity,
    decimals,
  );
  const initialPrice =
    session.initialPriceUsd === undefined
      ? undefined
      : bridgeAmountToUnits(session.initialPriceUsd, decimals);
  const spent = bridgeAmountToUnits(session.cashSpentUsd, decimals);
  const received = bridgeAmountToUnits(session.cashReceivedUsd, decimals);
  // Missing historical marks never become a fabricated acquisition cost.
  if (
    initialQuantity === undefined ||
    (!initialPrice && initialQuantity > BigInt(0)) ||
    spent === undefined ||
    received === undefined
  )
    return {
      total: usd(value),
      valueUsd: bridgeAmountFromUnits(value, decimals),
    };
  const initialValue = (initialQuantity * (initialPrice ?? BigInt(0))) / scale;
  const pnl = value + received - initialValue - spent;
  const absolute = pnl < BigInt(0) ? -pnl : pnl;
  const sign = pnl > BigInt(0) ? "+" : pnl < BigInt(0) ? "−" : "";
  const committed = initialValue + spent;
  const percentage =
    committed > BigInt(0)
      ? ((absolute * BigInt(10000) + committed / BigInt(2)) / committed)
          .toString()
          .padStart(3, "0")
      : undefined;
  return {
    total: usd(value),
    valueUsd: bridgeAmountFromUnits(value, decimals),
    pnl: `${sign}${usd(absolute)}`,
    pnlUnits: pnl.toString(),
    percentage: percentage
      ? `${sign}${percentage.slice(0, -2)}.${percentage.slice(-2)}%`
      : undefined,
    direction:
      pnl > BigInt(0) ? "positive" : pnl < BigInt(0) ? "negative" : "neutral",
  } as const;
}
