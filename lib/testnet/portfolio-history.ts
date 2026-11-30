import type { AccountPortfolioPerformance } from "../account-portfolio.ts";

/** Reserved for indexed account history with a verified opening balance and cash flows. */
type HoldingPerformance = AccountPortfolioPerformance & {
  previousUsd: string;
  currentUsd: string;
};

export type TestnetPortfolioHistory = Readonly<{
  holdings: Readonly<Record<string, HoldingPerformance>>;
  portfolio?: HoldingPerformance;
  volumeUsd?: string;
}>;
