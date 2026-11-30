"use client";

import { ArrowRight } from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import { Logout2 } from "@solar-icons/react-perf/category/arrows-action/BoldDuotone";
import { Wallet } from "@solar-icons/react-perf/category/money/BoldDuotone";
import { ShieldCheck } from "@solar-icons/react-perf/category/security/BoldDuotone";
import { Copy } from "@solar-icons/react-perf/category/ui/BoldDuotone";
import {
  type ComponentProps,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { useRewardAccount } from "@/features/creator-reward/reward-session-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useProfileIdentity } from "@/features/profile/use-profile-identity";
import { useTestnetProfile } from "@/features/profile/use-testnet-profile";
import {
  type AccountPortfolioSnapshot,
  accountPortfolioDisplay,
} from "@/lib/account-portfolio";
import { creatorPresentation } from "@/lib/creator-presentation";
import { generateWalletAvatar } from "@/lib/generate-avatar";
import { cn } from "@/lib/utils";
import { WALLET_OPTIONS, type WalletId } from "@/lib/wallet/provider";
import { WALLET_AUTH_COPY } from "@/lib/wallet-auth-copy";
import styles from "./connected-account-control.module.css";
import { useWallet } from "./wallet-provider";

type Props = {
  address: string;
  walletId: WalletId;
  source?: "wallet" | "demo";
  displayName?: string;
  portfolio?: AccountPortfolioSnapshot;
  onDisconnect: () => void;
  buttonClassName?: string;
  buttonSize?: ComponentProps<typeof Button>["size"];
  compactOnMobile?: boolean;
  triggerRef: RefObject<HTMLButtonElement | null>;
};

/** Account identity is independent from the wallet provider used to connect it. */
export function ConnectedAccountControl(props: Props) {
  return (
    <AccountSession
      {...props}
      key={`${props.source}:${props.walletId}:${props.address.toLowerCase()}`}
    />
  );
}

function AccountSession({
  address,
  walletId,
  source = "wallet",
  displayName,
  portfolio,
  onDisconnect,
  buttonClassName,
  buttonSize = "sm",
  compactOnMobile = false,
  triggerRef,
}: Props) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const copySerial = useRef(0);
  const mode = useExecutionMode();
  const testnet = source === "wallet" && mode === "testnet";
  const wallet = useWallet();
  const auth = useRewardAccount();
  const canVerify =
    testnet &&
    auth &&
    !auth.authenticated &&
    wallet.requiredNetwork &&
    !wallet.networkMismatch &&
    wallet.address?.toLowerCase() === address.toLowerCase();
  const localIdentity = useProfileIdentity(address, source);
  const testnetIdentity = useTestnetProfile(address, testnet);
  const savedIdentity = testnet
    ? testnetIdentity.record?.profile
    : localIdentity;
  const identity = creatorPresentation({
    address,
    source,
    trustedDisplayName: displayName ?? savedIdentity?.displayName,
  });
  const avatar =
    savedIdentity?.avatar ??
    generateWalletAvatar(identity.avatarSeed, 120, undefined, "circle");
  const portfolioDisplay =
    source === "wallet" && portfolio?.source !== "live"
      ? undefined
      : accountPortfolioDisplay(portfolio);
  const flatChange =
    portfolioDisplay?.direction === "neutral" &&
    portfolioDisplay.percentage !== undefined;
  const provider =
    WALLET_OPTIONS.find((option) => option.id === walletId)?.name ??
    t("Wallet");
  useEffect(
    () => () => {
      ++copySerial.current;
    },
    [],
  );
  const changeOpen = (next: boolean) => {
    if (!next) {
      ++copySerial.current;
      setCopyStatus("");
    }
    setOpen(next);
  };
  const trigger = (
    <Button
      aria-label={`${t("Profile")}: ${identity.label} · ${address}`}
      className={cn(
        styles.trigger,
        buttonClassName,
        compactOnMobile && styles.compact,
      )}
      data-connected-wallet="true"
      ref={triggerRef}
      size={buttonSize}
      variant="secondary"
    >
      <ImageComponent
        alt=""
        className={styles.triggerAvatar}
        height={27}
        src={avatar}
        width={27}
      />

      <span className={styles.triggerLabel}>{identity.label}</span>
    </Button>
  );

  const body = (
    <div className={styles.body}>
      <Link
        aria-label={`${t("View profile")}: ${identity.displayName ? `${identity.displayName} · ` : ""}${address}`}
        className={styles.profileCard}
        href={identity.profileHref}
        onClick={() => changeOpen(false)}
      >
        <div className={styles.profileRow}>
          <ImageComponent
            alt=""
            className={styles.avatar}
            height={52}
            src={avatar}
            width={52}
          />

          <span className={styles.identity}>
            <strong>{identity.label}</strong>
            {identity.displayName ? <span>{identity.shortAddress}</span> : null}
          </span>
          <ArrowRight
            aria-hidden="true"
            className={styles.profileArrow}
            size={18}
          />
        </div>
        <div className={styles.portfolio}>
          <span className={styles.balanceLabel}>{t("Balance")}</span>
          <strong
            className={cn(
              styles.balance,
              !portfolioDisplay && styles.unavailable,
            )}
          >
            {portfolioDisplay ? (
              <AnimatedNumber value={portfolioDisplay.total} />
            ) : (
              t("Unavailable")
            )}
          </strong>
          <div className={styles.pnl}>
            <span className={styles.pnlLabel}>{t("24h P&L")}</span>
            <span
              className={styles.pnlValue}
              data-direction={portfolioDisplay?.direction}
              data-flat={flatChange || undefined}
            >
              {flatChange ? (
                "0%"
              ) : portfolioDisplay?.pnl !== undefined ? (
                <AnimatedNumber
                  value={`${portfolioDisplay.pnl}${portfolioDisplay.percentage ? ` (${portfolioDisplay.percentage})` : ""}`}
                />
              ) : (
                <>
                  <span aria-hidden="true">—</span>
                  <span className="sr-only">{t("Not enough history")}</span>
                </>
              )}
            </span>
          </div>
        </div>
      </Link>
      <p className={styles.provider}>
        <Wallet aria-hidden="true" size={16} />
        <span>
          {source === "demo"
            ? `${t("Sample wallet")} · ${provider}`
            : `${t("Connected via")} ${provider}`}
        </span>
      </p>
      <div className={styles.actions}>
        {canVerify && auth && (
          <>
            <Button
              disabled={auth.verifying}
              onClick={() => void auth.verifyWallet().catch(() => {})}
              size="sm"
              type="button"
              variant="secondary"
            >
              <ShieldCheck aria-hidden="true" size={16} />
              <span aria-live="polite">
                {t(
                  auth.verifying
                    ? WALLET_AUTH_COPY.verifying
                    : WALLET_AUTH_COPY.action,
                )}
              </span>
            </Button>
            {auth.error && (
              <output className="text-muted-foreground text-xs">
                {t(auth.error)}
              </output>
            )}
          </>
        )}
        <button
          className={cn(styles.action, styles.copy)}
          onClick={async () => {
            const serial = ++copySerial.current;
            try {
              await navigator.clipboard.writeText(address);
              if (serial === copySerial.current)
                setCopyStatus(t("Address copied"));
            } catch {
              if (serial === copySerial.current)
                setCopyStatus(t("Could not copy address"));
            }
          }}
          type="button"
        >
          <Copy aria-hidden="true" size={16} />
          <span aria-live="polite">{copyStatus || t("Copy address")}</span>
        </button>
        <button
          className={cn(styles.action, styles.disconnect)}
          onClick={() => {
            changeOpen(false);
            onDisconnect();
            window.requestAnimationFrame(() =>
              triggerRef.current?.focus({ preventScroll: true }),
            );
          }}
          type="button"
        >
          <Logout2 aria-hidden="true" size={16} />
          {t("Disconnect")}
        </button>
      </div>
    </div>
  );

  return (
    <ResponsivePanel
      onOpenChange={changeOpen}
      open={open}
      title={t("Profile")}
      trigger={trigger}
    >
      {body}
    </ResponsivePanel>
  );
}
