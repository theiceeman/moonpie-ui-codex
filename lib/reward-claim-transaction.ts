import { marketSeed } from "../features/demo/market-economics-demo.ts";
import { bridgeReceiptUrl } from "./bridge-receipt.ts";
import type { RewardClaimHistory } from "./creator-reward.ts";
import { isDemoWalletAccount } from "./demo-wallet-identities.ts";

/** Display references never become claim receipts, balances or settlement inputs. */
export function rewardClaimTransaction(
  claim: RewardClaimHistory,
  account?: string,
) {
  const sample = claim.source === "demo";
  let reference = claim.source === "wallet" ? claim.transaction : undefined;
  if (sample) {
    if (
      !isDemoWalletAccount(account) ||
      typeof claim.id !== "string" ||
      !claim.id.trim() ||
      claim.id.length > 512
    )
      return;
    const key = `${account.toLowerCase()}:${claim.id}`;
    const hash = `0x${Array.from({ length: 8 }, (_, index) =>
      marketSeed(`${key}:reward-display-transaction:${index}`)
        .toString(16)
        .padStart(8, "0"),
    ).join("")}`;
    reference = { network: "assetchain", environment: "mainnet", hash };
  }
  const href = bridgeReceiptUrl(reference);
  if (!reference || !href) return;
  return Object.freeze({
    hash: reference.hash,
    label: `${reference.hash.slice(0, 6)}…${reference.hash.slice(-4)}`,
    environment: reference.environment,
    href,
    sample,
  });
}
