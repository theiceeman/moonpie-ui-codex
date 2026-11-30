"use client";

import {
  ArrowRight,
  CheckCircle,
  ClockCircle,
  Gift,
  ShieldCheck,
} from "@solar-icons/react-perf/BoldDuotone";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { DialogActions } from "@/components/ui/dialog-actions";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import { useToast } from "@/components/ui/toast";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useWallet } from "@/features/wallet/wallet-provider";
import { bridgeReceiptUrl } from "@/lib/bridge-receipt";
import {
  formatRewardAmount,
  type RewardClaimReview,
} from "@/lib/creator-reward";
import { requestAssetTestnetNetwork } from "@/lib/testnet/launchpad-execution";
import type { TestnetRewardClaimReview } from "@/lib/testnet/reward-claim";
import { RewardSessionError } from "@/lib/testnet/reward-session";
import styles from "./creator-reward.module.css";
import { useCreatorReward } from "./creator-reward-provider";
import { RewardUsdValue } from "./reward-usd-value";
import type { TestnetRewardClaim } from "./use-testnet-reward-claim";

type ClaimStage =
  | "review"
  | "wallet"
  | "pending"
  | "success"
  | "stale"
  | "rejected"
  | "error";

export function RewardClaimDialog({
  review,
  onClose,
}: {
  review: RewardClaimReview;
  onClose: () => void;
}) {
  const { t: tr } = useLocale();

  const rewards = useCreatorReward();
  const demo = useLaunchpadDemo();
  const { toast } = useToast();
  const [stage, setStage] = useState<ClaimStage>("review");
  const titleRef = useRef<HTMLHeadingElement>(null);
  const current = useRef({ rewards, demo });
  current.current = { rewards, demo };
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attempt = useRef(0);
  const valid = rewards.isClaimReviewCurrent(review);
  const stale = stage === "stale" || (stage !== "success" && !valid);
  useEffect(
    () => () => {
      ++attempt.current;
      clearTimeout(timer.current);
    },
    [],
  );
  useEffect(() => {
    if (stale) {
      ++attempt.current;
      clearTimeout(timer.current);
      setStage("stale");
    }
  }, [stale]);
  function submit() {
    if (
      stage !== "review" ||
      !current.current.rewards.isClaimReviewCurrent(review)
    )
      return;
    const serial = ++attempt.current;
    setStage("wallet");
    timer.current = setTimeout(() => {
      if (
        serial !== attempt.current ||
        !current.current.rewards.isClaimReviewCurrent(review)
      )
        return;
      if (current.current.demo.tradeOutcome === "rejected") {
        setStage("rejected");
        return;
      }
      setStage("pending");
      timer.current = setTimeout(() => {
        if (
          serial !== attempt.current ||
          !current.current.rewards.isClaimReviewCurrent(review)
        )
          return;
        if (
          current.current.demo.tradeOutcome !== "success" ||
          !current.current.rewards.settleClaim(review)
        ) {
          setStage("error");
          return;
        }
        setStage("success");
        toast({
          title: "Reward claimed",
          description: tr(
            "{amount} {symbol} added to your local reward history.",
            {
              amount: formatRewardAmount(review.amount),
              symbol: "xRWA",
            },
          ),
          variant: "success",
        });
      }, 950);
    }, 850);
  }
  const busy = stage === "wallet" || stage === "pending";
  const title = stale
    ? "Reward details changed"
    : stage === "success"
      ? "Reward claimed"
      : stage === "wallet"
        ? "Confirm in your wallet"
        : stage === "pending"
          ? "Confirming your claim"
          : stage === "rejected"
            ? "Claim declined"
            : stage === "error"
              ? "Claim didn’t complete"
              : "Review your reward";
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open && (stage !== "pending" || stale)) onClose();
      }}
      open
    >
      <DialogContent className={styles.dialog} initialFocus={titleRef}>
        <DialogClose
          className={styles.dialogClose}
          render={
            <OverlayCloseButton
              aria-label={tr("Close reward claim")}
              disabled={stage === "pending" && !stale}
            />
          }
        />

        <AutoHeight>
          <div className={styles.dialogBody}>
            <span
              className={styles.claimIcon}
              data-success={stage === "success" || undefined}
            >
              {stage === "success" ? (
                <CheckCircle size={36} />
              ) : busy ? (
                <ClockCircle size={36} />
              ) : (
                <Gift size={36} />
              )}
            </span>
            <DialogTitle
              className={styles.dialogTitle}
              ref={titleRef}
              tabIndex={-1}
            >
              {tr(title)}
            </DialogTitle>
            <DialogDescription className={styles.dialogDescription}>
              {stale
                ? tr(
                    "Your account, network or available reward changed. Close this review and check the latest details.",
                  )
                : stage === "success"
                  ? tr("Your reward balance and claim history are up to date.")
                  : stage === "wallet"
                    ? tr("Approve the claim request to continue.")
                    : stage === "pending"
                      ? tr("Waiting for the claim confirmation.")
                      : stage === "rejected"
                        ? tr(
                            "Nothing was claimed. You can review your rewards and try again.",
                          )
                        : stage === "error"
                          ? tr(
                              "Your available reward is unchanged. Close this window and try again.",
                            )
                          : tr(
                              "Claim all available revenue to your connected wallet on Asset Chain.",
                            )}
            </DialogDescription>
            {!stale && (
              <div className={styles.claimTotal}>
                <strong className={styles.claimAmount}>
                  <AnimatedNumber value={formatRewardAmount(review.amount)} />{" "}
                  <span>xRWA</span>
                </strong>
                <RewardUsdValue
                  align="center"
                  amount={review.amount}
                  sample={review.source === "demo"}
                />
              </div>
            )}
            {!stale && stage === "review" && (
              <dl className={styles.reviewDetails}>
                <div>
                  <dt>{tr("Network")}</dt>
                  <dd>Asset Chain</dd>
                </div>
                <div>
                  <dt>{tr("Receive")}</dt>
                  <dd>{formatRewardAmount(review.amount)} xRWA</dd>
                </div>
                <div>
                  <dt>{tr("Wallet")}</dt>
                  <dd>
                    {review.account.slice(0, 6)}…{review.account.slice(-4)}
                  </dd>
                </div>
                <div>
                  <dt>{tr("Network fee")}</dt>
                  <dd>{tr("Shown by your wallet")}</dd>
                </div>
              </dl>
            )}
            <p aria-live="polite" className={styles.srStatus}>
              {tr(title)}
            </p>
          </div>
        </AutoHeight>
        <DialogActions layout="single">
          {stage === "review" && !stale ? (
            <Button onClick={submit}>
              {tr("Continue ")}
              <ArrowRight aria-hidden="true" size={16} />
            </Button>
          ) : (
            <DialogClose render={<Button disabled={busy && !stale} />}>
              {busy && !stale ? tr("Confirming…") : tr("Done")}
            </DialogClose>
          )}
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

