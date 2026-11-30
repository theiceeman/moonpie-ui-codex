import type { Token } from "../constants/types.ts";
import { bridgeAmountToUnits } from "./bridge-amount.ts";
import {
  formatPaymentAmount,
  formatTokenQuantity,
} from "./token-amount-format.ts";
import { getTokenChain, TOKEN_CHAINS } from "./token-chains.ts";

const decimals = 18;

/** Shared baseline/event wording. Missing token quantity is unknown, never zero. */
export function activityTradePresentation({
  token,
  side,
  amount,
  paymentAmount,
  paymentSymbol,
}: {
  token: Pick<Token, "id" | "chain" | "symbol">;
  side?: "buy" | "sell";
  amount?: string;
  paymentAmount?: string;
  paymentSymbol?: string;
}) {
  const chain = getTokenChain(token);
  if (
    !chain ||
    paymentSymbol !== TOKEN_CHAINS[chain].paymentSymbol ||
    (side !== "buy" && side !== "sell") ||
    !token.symbol.trim() ||
    paymentAmount === undefined
  )
    return undefined;
  const paymentUnits = bridgeAmountToUnits(paymentAmount, decimals);
  const amountUnits =
    amount === undefined ? undefined : bridgeAmountToUnits(amount, decimals);
  if (
    paymentUnits === undefined ||
    paymentUnits <= BigInt(0) ||
    (amount !== undefined &&
      (amountUnits === undefined || amountUnits <= BigInt(0)))
  )
    return undefined;
  const quantity =
    amount === undefined ? undefined : formatTokenQuantity(amount);
  const payment = formatPaymentAmount(paymentAmount);
  if (payment === undefined || (amount !== undefined && quantity === undefined))
    return undefined;
  const action = side === "sell" ? "Sold" : "Bought";
  const tokenLabel = quantity ? `${quantity} ${token.symbol}` : token.symbol;
  const paymentLabel = `${payment} ${paymentSymbol}`;
  return Object.freeze({
    side,
    action,
    tokenLabel,
    paymentLabel,
    text: `${action} ${tokenLabel} for ${paymentLabel}`,
  });
}
