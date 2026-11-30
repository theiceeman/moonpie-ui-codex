import type { Token } from "../constants/types.ts";
import { bridgeAmountToUnits } from "./bridge-amount.ts";
import { tokenChainKey } from "./token-chains.ts";

export type TokenTradeContext = Readonly<{
  token: Pick<Token, "id" | "chain" | "symbol">;
  source: "public" | "demo" | "wallet";
  account?: string;
  sessionKey: string;
}>;

/** Only a balance read for this exact wallet/token session can enable Sell. */
export type TokenTradeBalanceEvidence = Readonly<{
  contextKey: string;
  quantity: string;
}>;

export function tokenTradeContextKey(context: TokenTradeContext) {
  return JSON.stringify([
    tokenChainKey(context.token),
    context.token.symbol,
    context.source,
    context.account?.toLowerCase() ?? "",
    context.sessionKey,
  ]);
}

export function tokenTradeBarPolicy(
  context: TokenTradeContext,
  evidence?: TokenTradeBalanceEvidence,
): Readonly<{ connected: boolean; canSell: boolean }> {
  if (
    context.source === "public" ||
    !context.account ||
    !/^0x[0-9a-fA-F]{40}$/.test(context.account)
  )
    return { connected: false, canSell: false };
  const quantity =
    evidence?.contextKey === tokenTradeContextKey(context)
      ? bridgeAmountToUnits(evidence.quantity, 18)
      : undefined;
  return {
    connected: true,
    canSell: quantity !== undefined && quantity > BigInt(0),
  };
}
