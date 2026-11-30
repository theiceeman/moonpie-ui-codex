import { bridgeAmountFromUnits, bridgeAmountToUnits } from "./bridge-amount.ts";

const decimals = 18;
const scale = BigInt(10) ** BigInt(decimals);

/** Readable presentation only; never use this rounded value to quote or settle. */
export function tradeAmountInputDisplay(
  raw: string,
): Readonly<{ value: string; exact: string; rounded: boolean }> | undefined {
  const units = bridgeAmountToUnits(raw, decimals);
  if (units === undefined) return;
  const precision =
    units > BigInt(0) && units < scale
      ? Math.min(decimals, Math.max(6, decimals - units.toString().length + 3))
      : 6;
  const divisor = BigInt(10) ** BigInt(decimals - precision);
  const roundedUnits = (units + divisor / BigInt(2)) / divisor;
  const value = bridgeAmountFromUnits(roundedUnits, precision);
  const exact = bridgeAmountFromUnits(units, decimals);
  return Object.freeze({ value, exact, rounded: value !== exact });
}

/** Prop formatting and NumericFormat's blur normalization must not rewrite Max. */
export function tradeAmountFromInputChange(
  value: string,
  origin: { source: "event" | "prop"; eventType?: string },
): string | undefined {
  return origin.source === "event" && origin.eventType === "change"
    ? value
    : undefined;
}

export type TradeAmountInputLimit =
  | Readonly<{ allowed: true }>
  | Readonly<{
      allowed: false;
      reason: "format" | "precision" | "balance" | "supply";
      limit?: string;
    }>;

/** Editing limits complement, never replace, quote and settlement validation. */
export function tradeAmountInputLimit(
  value: string,
  {
    direction,
    balance,
    totalSupply,
  }: {
    direction:
      | "buy"
      | "sell" /** Only pass a known balance of the asset being spent. */;
    balance?: string /** Known token supply bounds Sell quantities, never Buy payment amounts. */;
    totalSupply?: string;
  },
): TradeAmountInputLimit {
  if (
    typeof value !== "string" ||
    value.length > 512 ||
    !/^\d*(?:\.\d*)?$/.test(value)
  )
    return { allowed: false, reason: "format" };
  if (value === "" || value === ".") return { allowed: true };
  const [whole, fraction = ""] = value.split(".");
  if (fraction.length > decimals)
    return { allowed: false, reason: "precision" };
  const units = bridgeAmountToUnits(
    `${whole || "0"}${fraction ? `.${fraction}` : ""}`,
    decimals,
  );
  if (units === undefined) return { allowed: false, reason: "format" };
  const available =
    balance === undefined ? undefined : bridgeAmountToUnits(balance, decimals);
  const supply =
    direction === "sell" && totalSupply !== undefined
      ? bridgeAmountToUnits(totalSupply, decimals)
      : undefined;
  const useSupply =
    supply !== undefined && (available === undefined || supply < available);
  const limit = useSupply ? supply : available;
  return limit !== undefined && units > limit
    ? {
        allowed: false,
        reason: useSupply ? "supply" : "balance",
        limit: bridgeAmountFromUnits(limit, decimals),
      }
    : { allowed: true };
}
