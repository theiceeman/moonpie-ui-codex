"use client";

import {
  AltArrowDown,
  Gift,
  Layers,
  Refresh,
} from "@solar-icons/react-perf/BoldDuotone";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { Entrance } from "@/components/ui/entrance";
import { InfoModal } from "@/components/ui/info-modal";
import { PageIntro } from "@/components/ui/page-intro";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { TokenChainIcon } from "@/features/explore/token-chain-badge";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  formatRewardAmount,
  type RewardClaimReview,
} from "@/lib/creator-reward";
import type { TestnetRewardClaimReview } from "@/lib/testnet/reward-claim";
import styles from "./creator-reward.module.css";
import {
  RewardActivityCard,
  RewardBalanceCard,
  RewardInviteCard,
  TestnetClaimAmounts,
} from "./creator-reward-account";
import {
  RewardAccessDialog,
  RewardClaimDialog,
  TestnetRewardClaimDialog,
} from "./creator-reward-dialogs";
import { CreatorRewardLoading } from "./creator-reward-loading";
import { CreatorRewardPodium } from "./creator-reward-podium";
import { useCreatorReward } from "./creator-reward-provider";
import { CreatorRewardTables, RewardEmpty } from "./creator-reward-tables";
import { RewardClaimDock } from "./reward-claim-dock";
import { useRewardStickyLayout } from "./use-reward-sticky-layout";
import { useTestnetRewardClaim } from "./use-testnet-reward-claim";

