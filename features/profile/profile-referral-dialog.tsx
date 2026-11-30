"use client";

import { Copy, LinkRound } from "@solar-icons/react-perf/BoldDuotone";
import { useEffect, useId, useRef, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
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
import { useCreatorReward } from "@/features/creator-reward/creator-reward-provider";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { profileReferralUrl } from "@/lib/profile-referral";
import styles from "./profile-referral-dialog.module.css";

export function ProfileReferralDialog({
  address,
  source,
  open,
  onOpenChange,
}: {
  address: string;
  source: "demo" | "wallet";
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t: tr } = useLocale();

  const rewards = useCreatorReward();
  const demo = useLaunchpadDemo();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const id = useId();
  const [origin, setOrigin] = useState("");
  const copySerial = useRef(0);
  const matchingAccount =
    source === rewards.source &&
    rewards.account?.toLowerCase() === address.toLowerCase() &&
    rewards.accountData?.account.toLowerCase() === address.toLowerCase();
  const canShare =
    matchingAccount &&
    (source === "demo"
      ? demo.authenticated && demo.isAuthenticated()
      : rewards.walletAuthenticated);
  const referral =
    canShare && rewards.accountData?.referralCode
      ? profileReferralUrl(origin, rewards.accountData.referralCode)
      : undefined;
  const contextKey = `${rewards.walletSessionKey ?? demo.sessionKey}:${rewards.generation}`;
  const current = useRef({
    address,
    source,
    open,
    referral,
    contextKey,
    canShare,
  });
  current.current = { address, source, open, referral, contextKey, canShare };
  const { toast } = useToast();
  useEffect(() => {
    ++copySerial.current;
    if (open) setOrigin(window.location.origin);
    return () => {
      ++copySerial.current;
    };
  }, [open]);
  const loading = rewards.loadState === "loading";
  return (
    <Dialog
      onOpenChange={(next) => {
        ++copySerial.current;
        onOpenChange(next);
      }}
      open={open}
    >
      <DialogContent className={styles.dialog} initialFocus={titleRef}>
        <DialogClose
          render={
            <OverlayCloseButton
              aria-label={tr("Close referral link")}
              className={styles.close}
            />
          }
        />

        <div className={styles.body}>
          <header className={styles.header}>
            <span className={styles.icon}>
              <LinkRound aria-hidden="true" size={24} />
            </span>
            <DialogTitle className={styles.title} ref={titleRef} tabIndex={-1}>
              {tr("Share your referral link")}
            </DialogTitle>
            <DialogDescription className={styles.description}>
              {referral
                ? tr("Bring your crew to MoonPie. Copy your link to share.")
                : loading
                  ? tr("Your referral link is loading.")
                  : matchingAccount
                    ? tr(
                        "Verify your wallet in Creator Reward to share your referral link.",
                      )
                    : tr(
                        "Your referral link will appear when your verified account’s referral details are available.",
                      )}
            </DialogDescription>
          </header>
          {referral && (
            <div className={styles.field}>
              <label htmlFor={`${id}-link`}>{tr("Referral link")}</label>
              <Input
                id={`${id}-link`}
                readOnly
                value={referral}
                variant="modal"
              />
            </div>
          )}
          {loading && (
            <LoadingRegion
              className={styles.field}
              label={tr("Loading referral link")}
            >
              <Skeleton className="h-4 w-24 rounded-full" />
              <Skeleton className="h-10 w-full rounded-full" />
            </LoadingRegion>
          )}
        </div>
        <DialogActions className={styles.actions} layout="single">
          {referral ? (
            <Button
              onClick={async () => {
                const serial = ++copySerial.current;
                const stillCurrent = () =>
                  serial === copySerial.current &&
                  current.current.open &&
                  current.current.address === address &&
                  current.current.source === source &&
                  current.current.referral === referral &&
                  current.current.contextKey === contextKey &&
                  current.current.canShare &&
                  (source !== "demo" || demo.isAuthenticated());
                try {
                  if (!stillCurrent()) return;
                  await navigator.clipboard.writeText(referral);
                  if (!stillCurrent()) return;
                  toast({
                    title: "Referral link copied",
                    variant: "success",
                  });
                } catch {
                  if (!stillCurrent()) return;
                  toast({
                    title: "Could not copy referral link",
                    variant: "error",
                  });
                }
              }}
              size="sm"
            >
              <Copy aria-hidden="true" size={16} />
              {tr("Copy link")}
            </Button>
          ) : (
            <Link className={buttonVariants({ size: "sm" })} href="/reward">
              {tr("View Creator Reward")}
            </Link>
          )}
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}
