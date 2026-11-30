import {
  bridgeAmountFromUnits,
  bridgeAmountToUnits,
  formatBridgeBalance,
} from "./bridge-amount.ts";

/** Exact half-up display rounding; retain two significant digits below one. */
export function formatPaymentAmount(
  value: string,
  decimals = 18,
): string | undefined {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36)
    return undefined;
  const scale = BigInt(10) ** BigInt(decimals);
  const units = bridgeAmountToUnits(value, decimals);
  if (units === undefined) return undefined;
  const precision =
    units > BigInt(0) && units < scale
      ? Math.min(decimals, Math.max(2, decimals - units.toString().length + 2))
      : Math.min(decimals, 2);
  const divisor = BigInt(10) ** BigInt(decimals - precision);
  const rounded = (units + divisor / BigInt(2)) / divisor;
  return formatBridgeBalance(bridgeAmountFromUnits(rounded, precision));
}

/** Keep launch amounts readable without rounding a small nonzero network fee to zero. */
export function formatLaunchAmount(value: string): string {
  const exact = value.replaceAll(",", "");
  const formatted = formatPaymentAmount(exact);
  if (formatted === undefined) return formatBridgeBalance(exact);
  const [whole, fraction = ""] = formatted.split(".");
  if (whole === "0" && fraction) return formatted;
  return `${whole}.${fraction.padEnd(2, "0")}`;
}

/** Token quantities use compact units; payments keep grouped decimal amounts. */
export function formatTokenQuantity(
  value: string,
  decimals = 18,
): string | undefined {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36)
    return undefined;
  const scale = BigInt(10) ** BigInt(decimals);
  const units = bridgeAmountToUnits(value, decimals);
  if (units === undefined) return undefined;
  const suffixes = ["", "K", "M", "B", "T"] as const;
  const thousand = BigInt(1000);
  const hundred = BigInt(100);
  let divisor = scale;
  let magnitude = 0;
  while (magnitude < suffixes.length - 1 && units >= divisor * thousand) {
    divisor *= thousand;
    magnitude += 1;
  }
  let rounded = (units * hundred + divisor / BigInt(2)) / divisor;
  // Promote a rounded 1,000K to 1M, including the initial 999.995 → 1K edge.
  if (rounded >= thousand * hundred && magnitude < suffixes.length - 1) {
    divisor *= thousand;
    magnitude += 1;
    rounded = (units * hundred + divisor / BigInt(2)) / divisor;
  }
  return magnitude === 0
    ? formatPaymentAmount(value, decimals)
    : `${formatBridgeBalance(bridgeAmountFromUnits(rounded, 2))}${suffixes[magnitude]}`;
}