export function CreatorRewardWorkspace() {
  const { t: tr } = useLocale();

  const rewards = useCreatorReward();
  const claim = useTestnetRewardClaim(rewards.refresh);
  const demo = useLaunchpadDemo();
  const sessionKey = rewards.walletSessionKey ?? demo.sessionKey;
  const wide = useMediaQuery("(min-width: 1280px)");
  const sticky = useRewardStickyLayout(
    !!rewards.publicLoadState ||
      (rewards.loadState !== "loading" && rewards.loadState !== "error"),
    wide,
    `${sessionKey}:${!!rewards.accountData}`,
  );
  const [panelOpen, setPanelOpen] = useState(false);
  useEffect(() => {
    if (wide) setPanelOpen(false);
  }, [wide]);
  const [review, setReview] = useState<RewardClaimReview>();
  const [testnetDialog, setTestnetDialog] = useState<{
    scope: typeof claim.scope;
    review?: TestnetRewardClaimReview;
  }>();
  const [activityTab, setActivityTab] = useState("leaderboard");
  const [access, setAccess] = useState<{
    kind: "network" | "verify";
    session: string;
  }>();
  function openAccess(kind: "network" | "verify") {
    setPanelOpen(false);
    setAccess({ kind, session: sessionKey });
  }
  function openClaim() {
    if (claim.mode === "testnet") {
      if (claim.canReview || claim.watching) {
        setPanelOpen(false);
        claim.clearResult();
        setTestnetDialog({
          scope: claim.scope,
          review: claim.canReview ? claim.review : undefined,
        });
      }
      return;
    }
    const next = rewards.createClaimReview();
    if (next) {
      setPanelOpen(false);
      setReview(next);
    }
  }
  function openActivity(tab: string) {
    setPanelOpen(false);
    setActivityTab(tab);
  }
  const accountPanels = (
    <div className={styles.accountPanels}>
      <RewardBalanceCard
        claim={claim}
        claimActionRef={wide ? sticky.claimActionRef : undefined}
        onAccess={openAccess}
        onClaim={openClaim}
      />

      <RewardInviteCard onAccess={openAccess} />
      <RewardActivityCard onActivity={openActivity} />
    </div>
  );

  if (rewards.loadState === "loading" && !rewards.publicLoadState)
    return <CreatorRewardLoading />;
  return (
    <main className={styles.workspace} ref={sticky.workspaceRef}>
      <Entrance className={styles.intro}>
        <PageIntro
          description={tr("Trade, bring your crew, and share in the rewards.")}
          title={tr("Creator Reward")}
        />

        <div className={styles.introActions}>
          <span className={styles.network}>
            {rewards.publicLoadState ? (
              <Layers aria-hidden="true" size={18} />
            ) : (
              <TokenChainIcon chain="assetchain" size={18} />
            )}
            {rewards.publicLoadState ? tr("Programme-wide") : "Asset Chain"}
          </span>
          {rewards.publicLoadState && (
            <Button
              aria-label={tr("Refresh community rankings")}
              disabled={rewards.publicRefreshing}
              onClick={rewards.refresh}
              size="icon-sm"
              variant="ghost"
            >
              <Refresh aria-hidden="true" size={18} />
            </Button>
          )}
          <span className={styles.aboutLabel}>{tr("How it works")}</span>
          <InfoModal
            guideHref="https://docs.moonpie.fun/moonpie-referral-campaign"
            title={tr("How Creator Reward works")}
            triggerLabel={tr("How Creator Reward works")}
          >
            <p>
              {tr(
                "Earn revenue from eligible personal trading and referrals. Your referral tier and revenue share come from the reward programme.",
              )}
            </p>
            <p>
              {tr(
                "To claim, meet both the minimum current revenue and valid-referral requirements. The available claim amount is shown separately. Claims use your verified wallet on Asset Chain and need a network fee.",
              )}
            </p>
            <p>
              {tr(
                "The all-time leaderboard shows valid referrals, referral trading volume and referral revenue. Rank highlights do not award an additional prize.",
              )}
            </p>
            <p>
              {rewards.settings ? (
                rewards.settings.source === "demo" ? (
                  <>
                    {tr("A referral becomes valid after reaching")}{" "}
                    {formatRewardAmount(
                      rewards.settings.min_volume_for_valid_referral,
                    )}{" "}
                    {tr("xRWA in eligible trading volume.")}
                  </>
                ) : (
                  tr(
                    "A referral becomes valid after reaching {amount} {asset} in eligible trading volume.",
                    {
                      amount: formatRewardAmount(
                        rewards.settings.min_volume_for_valid_referral,
                      ),
                      asset: tr(rewards.unit),
                    },
                  )
                )
              ) : (
                tr("Claim requirements are currently unavailable.")
              )}
            </p>
            {rewards.settings?.source === "testnet" && (
              <p>
                {tr(
                  "Public reward metrics do not identify a token contract. Amounts are shown as reward units.",
                )}
              </p>
            )}
          </InfoModal>
        </div>
      </Entrance>
      {rewards.loadState === "error" && !rewards.publicLoadState ? (
        <section className={styles.panel}>
          <RewardEmpty
            description={tr("Your balances haven’t changed. Please try again.")}
            title={tr("Rewards couldn’t load")}
          />

          <Button
            className={styles.retry}
            onClick={rewards.refresh}
            variant="outline"
          >
            <Refresh aria-hidden="true" size={16} />
            {tr("Try again")}
          </Button>
        </section>
      ) : (
        <>
          {wide && (
            <RewardClaimDock
              claim={claim}
              onAccess={openAccess}
              onClaim={openClaim}
              visible={sticky.claimPastHeader}
            />
          )}
          {!wide && (
            <div
              aria-hidden="true"
              className={styles.stickySentinel}
              ref={sticky.sentinelRef}
            />
          )}
          {!wide && (
            <div className={styles.mobileRewards} ref={sticky.barRef}>
              <ResponsivePanel
                className={styles.rewardsPanel}
                onOpenChange={setPanelOpen}
                open={panelOpen}
                sheetBreakpoint={1280}
                title={tr("Your rewards & referrals")}
                trigger={
                  <Button
                    aria-label={tr("Open rewards and referrals")}
                    className={styles.rewardsTrigger}
                    variant="outline"
                  >
                    <Gift aria-hidden="true" size={19} />
                    <span>{tr("Rewards & referrals")}</span>
                    {claim.mode === "testnet" && claim.review ? (
                      <strong>
                        <TestnetClaimAmounts claim={claim} />
                      </strong>
                    ) : (
                      claim.mode !== "testnet" &&
                      rewards.accountData && (
                        <strong>
                          <AnimatedNumber
                            value={formatRewardAmount(
                              rewards.accountData.currentClaimableRevenue,
                            )}
                          />

                          <small>{tr(rewards.unit)}</small>
                        </strong>
                      )
                    )}
                    <AltArrowDown aria-hidden="true" size={15} />
                  </Button>
                }
              >
                <div className={styles.panelAccounts}>{accountPanels}</div>
              </ResponsivePanel>
            </div>
          )}
          <div className={styles.pageGrid}>
            <div className={styles.mainColumn}>
              <Entrance delay={0.04}>
                {rewards.leaderboard.length ||
                rewards.loadState === "unavailable" ? (
                  <CreatorRewardPodium
                    leaders={rewards.leaderboard.slice(0, 3)}
                    loading={rewards.publicLoadState === "loading"}
                    onViewLeaderboard={() => setActivityTab("leaderboard")}
                    position={
                      rewards.publicLoadState
                        ? rewards.publicPosition
                        : rewards.accountData &&
                            "position" in rewards.accountData
                          ? rewards.accountData.position
                          : undefined
                    }
                    unavailable={
                      (rewards.publicLoadState ?? rewards.loadState) ===
                        "unavailable" || rewards.publicLoadState === "error"
                    }
                    unit={rewards.unit}
                  />
                ) : (
                  <section className={styles.panel}>
                    <RewardEmpty
                      description={tr(
                        "The community leaderboard will appear as referral activity arrives.",
                      )}
                      title={tr("The spotlight is open")}
                    />
                  </section>
                )}
              </Entrance>
              <Entrance delay={0.08}>
                <CreatorRewardTables
                  onTabChange={setActivityTab}
                  tab={activityTab}
                />
              </Entrance>
            </div>
            <aside
              aria-label={tr("Your Creator Reward account")}
              className={styles.sidebar}
            >
              {wide ? (
                <Entrance delay={0.08}>{accountPanels}</Entrance>
              ) : (
                <div aria-hidden="true" className={styles.sidebarFallback}>
                  <Skeleton className="h-[490px] rounded-3xl" />
                  <Skeleton className="h-72 rounded-3xl" />
                </div>
              )}
            </aside>
          </div>
        </>
      )}
      {review && (
        <RewardClaimDialog
          key={review.id}
          onClose={() => setReview(undefined)}
          review={review}
        />
      )}
      {testnetDialog && claim.scope && testnetDialog.scope === claim.scope && (
        <TestnetRewardClaimDialog
          claim={claim}
          onClose={() => setTestnetDialog(undefined)}
          review={testnetDialog.review}
        />
      )}
      {access && access.session === sessionKey && (
        <RewardAccessDialog
          key={`${access.session}:${access.kind}`}
          kind={access.kind}
          onClose={() => setAccess(undefined)}
        />
      )}
    </main>
  );
}
