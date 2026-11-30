import { bridgeAmountToUnits } from "./bridge-amount.ts";

/**
 * Comparable USD valuations, independent from token/payment balances.
 * The demo assumes no external cash flows. A live adapter must supply a
 * cash-flow-adjusted comparison before presenting this change as P&L.
 */
export type AccountPortfolioSnapshot = {
  source: "demo" | "live";
  totalUsd: string;
  previous24hUsd: string;
};

function formatCents(cents: bigint) {
  const digits = cents.toString().padStart(3, "0");
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `$${whole}.${digits.slice(-2)}`;
}

/** Invalid or absent snapshots stay unavailable; they never become a zero balance. */
export function accountPortfolioDisplay(snapshot?: AccountPortfolioSnapshot) {
  if (!snapshot || (snapshot.source !== "demo" && snapshot.source !== "live"))
    return undefined;
  const total = bridgeAmountToUnits(snapshot.totalUsd, 2);
  const previous = bridgeAmountToUnits(snapshot.previous24hUsd, 2);
  if (total === undefined || previous === undefined) return undefined;
  const difference = total - previous;
  const absolute = difference < BigInt(0) ? -difference : difference;
  const sign = difference > BigInt(0) ? "+" : difference < BigInt(0) ? "−" : "";
  // Hundredths of a percent, rounded to nearest without converting USD to Number.
  const percentage =
    previous > BigInt(0)
      ? (absolute * BigInt(10000) + previous / BigInt(2)) / previous
      : undefined;
  const percentageDigits = percentage?.toString().padStart(3, "0");
  return {
    source: snapshot.source,
    total: formatCents(total),
    pnl: `${sign}${formatCents(absolute)}`,
    percentage: percentageDigits
      ? `${sign}${percentageDigits.slice(0, -2)}.${percentageDigits.slice(-2)}%`
      : undefined,
    direction:
      difference > BigInt(0)
        ? "positive"
        : difference < BigInt(0)
          ? "negative"
          : "neutral",
  } as const;
}
