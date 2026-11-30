import { bridgeAmountToUnits } from "./bridge-amount.ts";

export type TradeReceivePreview = Readonly<{
  contextKey: string;
  amount: string;
}>;

/** Display-only memory: never contains an executable quote or approval state. */
export function selectTradeReceivePreview(
  previous: TradeReceivePreview | undefined,
  current: {
    contextKey: string;
    valid: boolean;
    status: string;
    amount?: string;
  },
): TradeReceivePreview | undefined {
  if (!current.valid) return;
  if (current.status === "loading")
    return previous?.contextKey === current.contextKey ? previous : undefined;
  if (current.status !== "ready" || current.amount === undefined) return;
  const units = bridgeAmountToUnits(current.amount, 18);
  if (units === undefined || units <= BigInt(0)) return;
  return previous?.contextKey === current.contextKey &&
    previous.amount === current.amount
    ? previous
    : { contextKey: current.contextKey, amount: current.amount };
}
