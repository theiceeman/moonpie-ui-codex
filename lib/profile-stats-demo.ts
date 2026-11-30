import { bridgeAmountToUnits } from "./bridge-amount.ts";
import { isDemoWalletAccount } from "./demo-wallet-identities.ts";
import {
  TOKEN_CHAIN_IDS,
  type TokenChainFilter,
  tokenChainSelectionFromQuery,
} from "./token-chains.ts";

export type ProfileStats = Readonly<{
  source: "demo" | "live";
  chain: TokenChainFilter;
  /** This wallet's lifetime trading notional, not referrals' volume or holdings. */
  totalTradedVolumeUsd?: string;
  /** Verified notional within the observed rolling window. */
  tradedVolume24hUsd?: string;
  /** Account-wide attribution count, independent of the selected chain. */
  referredUsers?: number;
}>;

// Explicit sample totals, independent from market ticks and route-local trades.
const lifetimeVolumeUsd = Object.freeze({
  assetchain: "425680.75",
  bnb: "87320.25",
});
const referredUsers = 7;

function combinedLifetimeVolume() {
  let total = BigInt(0);
  for (const chain of TOKEN_CHAIN_IDS) {
    const cents = bridgeAmountToUnits(lifetimeVolumeUsd[chain], 2);
    if (cents === undefined)
      throw new Error("Invalid profile sample trading volume.");
    total += cents;
  }
  return `${total / BigInt(100)}.${(total % BigInt(100)).toString().padStart(2, "0")}`;
}

const allChainsVolumeUsd = combinedLifetimeVolume();

/** Public and real-wallet contexts never inherit the sample account's stats. */
export function demoProfileStats({
  account,
  source,
  chain,
}: {
  account?: string;
  source: "demo" | "wallet" | "public";
  chain: TokenChainFilter;
}): ProfileStats | undefined {
  if (
    source !== "demo" ||
    typeof account !== "string" ||
    !isDemoWalletAccount(account) ||
    tokenChainSelectionFromQuery(chain) === undefined
  )
    return undefined;

  return Object.freeze({
    source: "demo",
    chain,
    totalTradedVolumeUsd:
      chain === "all" ? allChainsVolumeUsd : lifetimeVolumeUsd[chain],
    referredUsers,
  });
}
