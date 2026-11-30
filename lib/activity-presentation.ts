import type { Token } from "../constants/types.ts";
import { bridgeAmountToUnits } from "./bridge-amount.ts";
import {
  formatPaymentAmount,
  formatTokenQuantity,
} from "./token-amount-format.ts";
import { getTokenChain, TOKEN_CHAINS } from "./token-chains.ts";

/** Shared baseline/event wording. Missing token quantity is unknown, never zero. */
export function activityTradePresentation({
  token,
  side,
  amount,
  paymentAmount,
  paymentSymbol,
}: {
  token: Pick<Token, "id" | "chain" | "symbol" | "testnet">;
  side?: "buy" | "sell";
  amount?: string;
  paymentAmount?: string;
  paymentSymbol?: string;
}) {
  const chain = getTokenChain(token);
  const paymentDecimals = token.testnet ? token.testnet.paymentDecimals : 18;
  const tokenDecimals = token.testnet ? token.testnet.decimals : 18;
  const expectedSymbol = token.testnet
    ? token.testnet.paymentSymbol
    : chain
      ? TOKEN_CHAINS[chain].paymentSymbol
      : undefined;
  if (
    !chain ||
    !expectedSymbol ||
    paymentSymbol !== expectedSymbol ||
    paymentDecimals === undefined ||
    tokenDecimals === undefined ||
    !Number.isInteger(paymentDecimals) ||
    paymentDecimals < 0 ||
    paymentDecimals > 36 ||
    !Number.isInteger(tokenDecimals) ||
    tokenDecimals < 0 ||
    tokenDecimals > 36 ||
    (token.testnet &&
      token.testnet.chainId !== (chain === "bnb" ? 97 : 42421)) ||
    (side !== "buy" && side !== "sell") ||
    !token.symbol.trim() ||
    paymentAmount === undefined
  )
    return undefined;
  const paymentUnits = bridgeAmountToUnits(paymentAmount, paymentDecimals);
  const amountUnits =
    amount === undefined
      ? undefined
      : bridgeAmountToUnits(amount, tokenDecimals);
  if (
    paymentUnits === undefined ||
    paymentUnits <= BigInt(0) ||
    (amount !== undefined &&
      (amountUnits === undefined || amountUnits <= BigInt(0)))
  )
    return undefined;
  const quantity =
    amount === undefined
      ? undefined
      : formatTokenQuantity(amount, tokenDecimals);
  const payment = formatPaymentAmount(paymentAmount, paymentDecimals);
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
