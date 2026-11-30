import { bridgeAmountToUnits } from "./bridge-amount.ts";

/**
 * Comparable USD valuations, independent from token/payment balances.
 * The demo assumes no external cash flows. A live adapter must supply a
 * cash-flow-adjusted comparison before presenting this change as P&L.
 */
export type AccountPortfolioPerformance = Readonly<{
  changeUsd: string;
  investedUsd: string;
}>;

export type AccountPortfolioSnapshot =
  | { source: "demo"; totalUsd: string; previous24hUsd: string }
  | {
      source: "live";
      totalUsd: string;
      previous24hUsd?: string;
      performance24h?: AccountPortfolioPerformance;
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
  if (total === undefined) return undefined;
  const actual =
    snapshot.source === "live" ? snapshot.performance24h : undefined;
  if (actual) {
    const negative = actual.changeUsd.startsWith("-");
    const change = bridgeAmountToUnits(
      negative ? actual.changeUsd.slice(1) : actual.changeUsd,
      18,
    );
    const basis = bridgeAmountToUnits(actual.investedUsd, 18);
    if (change === undefined || basis === undefined) return undefined;
    const divisor = BigInt(10) ** BigInt(16);
    const cents = (change + divisor / BigInt(2)) / divisor;
    const sign = change === BigInt(0) ? "" : negative ? "−" : "+";
    const bps =
      basis > BigInt(0)
        ? ((change * BigInt(10_000) + basis / BigInt(2)) / basis)
            .toString()
            .padStart(3, "0")
        : undefined;
    return {
      source: snapshot.source,
      total: formatCents(total),
      pnl: `${cents === BigInt(0) ? "" : sign}${formatCents(cents)}`,
      percentage:
        bps === undefined
          ? undefined
          : `${sign}${bps.slice(0, -2)}.${bps.slice(-2)}%`,
      direction:
        change === BigInt(0) ? "neutral" : negative ? "negative" : "positive",
    } as const;
  }
  const previous =
    snapshot.previous24hUsd === undefined
      ? undefined
      : bridgeAmountToUnits(snapshot.previous24hUsd, 2);
  if (previous === undefined) {
    if (snapshot.source === "demo") return undefined;
    // A current valuation does not establish cash-flow-adjusted performance.
    return {
      source: snapshot.source,
      total: formatCents(total),
      pnl: undefined,
      percentage: undefined,
      direction: undefined,
    } as const;
  }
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
