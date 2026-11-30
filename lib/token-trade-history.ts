import type { Token } from "../constants/types.ts";
import type { MarketActivity } from "../features/demo/market-demo.ts";
import { bridgeAmountToUnits } from "./bridge-amount.ts";
import {
  formatPaymentAmount,
  formatTokenQuantity,
} from "./token-amount-format.ts";
import {
  getTokenChain,
  TOKEN_CHAINS,
  type TokenPaymentSymbol,
} from "./token-chains.ts";

export type ObservedTokenTrade = Readonly<{
  id: string;
  side: "buy" | "sell";
  quantityLabel: string;
  paymentLabel: string;
  paymentSymbol: TokenPaymentSymbol;
  actorAddress?: string;
  createdAt?: number;
}>;

/** Observations only: never turns a ticker baseline into a transaction record. */
export function tokenTradeHistory(
  token: Pick<Token, "id" | "chain">,
  events: readonly MarketActivity[],
  now = Date.now(),
): readonly ObservedTokenTrade[] {
  const chain = getTokenChain(token);
  if (!chain) return Object.freeze([]);
  const seen = new Set<string>();
  const rows: ObservedTokenTrade[] = [];
  for (const event of events) {
    if (
      !event ||
      event.kind !== "trade" ||
      event.tokenId !== token.id ||
      event.chain !== chain ||
      event.paymentSymbol !== TOKEN_CHAINS[chain].paymentSymbol ||
      (event.side !== "buy" && event.side !== "sell") ||
      typeof event.id !== "string" ||
      !event.id.trim() ||
      seen.has(event.id)
    )
      continue;
    const quantity = bridgeAmountToUnits(event.amount, 18);
    const payment = bridgeAmountToUnits(event.paymentAmount, 18);
    if (
      quantity === undefined ||
      quantity <= BigInt(0) ||
      payment === undefined ||
      payment <= BigInt(0)
    )
      continue;
    const quantityLabel = formatTokenQuantity(event.amount);
    const paymentLabel = formatPaymentAmount(event.paymentAmount);
    if (quantityLabel === undefined || paymentLabel === undefined) continue;
    seen.add(event.id);
    rows.push(
      Object.freeze({
        id: event.id,
        side: event.side,
        quantityLabel,
        paymentLabel,
        paymentSymbol: event.paymentSymbol,
        actorAddress:
          typeof event.actorAddress === "string" &&
          /^0x[\da-f]{40}$/i.test(event.actorAddress)
            ? event.actorAddress
            : undefined,
        createdAt:
          Number.isSafeInteger(event.createdAt) &&
          event.createdAt >= 0 &&
          event.createdAt <= 8_640_000_000_000_000 &&
          Number.isFinite(now) &&
          event.createdAt <= now
            ? event.createdAt
            : undefined,
      }),
    );
  }
  // This bounded sample feed is not a complete lifetime/account trading ledger.
  return Object.freeze(
    rows.sort((a, b) => (b.createdAt ?? -1) - (a.createdAt ?? -1)),
  );
}
