"use client";

import { Gift } from "@solar-icons/react-perf/BoldDuotone";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { formatRewardAmount } from "@/lib/creator-reward";
import styles from "./creator-reward.module.css";
import {
  RewardClaimAction,
  TestnetClaimAmounts,
} from "./creator-reward-account";
import { useCreatorReward } from "./creator-reward-provider";
import type { TestnetRewardClaim } from "./use-testnet-reward-claim";

export function RewardClaimDock({
  visible,
  onClaim,
  onAccess,
  claim,
}: {
  visible: boolean;
  onClaim: () => void;
  onAccess: (kind: "network" | "verify") => void;
  claim: TestnetRewardClaim;
}) {
  const { t: tr } = useLocale();

  const { accountData, unit } = useCreatorReward();
  const animation = useOptionalAnimationPreferences();
  return (
    <div
      aria-hidden={!visible}
      className={styles.claimDock}
      data-motion={animation?.allowed("entrances") ?? true}
      data-visible={visible || undefined}
      inert={!visible}
    >
      <section
        aria-label={tr("Reward claim summary")}
        className={styles.claimDockBody}
      >
        <Gift aria-hidden="true" size={21} />
        <div className={styles.claimDockBalance}>
          <span>{tr("Available to claim")}</span>
          <strong>
            {claim.mode === "testnet" ? (
              <TestnetClaimAmounts claim={claim} />
            ) : (
              <>
                <AnimatedNumber
                  value={
                    accountData
                      ? formatRewardAmount(accountData.currentClaimableRevenue)
                      : "—"
                  }
                />

                <small>{tr(unit)}</small>
              </>
            )}
          </strong>
        </div>
        <RewardClaimAction
          claim={claim}
          className={styles.claimDockAction}
          onAccess={onAccess}
          onClaim={onClaim}
        />
      </section>
    </div>
  );
}
