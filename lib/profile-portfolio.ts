import type { Token, TokenChain } from "../constants/types.ts";
import {
  type AccountPortfolioSnapshot,
  accountPortfolioDisplay,
} from "./account-portfolio.ts";
import { bridgeAmountToUnits } from "./bridge-amount.ts";
import type { TokenChainFilter } from "./token-chains.ts";

export type ProfileValuationPoint = Readonly<{
  /** Ordered sample index, not an actual observation timestamp. */
  step: number;
  valueUsd: string;
}>;

export const profilePeriods = ["24h", "7d", "30d", "1y"] as const;
export type ProfilePeriod = (typeof profilePeriods)[number];

/** Comparable wallet valuations for one supported reporting period. */
export type ProfilePerformance = Readonly<{
  totalUsd: string;
  previousUsd: string;
  valuationHistory: readonly ProfileValuationPoint[];
}>;

// An unavailable period stays absent; a live adapter must not relabel other history.
export type ProfilePeriodPerformance = Readonly<
  Partial<Record<ProfilePeriod, ProfilePerformance>>
>;

/** A wallet position is a token quantity and its independently supplied USD value. */
export type ProfileHolding = Readonly<{
  tokenId: string;
  chain: TokenChain;
  quantity: string;
  valueUsd: string;
  previous24hUsd: string;
  valuationHistory: readonly ProfileValuationPoint[];
  token: Token;
}>;

export type ProfilePortfolio = Readonly<{
  source: "demo" | "live";
  account: string;
  chain: TokenChainFilter;
  snapshot: AccountPortfolioSnapshot;
  holdings: readonly ProfileHolding[];
  performance: ProfilePeriodPerformance;
}>;

/** Sum aligned wallet-value observations without inventing missing history. */
export function profilePortfolioHistory(
  holdings: readonly Pick<ProfileHolding, "valuationHistory">[] | undefined,
): readonly ProfileValuationPoint[] | undefined {
  const first = holdings?.[0]?.valuationHistory;
  if (!holdings?.length || !first || first.length < 2) return undefined;
  const result: ProfileValuationPoint[] = [];
  for (const [index, point] of first.entries()) {
    if (
      !Number.isSafeInteger(point.step) ||
      point.step < 0 ||
      (index > 0 && point.step <= first[index - 1].step)
    )
      return undefined;
    let cents = BigInt(0);
    for (const holding of holdings) {
      const sample = holding.valuationHistory[index];
      if (
        holding.valuationHistory.length !== first.length ||
        sample?.step !== point.step
      )
        return undefined;
      const units = bridgeAmountToUnits(sample.valueUsd, 2);
      if (units === undefined) return undefined;
      cents += units;
    }
    result.push({
      step: point.step,
      valueUsd: `${cents / BigInt(100)}.${(cents % BigInt(100)).toString().padStart(2, "0")}`,
    });
  }
  return result;
}

/** Exact valuation change, distinct from acquisition-cost or realized trade P&L. */
export function profileHoldingDisplay(
  holding: Pick<ProfileHolding, "valueUsd" | "previous24hUsd"> | undefined,
  source: AccountPortfolioSnapshot["source"],
) {
  if (!holding) return undefined;
  return accountPortfolioDisplay({
    source,
    totalUsd: holding.valueUsd,
    previous24hUsd: holding.previous24hUsd,
  });
}

/** Reuse exact USD comparison formatting without changing the selected period. */
export function profilePerformanceDisplay(
  performance: ProfilePerformance | undefined,
  source: AccountPortfolioSnapshot["source"] | undefined,
) {
  if (!performance || !source) return undefined;
  return accountPortfolioDisplay({
    source,
    totalUsd: performance.totalUsd,
    previous24hUsd: performance.previousUsd,
  });
}