export function TestnetRewardClaimDialog({
  claim,
  review,
  onClose,
}: {
  claim: TestnetRewardClaim;
  review?: TestnetRewardClaimReview;
  onClose: () => void;
}) {
  const { t: tr } = useLocale();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const operation = claim.operation;
  const status = operation?.status ?? "idle";
  const confirmed =
    operation?.receipt?.status === "confirmed" ? operation.receipt : undefined;
  const amounts =
    confirmed?.amounts ?? review?.amounts.filter(({ raw }) => raw > BigInt(0));
  const reviewing = status === "idle" && Boolean(review);
  const title = reviewing
    ? "Review your reward"
    : status === "wallet"
      ? "Confirm in your wallet"
      : status === "confirmed"
        ? "Reward claimed"
        : status === "pending"
          ? "Confirming your claim"
          : status === "unknown"
            ? "Checking your claim"
            : "Claim didn’t complete";
  const detail = reviewing
    ? "Claim all available rewards to your connected wallet on Asset Chain Testnet."
    : status === "wallet"
      ? "Approve the claim request to continue."
      : status === "confirmed"
        ? "Your wallet received these rewards on Asset Chain Testnet."
        : status === "pending"
          ? "Waiting for the claim confirmation."
          : status === "unknown"
            ? "The claim receipt couldn’t be verified yet."
            : status === "empty"
              ? "The transaction completed without a reward payout."
              : status === "reverted"
                ? "The claim reverted. Check its receipt before trying again."
                : (operation?.error ??
                  "Your claim couldn’t be submitted. Try again.");
  const url = operation?.record
    ? bridgeReceiptUrl({
        network: "assetchain",
        environment: "testnet",
        hash: operation.record.hash,
      })
    : undefined;
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open && status !== "wallet") onClose();
      }}
      open
    >
      <DialogContent className={styles.dialog} initialFocus={titleRef}>
        <DialogClose
          className={styles.dialogClose}
          render={
            <OverlayCloseButton
              aria-label={tr("Close reward claim")}
              disabled={status === "wallet"}
            />
          }
        />
        <AutoHeight>
          <div className={styles.dialogBody}>
            <span
              className={styles.claimIcon}
              data-success={status === "confirmed" || undefined}
            >
              {status === "confirmed" ? (
                <CheckCircle size={36} />
              ) : claim.watching || status === "wallet" ? (
                <ClockCircle size={36} />
              ) : (
                <Gift size={36} />
              )}
            </span>
            <DialogTitle
              className={styles.dialogTitle}
              ref={titleRef}
              tabIndex={-1}
            >
              {tr(title)}
            </DialogTitle>
            <DialogDescription className={styles.dialogDescription}>
              {tr(detail)}
            </DialogDescription>
            {amounts && (
              <div className={styles.claimTotal}>
                {amounts.map(({ token, amount, symbol }) => (
                  <strong className={styles.claimAmount} key={token}>
                    {amount} <span>{symbol}</span>
                  </strong>
                ))}
              </div>
            )}
            {reviewing && review && (
              <dl className={styles.reviewDetails}>
                <div>
                  <dt>{tr("Network")}</dt>
                  <dd>Asset Chain Testnet</dd>
                </div>
                <div>
                  <dt>{tr("Wallet")}</dt>
                  <dd title={review.account}>
                    {review.account.slice(0, 6)}…{review.account.slice(-4)}
                  </dd>
                </div>
                <div>
                  <dt>{tr("Network fee")}</dt>
                  <dd>{tr("Shown by your wallet")}</dd>
                </div>
              </dl>
            )}
            {url && (
              <a href={url} rel="noreferrer" target="_blank">
                {tr("View transaction")}
              </a>
            )}
            <p aria-live="polite" className={styles.srStatus}>
              {tr(title)}
            </p>
          </div>
        </AutoHeight>
        <DialogActions layout="single">
          {reviewing && review ? (
            <Button onClick={() => void claim.submit(review)}>
              {tr("Continue ")}
              <ArrowRight aria-hidden="true" size={16} />
            </Button>
          ) : (
            <DialogClose render={<Button disabled={status === "wallet"} />}>
              {tr(status === "wallet" ? "Confirming…" : "Done")}
            </DialogClose>
          )}
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

