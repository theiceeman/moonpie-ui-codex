"use client";

import { Gift } from "@solar-icons/react-perf/BoldDuotone";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { formatRewardAmount } from "@/lib/creator-reward";
import styles from "./creator-reward.module.css";
import { RewardClaimAction } from "./creator-reward-account";
import { useCreatorReward } from "./creator-reward-provider";

export function RewardClaimDock({
  visible,
  onClaim,
  onAccess,
}: {
  visible: boolean;
  onClaim: () => void;
  onAccess: (kind: "network" | "verify") => void;
}) {
  const { t: tr } = useLocale();

  const { accountData } = useCreatorReward();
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
            <AnimatedNumber
              value={
                accountData
                  ? formatRewardAmount(accountData.currentClaimableRevenue)
                  : "—"
              }
            />

            <small>xRWA</small>
          </strong>
        </div>
        <RewardClaimAction
          className={styles.claimDockAction}
          onAccess={onAccess}
          onClaim={onClaim}
        />
      </section>
    </div>
  );
}
