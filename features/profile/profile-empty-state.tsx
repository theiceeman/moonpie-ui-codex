"use client";

import {
  Gift,
  Layers,
  Rocket2,
  Star,
  Wallet,
} from "@solar-icons/react-perf/BoldDuotone";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { Button, buttonVariants } from "@/components/ui/button";
import styles from "./profile-workspace.module.css";

export function ProfileEmptyState({
  kind,
  ownAccount,
  chainName,
  launchHref,
  unavailable = false,
  onRetry,
}: {
  kind: "created" | "holdings" | "favorites" | "rewards";
  ownAccount: boolean;
  chainName: string;
  launchHref: string;
  unavailable?: boolean;
  onRetry?: () => void;
}) {
  const { t } = useLocale();
  const Icon =
    kind === "created"
      ? Rocket2
      : kind === "holdings"
        ? Wallet
        : kind === "rewards"
          ? Gift
          : Star;
  const title =
    kind === "created"
      ? "No tokens created yet"
      : kind === "holdings"
        ? ownAccount
          ? "Your holdings belong here"
          : "Holdings aren’t shared here"
        : kind === "rewards"
          ? "Creator rewards"
          : ownAccount
            ? "Your wishlist is empty"
            : "This wishlist is private";
  const description =
    kind === "created"
      ? ownAccount
        ? chainName === "all chains"
          ? t("Launch your first token and make it yours.")
          : t("Launch your first token on {chain} and make it yours.", {
              chain: chainName,
            })
        : chainName === "all chains"
          ? t("This wallet hasn’t created any tokens yet.")
          : t("This wallet hasn’t created any tokens on {chain} yet.", {
              chain: chainName,
            })
      : kind === "holdings"
        ? ownAccount
          ? "Your wallet’s tokens and their trading value will appear here when balances are available."
          : "Connect with this wallet to view its holdings."
        : kind === "rewards"
          ? "Claimable creator rewards will appear here when reward data is available."
          : ownAccount
            ? "Save the tokens you like while exploring. You’ll find them here."
            : "Saved tokens are visible in the connected wallet’s own profile.";
  return (
    <div className={styles.empty}>
      <span className={styles.emptyIcon}>
        <Icon aria-hidden="true" size={24} />
      </span>
      <h3>{t(unavailable ? "Token data is unavailable" : title)}</h3>
      <p>
        {t(unavailable ? "Token data could not be verified." : description)}
      </p>
      {unavailable && onRetry && (
        <Button onClick={onRetry} size="sm" variant="secondary">
          {t("Retry")}
        </Button>
      )}
      {(kind === "created" && ownAccount) ||
      (kind === "favorites" && ownAccount) ? (
        <Link
          className={buttonVariants({
            variant: kind === "created" ? "default" : "secondary",
            size: "sm",
          })}
          href={kind === "created" ? launchHref : "/"}
        >
          {kind === "created" ? (
            <Rocket2 aria-hidden="true" size={16} />
          ) : (
            <Layers aria-hidden="true" size={16} />
          )}
          {t(kind === "created" ? "Launch token" : "Explore tokens")}
        </Link>
      ) : null}
    </div>
  );
}
