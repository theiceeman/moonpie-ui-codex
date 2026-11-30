"use client";

import {
  ArrowRight,
  Copy,
  Gift,
  LinkRound,
  Pen,
  ShieldCheck,
} from "@solar-icons/react-perf/BoldDuotone";
import { type Ref, useEffect, useId, useRef, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogActions } from "@/components/ui/dialog-actions";
import { Input } from "@/components/ui/input";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import { LoadingRegion } from "@/components/ui/page-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { LaunchpadWalletControl } from "@/features/demo/launchpad-wallet-control";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { formatRewardAmount } from "@/lib/creator-reward";
import { profileReferralUrl } from "@/lib/profile-referral";
import styles from "./creator-reward.module.css";
import { useCreatorReward } from "./creator-reward-provider";
import { RewardRequirements } from "./reward-requirements";
import { RewardUsdValue } from "./reward-usd-value";
import type { TestnetRewardClaim } from "./use-testnet-reward-claim";

export function TestnetClaimAmounts({ claim }: { claim: TestnetRewardClaim }) {
  if (!claim.review) return "—";
  return claim.review.amounts
    .map(({ amount, symbol }) => `${amount} ${symbol}`)
    .join(" · ");
}

export function RewardBalanceCard({
  onClaim,
  onAccess,
  claimActionRef,
  claim,
}: {
  onClaim: () => void;
  onAccess: (kind: "network" | "verify") => void;
  claimActionRef?: Ref<HTMLDivElement>;
  claim: TestnetRewardClaim;
}) {
  const { t: tr } = useLocale();

  const {
    account,
    accountData,
    eligibility,
    settings,
    source,
    loadState,
    unit,
    walletError,
    privateSnapshot,
    refresh,
  } = useCreatorReward();
  const unavailable = loadState === "unavailable";
  return (
    <section
      aria-labelledby="your-rewards-heading"
      className={`${styles.panel} ${styles.balanceCard}`}
    >
      <div className={styles.cardHeading}>
        <h2 id="your-rewards-heading">{tr("Your rewards")}</h2>
        <Gift aria-hidden="true" size={22} />
      </div>
      <span className={styles.muted}>{tr("Available to claim")}</span>
      <strong className={styles.balance}>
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

            <span>{tr(unit)}</span>
          </>
        )}
      </strong>
      {claim.mode !== "testnet" &&
        accountData?.currentClaimableRevenue !== undefined && (
          <RewardUsdValue
            amount={accountData.currentClaimableRevenue}
            sample={source === "demo"}
          />
        )}
      {(walletError || privateSnapshot?.revenueState === "error") && (
        <p aria-live="polite" className={styles.small}>
          {tr(walletError ?? "Your reward details couldn’t load. Try again.")}{" "}
          <Button onClick={refresh} size="sm" variant="ghost">
            {tr("Try again")}
          </Button>
        </p>
      )}
      {claim.mode === "testnet" ||
      accountData ||
      unavailable ||
      loadState === "loading" ||
      loadState === "error" ? (
        <>
          <dl className={styles.balanceStats}>
            <div>
              <dt>{tr("Trading revenue")}</dt>
              <dd>
                <AnimatedNumber
                  value={
                    accountData
                      ? formatRewardAmount(accountData.current.tradingRevenue)
                      : "—"
                  }
                />
              </dd>
            </div>
            <div>
              <dt>{tr("Referral revenue")}</dt>
              <dd>
                <AnimatedNumber
                  value={
                    accountData
                      ? formatRewardAmount(accountData.current.referralRevenue)
                      : "—"
                  }
                />
              </dd>
            </div>
            <div>
              <dt>{tr("Total claimed")}</dt>
              <dd>
                <AnimatedNumber
                  value={
                    accountData
                      ? formatRewardAmount(accountData.totalRevenueClaimed)
                      : "—"
                  }
                />
              </dd>
            </div>
          </dl>
          {(eligibility || unavailable || privateSnapshot) && (
            <RewardRequirements
              eligibility={eligibility}
              settings={settings}
              validReferrals={accountData?.totalValidReferrals}
            />
          )}
          <div className={styles.claimActionAnchor} ref={claimActionRef}>
            <RewardClaimAction
              claim={claim}
              onAccess={onAccess}
              onClaim={onClaim}
            />
          </div>
          {claim.mode === "testnet" && claim.status === "error" && (
            <p aria-live="polite" className={styles.small}>
              {tr("Your claim details couldn’t be verified. Try again.")}{" "}
              <Button onClick={claim.refresh} size="sm" variant="ghost">
                {tr("Try again")}
              </Button>
            </p>
          )}
          {claim.mode === "testnet" &&
            claim.status === "ready" &&
            !claim.canReview &&
            !claim.watching &&
            claim.operation?.status !== "wallet" && (
              <p className={styles.small}>
                {tr("Your next available reward will appear here.")}
              </p>
            )}
          {claim.mode !== "testnet" && !eligibility?.canClaim && (
            <p className={styles.small}>
              {unavailable
                ? tr(
                    "Your reward details will appear when the reward service is available.",
                  )
                : eligibility?.hasClaimableRevenue
                  ? tr("Meet both requirements to unlock your claim.")
                  : tr("Your next available reward will appear here.")}
            </p>
          )}
        </>
      ) : (
        <div className={styles.connectState}>
          <p>
            {!account
              ? tr(
                  "Connect your wallet to see your trading and referral rewards.",
                )
              : source === "wallet"
                ? tr(
                    "Your reward details will appear when the reward service is available.",
                  )
                : tr("Your reward details are unavailable.")}
          </p>
          <div className={styles.claimActionAnchor} ref={claimActionRef}>
            {!account && (
              <LaunchpadWalletControl
                buttonClassName={styles.claimButton}
                disconnectedLabel={tr("Connect to view rewards")}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** Both claim entry points retain one eligibility and wallet-access flow. */
export function RewardClaimAction({
  onClaim,
  onAccess,
  className = styles.claimButton,
  claim,
}: {
  onClaim: () => void;
  onAccess: (kind: "network" | "verify") => void;
  className?: string;
  claim: TestnetRewardClaim;
}) {
  const { t: tr } = useLocale();

  const rewards = useCreatorReward();
  const { account, accountData, eligibility } = rewards;
  const mode = useExecutionMode();
  const demo = useLaunchpadDemo();
  if (!account)
    return (
      <LaunchpadWalletControl
        buttonClassName={className}
        disconnectedLabel={tr("Connect to view rewards")}
      />
    );

  if (mode === "testnet")
    return (
      <Button
        className={className}
        disabled={
          !claim.canReview && !claim.watching && claim.status !== "wrong-chain"
        }
        onClick={() =>
          claim.status === "wrong-chain" ? onAccess("network") : onClaim()
        }
      >
        {tr(
          claim.status === "wrong-chain"
            ? "Switch to Asset Chain Testnet"
            : claim.watching
              ? "Check claim status"
              : claim.operation?.status === "wallet"
                ? "Waiting for your wallet…"
                : claim.status === "loading"
                  ? "Loading your rewards"
                  : "Claim rewards",
        )}
        <ArrowRight aria-hidden="true" size={16} />
      </Button>
    );

  if (!accountData)
    return (
      <Button className={className} disabled>
        {tr("Rewards unavailable")}
      </Button>
    );

  const label =
    demo.network !== "assetchain"
      ? "Switch to Asset Chain"
      : !demo.authenticated
        ? "Verify wallet"
        : "Claim rewards";
  return (
    <Button
      className={className}
      disabled={!eligibility?.canClaim}
      onClick={() =>
        demo.network !== "assetchain"
          ? onAccess("network")
          : !demo.isAuthenticated()
            ? onAccess("verify")
            : onClaim()
      }
    >
      {tr(label)}
      <ArrowRight aria-hidden="true" size={16} />
    </Button>
  );
}

export function RewardInviteCard({
  onAccess,
}: {
  onAccess: (kind: "network" | "verify") => void;
}) {
  const { t: tr } = useLocale();

  const rewards = useCreatorReward();
  const demo = useLaunchpadDemo();
  const { toast } = useToast();
  const [origin, setOrigin] = useState("");
  const [editingSession, setEditingSession] = useState<string>();
  const sessionKey = rewards.walletSessionKey ?? demo.sessionKey;
  const live = useRef({
    session: sessionKey,
    code: rewards.accountData?.referralCode,
  });
  live.current = {
    session: sessionKey,
    code: rewards.accountData?.referralCode,
  };
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  const code = rewards.accountData?.referralCode;
  const url = code ? profileReferralUrl(origin, code) : undefined;
  const ready =
    (rewards.source === "demo"
      ? demo.authenticated
      : rewards.walletAuthenticated) && !!url;
  return (
    <section
      aria-labelledby="invite-heading"
      className={`${styles.panel} ${styles.inviteCard}`}
    >
      <div className={styles.cardHeading}>
        <span className={styles.inviteIcon}>
          <LinkRound aria-hidden="true" size={26} />
        </span>
        <span className={styles.network}>
          {rewards.publicLoadState ? tr("Programme-wide") : "Asset Chain"}
        </span>
      </div>
      <h2 id="invite-heading">{tr("Better together.")}</h2>
      <p>
        {tr(
          "Bring your crew to MoonPie. Share your link and earn from eligible referral activity.",
        )}
      </p>
      <div className={styles.inviteField}>
        <span className={styles.small}>{tr("Your referral code")}</span>
        <div>
          <strong>{ready ? code : tr("Your link belongs here")}</strong>
          {(ready || rewards.loadState === "unavailable") && (
            <Button
              aria-label={tr("Edit referral code")}
              disabled={!ready}
              onClick={() => setEditingSession(sessionKey)}
              size="icon-sm"
              variant="ghost"
            >
              <Pen aria-hidden="true" size={15} />
            </Button>
          )}
        </div>
      </div>
      {ready && url ? (
        <Button
          onClick={async () => {
            const context = live.current;
            try {
              await navigator.clipboard.writeText(url);
              if (
                live.current.session === context.session &&
                live.current.code === context.code
              )
                toast({ title: "Referral link copied", variant: "success" });
            } catch {
              if (live.current.session === context.session)
                toast({
                  title: "Could not copy referral link",
                  variant: "error",
                });
            }
          }}
          variant="outline"
        >
          <Copy aria-hidden="true" size={16} />
          {tr("Copy referral link")}
        </Button>
      ) : rewards.account &&
        rewards.verifyWallet &&
        !rewards.walletAuthenticated ? (
        <Button
          disabled={rewards.walletVerifying}
          onClick={() => onAccess("verify")}
          variant="outline"
        >
          <ShieldCheck aria-hidden="true" size={16} />
          {tr("Verify to share your link")}
        </Button>
      ) : rewards.loadState === "unavailable" ? (
        <>
          <Button disabled variant="outline">
            <Copy aria-hidden="true" size={16} />
            {tr("Copy referral link")}
          </Button>
          <p className={styles.small}>
            {tr("A verified account’s referral link will appear here.")}
          </p>
        </>
      ) : rewards.accountData ? (
        <Button
          onClick={() =>
            onAccess(demo.network !== "assetchain" ? "network" : "verify")
          }
          variant="outline"
        >
          <ShieldCheck aria-hidden="true" size={16} />
          {tr("Verify to share your link")}
        </Button>
      ) : (
        <p className={styles.small}>
          {rewards.account
            ? tr("A verified account’s referral link will appear here.")
            : tr("Connect your wallet to get your referral link.")}
        </p>
      )}
      {editingSession === sessionKey && ready && (
        <EditReferralDialog
          key={sessionKey}
          onClose={() => setEditingSession(undefined)}
        />
      )}
    </section>
  );
}

function EditReferralDialog({ onClose }: { onClose: () => void }) {
  const { t: tr } = useLocale();

  const rewards = useCreatorReward();
  const [code, setCode] = useState(rewards.accountData?.referralCode ?? "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const id = useId();
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      open
    >
      <DialogContent className={styles.dialog} initialFocus={titleRef}>
        <DialogClose
          className={styles.dialogClose}
          render={
            <OverlayCloseButton aria-label={tr("Close referral editor")} />
          }
        />

        <div className={styles.dialogBody}>
          <DialogTitle
            className={styles.dialogTitle}
            ref={titleRef}
            tabIndex={-1}
          >
            {tr("Make your link yours")}
          </DialogTitle>
          <DialogDescription className={styles.dialogDescription}>
            {tr("Choose a memorable referral code to share with your crew.")}
          </DialogDescription>
          <label className={styles.codeLabel} htmlFor={id}>
            {tr("Referral code")}
          </label>
          <Input
            aria-describedby={error ? `${id}-error` : undefined}
            aria-invalid={!!error}
            autoComplete="off"
            disabled={saving}
            id={id}
            maxLength={24}
            onChange={(event) => {
              setCode(event.target.value);
              setError("");
            }}
            value={code}
            variant="modal"
          />

          {error && (
            <p className={styles.errorText} id={`${id}-error`} role="alert">
              {tr(error)}
            </p>
          )}
        </div>
        <DialogActions>
          <DialogClose render={<Button variant="outline" />}>
            {tr("Cancel")}
          </DialogClose>
          <Button
            disabled={saving}
            onClick={async () => {
              if (!/^[a-z\d]{3,24}$/i.test(code)) {
                setError(
                  "Use 3–24 letters or numbers, and verify your current wallet.",
                );
                return;
              }
              setSaving(true);
              try {
                if (await rewards.updateReferralCode(code)) onClose();
                else
                  setError(
                    "Use 3–24 letters or numbers, and verify your current wallet.",
                  );
              } catch {
                setError("Your referral code couldn’t be saved. Try again.");
              } finally {
                setSaving(false);
              }
            }}
          >
            {tr(saving ? "Saving…" : "Save code")}
          </Button>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

export function RewardActivityCard({
  onActivity,
}: {
  onActivity: (tab: string) => void;
}) {
  const { t: tr } = useLocale();

  const { accountData: data, loadState, unit } = useCreatorReward();
  if (!data && loadState !== "unavailable") return null;
  return (
    <section
      aria-labelledby="reward-activity-heading"
      className={[styles.panel, styles.activityCard].join(" ")}
    >
      <div className={styles.cardHeading}>
        <h2 id="reward-activity-heading">{tr("Your activity")}</h2>
      </div>
      <dl className={styles.activityStats}>
        <div>
          <dt>{tr("All-time earnings")}</dt>
          <dd>
            <AnimatedNumber
              value={data ? formatRewardAmount(data.allTime.totalRevenue) : "—"}
            />

            <small>{tr(unit)}</small>
          </dd>
        </div>
        <div>
          <dt>{tr("People referred")}</dt>
          <dd>
            <AnimatedNumber
              value={
                data?.totalReferrals !== undefined
                  ? String(data.totalReferrals)
                  : "—"
              }
            />
          </dd>
        </div>
        <div>
          <dt>{tr("Referral volume")}</dt>
          <dd>
            <AnimatedNumber
              value={
                data ? formatRewardAmount(data.referralsTradingVolume) : "—"
              }
            />

            <small>{tr(unit)}</small>
          </dd>
        </div>
      </dl>
      <nav
        aria-label={tr("Your reward activity")}
        className={styles.activityLinks}
      >
        <Link href="#leaderboard" onClick={() => onActivity("referrals")}>
          {tr("Your referrals")}
          <ArrowRight aria-hidden="true" size={14} />
        </Link>
        <Link href="#leaderboard" onClick={() => onActivity("claims")}>
          {tr("Claim history")}
          <ArrowRight aria-hidden="true" size={14} />
        </Link>
      </nav>
    </section>
  );
}

export function ProfileRewardSummary({ ownAccount }: { ownAccount: boolean }) {
  const { t: tr } = useLocale();

  const rewards = useCreatorReward();
  const data = ownAccount ? rewards.accountData : undefined;
  if (ownAccount && rewards.loadState === "loading")
    return (
      <LoadingRegion
        className={styles.profileSummary}
        label={tr("Loading your rewards")}
      >
        <Skeleton className="size-12 rounded-full" />
        <Skeleton className="h-16 w-64 max-w-full rounded-2xl" />
      </LoadingRegion>
    );

  return (
    <div className={styles.profileSummary}>
      <span className={styles.inviteIcon}>
        <Gift aria-hidden="true" size={26} />
      </span>
      <div>
        <h3>{tr("Creator Reward")}</h3>
        <p>
          {!ownAccount
            ? tr("Reward balances belong to the connected wallet.")
            : data
              ? tr("Your trading and referral rewards, ready in one place.")
              : rewards.loadState === "error"
                ? tr(
                    "Your rewards couldn’t load. Open Creator Reward to try again.",
                  )
                : tr("View your rewards, referrals and community ranking.")}
        </p>
      </div>
      {data && (
        <strong>
          <AnimatedNumber
            value={formatRewardAmount(data.currentClaimableRevenue)}
          />{" "}
          <span>
            {rewards.unit === "xRWA"
              ? tr("xRWA available")
              : tr("Reward units")}
          </span>
        </strong>
      )}
      <Link className={buttonVariants({ size: "sm" })} href="/reward">
        {tr("View Creator Reward")}
        <ArrowRight aria-hidden="true" size={16} />
      </Link>
    </div>
  );
}