export function RewardAccessDialog({
  kind,
  onClose,
}: {
  kind: "network" | "verify";
  onClose: () => void;
}) {
  const { t: tr } = useLocale();

  const rewards = useCreatorReward();
  const demo = useLaunchpadDemo();
  const mode = useExecutionMode();
  const wallet = useWallet();
  const sessionKey = rewards.walletSessionKey ?? demo.sessionKey;
  const [session] = useState(sessionKey);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [state, setState] = useState<
    "ready" | "waiting" | "rejected" | "error"
  >("ready");
  const live = useRef({ demo, source: rewards.source, rewards, sessionKey });
  live.current = { demo, source: rewards.source, rewards, sessionKey };
  const serial = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(
    () => () => {
      ++serial.current;
      clearTimeout(timer.current);
    },
    [],
  );
  const current =
    sessionKey === session &&
    (mode === "demo"
      ? rewards.source === "demo"
      : mode === "testnet" &&
        !!rewards.account &&
        (kind === "network" ? !!wallet.provider : !!rewards.verifyWallet));
  const title = !current
    ? "Account changed"
    : kind === "network"
      ? mode === "testnet"
        ? "Switch to Asset Chain Testnet"
        : "Switch to Asset Chain"
      : "Verify your wallet";
  async function proceed() {
    if (!current || state === "waiting") return;
    const nonce = ++serial.current;
    setState("waiting");
    if (mode === "testnet") {
      try {
        if (kind === "network" && wallet.provider) {
          await requestAssetTestnetNetwork({
            provider: wallet.provider,
            isCurrent: () => live.current.sessionKey === session,
          });
        } else await rewards.verifyWallet?.();
        if (nonce === serial.current && live.current.sessionKey === session)
          onClose();
      } catch (error) {
        if (nonce === serial.current && live.current.sessionKey === session)
          setState(
            (error instanceof RewardSessionError &&
              error.code === "rejected") ||
              (error instanceof Error &&
                "code" in error &&
                error.code === "wallet-rejected")
              ? "rejected"
              : "error",
          );
      }
      return;
    }
    timer.current = setTimeout(() => {
      const value = live.current;
      if (
        nonce !== serial.current ||
        value.demo.sessionKey !== session ||
        value.source !== "demo"
      )
        return;
      if (kind === "network") {
        if (value.demo.networkOutcome === "rejected") {
          setState("rejected");
          return;
        }
        value.demo.setNetwork("assetchain");
      } else {
        if (value.demo.authOutcome !== "success") {
          setState(
            value.demo.authOutcome === "rejected" ? "rejected" : "error",
          );
          return;
        }
        value.demo.setAuthenticated(true);
      }
      onClose();
    }, 800);
  }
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
          render={<OverlayCloseButton aria-label={tr("Close reward access")} />}
        />

        <div className={styles.dialogBody}>
          <span className={styles.claimIcon}>
            <ShieldCheck aria-hidden="true" size={36} />
          </span>
          <DialogTitle
            className={styles.dialogTitle}
            ref={titleRef}
            tabIndex={-1}
          >
            {tr(title)}
          </DialogTitle>
          <DialogDescription className={styles.dialogDescription}>
            {!current
              ? tr("Close this window to continue with the current account.")
              : state === "rejected"
                ? tr(
                    "The request was declined. Your reward balance is unchanged.",
                  )
                : state === "error"
                  ? tr("Verification didn’t complete. Please try again.")
                  : mode === "testnet"
                    ? kind === "network"
                      ? tr(
                          "Creator Reward claims are available on Asset Chain Testnet.",
                        )
                      : tr(
                          "Verify wallet ownership to load your private reward and referral records.",
                        )
                    : kind === "network"
                      ? tr(
                          "Creator Reward claims are available on Asset Chain.",
                        )
                      : tr(
                          "Confirm ownership once. Your valid wallet session will be reused for later claims and trades.",
                        )}
          </DialogDescription>
          <p aria-live="polite" className={styles.muted}>
            {state === "waiting" ? tr("Waiting for your wallet…") : ""}
          </p>
        </div>
        <DialogActions layout="single">
          {current ? (
            <Button disabled={state === "waiting"} onClick={proceed}>
              {state === "waiting"
                ? tr("Waiting…")
                : state === "ready"
                  ? tr("Continue")
                  : tr("Try again")}
              <ArrowRight aria-hidden="true" size={16} />
            </Button>
          ) : (
            <DialogClose render={<Button />}>{tr("Done")}</DialogClose>
          )}
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
