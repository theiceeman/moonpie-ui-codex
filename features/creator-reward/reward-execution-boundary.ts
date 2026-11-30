import type { LeaderboardRow } from "../../lib/creator-reward.ts";
import type { TestnetPublicRewards } from "../../lib/testnet/reward-api.ts";

/** A fully failed refresh has no newer observations to replace the prior snapshot. */
export function testnetRewardSnapshotAfterRefresh(
  next: TestnetPublicRewards,
  previous?: TestnetPublicRewards,
) {
  return next.settingsState === "error" &&
    next.leaderboardState === "error" &&
    !next.leaderboard.length
    ? (previous ?? next)
    : next;
}

/** Public metrics are global; identity belongs to the consumer's nearest wallet scope. */
export function rewardIdentityForExecution<
  T extends { leaderboard: readonly LeaderboardRow[] },
>(mode: "demo" | "testnet" | "mainnet", context: T, walletAddress?: string) {
  if (mode === "demo") return context;
  return {
    ...context,
    source: walletAddress ? ("wallet" as const) : ("public" as const),
    account: walletAddress,
    publicPosition: context.leaderboard.find(
      (row) =>
        typeof row.wallet === "string" &&
        row.wallet.toLowerCase() === walletAddress?.toLowerCase(),
    ),
  };
}

/** Keep the designed workspace while separating Demo reward authority. */
export function rewardViewForExecution<T extends object>(
  mode: "demo" | "testnet" | "mainnet",
  simulation: T,
  walletAddress?: string,
  publicView?: PublicRewardView,
) {
  if (mode === "demo") return simulation;
  const snapshot =
    mode === "testnet" &&
    publicView?.snapshot?.environment === "testnet" &&
    publicView.snapshot.scope === "programme"
      ? publicView.snapshot
      : undefined;
  return {
    ...simulation,
    source: walletAddress ? ("wallet" as const) : ("public" as const),
    unit: "Reward units" as const,
    account: walletAddress,
    accountData: undefined,
    leaderboard: snapshot?.leaderboard ?? [],
    settings: snapshot?.settings,
    publicScope: snapshot?.scope,
    publicPosition: snapshot?.leaderboard.find(
      (row) =>
        typeof row.wallet === "string" &&
        row.wallet.toLowerCase() === walletAddress?.toLowerCase(),
    ),
    publicLoadState:
      mode === "testnet"
        ? (publicView?.state ?? ("unavailable" as const))
        : ("unavailable" as const),
    publicRefreshing: mode === "testnet" && publicView?.refreshing,
    publicComplete: snapshot?.complete,
    publicOmitted: snapshot?.omitted,
    refresh: mode === "testnet" && publicView ? publicView.refresh : () => {},
    eligibility: undefined,
    loadState: "unavailable" as const,
    setScenario: () => {},
    reset: () => {},
    createClaimReview: () => undefined,
    isClaimReviewCurrent: () => false,
    settleClaim: () => false,
    updateReferralCode: () => false,
  };
}

export type PublicRewardView = {
  snapshot?: TestnetPublicRewards;
  state: "loading" | "ready" | "error" | "unavailable";
  refreshing?: boolean;
  refresh: () => void;
};
