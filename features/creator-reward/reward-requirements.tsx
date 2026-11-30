"use client";

import { CheckCircle } from "@solar-icons/react-perf/BoldDuotone";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { InfoModal } from "@/components/ui/info-modal";
import {
  Progress,
  ProgressIndicator,
  ProgressTrack,
} from "@/components/ui/progress";
import { formatBridgeBalance } from "@/lib/bridge-amount";
import type { RewardSettings, rewardEligibility } from "@/lib/creator-reward";
import styles from "./reward-requirements.module.css";

type RewardRequirementsProps = {
  eligibility?: ReturnType<typeof rewardEligibility>;
  settings?: RewardSettings;
  validReferrals?: number;
};

export function RewardRequirements({
  eligibility,
  settings,
  validReferrals,
}: RewardRequirementsProps) {
  const { t: tr } = useLocale();

  const minimumRevenue = settings?.min_revenue_earned_before_claiming_rewards;
  const minimumReferrals =
    settings?.min_valid_referrals_no_for_claiming_rewards;
  const noRevenueMinimum =
    minimumRevenue !== undefined && /^0+(?:\.0+)?$/.test(minimumRevenue);
  const noReferralMinimum = minimumReferrals === 0;
  // These are requirement counters. The reward dashboard retains the full totals.
  const revenue =
    eligibility?.valid && minimumRevenue !== undefined
      ? formatBridgeBalance(
          eligibility.revenueMet ? minimumRevenue : eligibility.currentRevenue,
        )
      : "—";
  const referralCount = Math.min(
    validReferrals ?? 0,
    minimumReferrals ?? 0,
  ).toLocaleString("en-US");
  const referralTarget = minimumReferrals?.toLocaleString("en-US") ?? "—";

  return (
    <fieldset className={styles.requirements}>
      <legend className={styles.legend}>
        <span>{tr("Claim requirements")}</span>
        <InfoModal
          title={tr("Claim requirements")}
          triggerLabel={tr("About claim requirement progress")}
        >
          <p>
            {tr(
              "These counters show your progress toward the minimum claim requirements and stop at each target. Your full earnings and referral totals remain in your reward dashboard.",
            )}
          </p>
        </InfoModal>
      </legend>
      {eligibility?.valid &&
      settings &&
      minimumRevenue !== undefined &&
      minimumReferrals !== undefined &&
      validReferrals !== undefined ? (
        <div className={styles.goals}>
          <RequirementProgress
            current={revenue}
            currentSuffix={tr(settings.asset)}
            label={tr("Earned revenue")}
            met={eligibility.revenueMet}
            noMinimum={noRevenueMinimum}
            progress={eligibility.revenueProgress}
            target={formatBridgeBalance(minimumRevenue)}
            valueText={
              noRevenueMinimum
                ? tr("No minimum revenue is required.")
                : `${tr(
                    "Revenue progress: {current} of {target} {asset} required.",
                    {
                      current: revenue,
                      target: formatBridgeBalance(minimumRevenue),
                      asset: tr(settings.asset),
                    },
                  )}${eligibility.revenueMet ? ` ${tr("Requirement met.")}` : ""}`
            }
          />

          <RequirementProgress
            current={referralCount}
            label={tr("Valid referrals")}
            met={eligibility.referralsMet}
            noMinimum={noReferralMinimum}
            progress={eligibility.referralProgress}
            target={referralTarget}
            valueText={
              noReferralMinimum
                ? tr("No minimum valid referrals are required.")
                : `${tr(
                    "Referral progress: {current} of {target} valid referrals required.",
                    {
                      current: referralCount,
                      target: referralTarget,
                    },
                  )}${eligibility.referralsMet ? ` ${tr("Requirement met.")}` : ""}`
            }
          />
        </div>
      ) : settings &&
        minimumRevenue !== undefined &&
        minimumReferrals !== undefined ? (
        <p className={styles.unavailable}>
          {tr(
            "Minimum revenue: {amount} {asset}. Minimum valid referrals: {count}.",
            {
              amount: formatBridgeBalance(minimumRevenue),
              asset: tr(settings.asset),
              count: referralTarget,
            },
          )}
        </p>
      ) : (
        <p className={styles.unavailable}>
          {tr("Claim requirements are currently unavailable.")}
        </p>
      )}
    </fieldset>
  );
}

function RequirementProgress({
  current,
  currentSuffix,
  label,
  met,
  noMinimum,
  progress,
  target,
  valueText,
}: {
  current: string;
  currentSuffix?: string;
  label: string;
  met: boolean;
  noMinimum: boolean;
  progress: number;
  target: string;
  valueText: string;
}) {
  const { t: tr } = useLocale();

  return (
    <div className={styles.goal} data-met={met || undefined}>
      <div className={styles.goalHeader}>
        <span className={styles.label}>{tr(label)}</span>
        {met ? (
          <span className={styles.completed}>
            <CheckCircle aria-hidden="true" size={14} />
            {tr("Complete")}
          </span>
        ) : null}
      </div>
      <div className={styles.amount}>
        <strong>
          <AnimatedNumber value={current} />
        </strong>
        {noMinimum ? (
          <>
            {currentSuffix ? <span>{currentSuffix}</span> : null}
            <span className={styles.noMinimum}>{tr("No minimum")}</span>
          </>
        ) : (
          <span>
            / {target}
            {currentSuffix ? ` ${currentSuffix}` : ""}
          </span>
        )}
      </div>
      <Progress
        aria-label={label}
        aria-valuetext={valueText}
        className={styles.progress}
        value={Math.max(0, Math.min(100, progress))}
      >
        <ProgressTrack className={styles.track}>
          <ProgressIndicator className={styles.fill} />
        </ProgressTrack>
      </Progress>
    </div>
  );
}
