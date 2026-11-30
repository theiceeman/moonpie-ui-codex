"use client";

import {
  ArrowLeft,
  ArrowRight,
} from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import { Wallet } from "@solar-icons/react-perf/category/money/BoldDuotone";
import { Magnifer } from "@solar-icons/react-perf/category/search/BoldDuotone";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Image from "next/image";
import {
  type ComponentProps,
  type ReactElement,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { InfoNotice } from "@/components/ui/info-notice";
import { Input } from "@/components/ui/input";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import { PRODUCT_LINKS } from "@/constants/links";
import { useRewardAccount } from "@/features/creator-reward/reward-session-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useOptionalTestnetPortfolio } from "@/features/profile/testnet-portfolio-provider";
import { cn } from "@/lib/utils";
import type { WalletConnectionStep } from "@/lib/wallet/network";
import {
  WALLET_OPTIONS,
  type WalletId,
  walletErrorMessage,
} from "@/lib/wallet/provider";
import { WALLET_AUTH_COPY } from "@/lib/wallet-auth-copy";
import { ConnectedAccountControl } from "./connected-account-control";
import styles from "./wallet-control.module.css";
import { useWallet } from "./wallet-provider";

type SelectionStage = "select" | "more";
type Stage = SelectionStage | "request" | "error" | "verify";
const verificationTitles = {
  confirming: WALLET_AUTH_COPY.pending,
  verifying: WALLET_AUTH_COPY.verifying,
  verified: WALLET_AUTH_COPY.verifying,
  declined: WALLET_AUTH_COPY.declined,
  cancelled: WALLET_AUTH_COPY.cancelled,
  failed: WALLET_AUTH_COPY.failed,
};

function WalletIcon({ id, size = 32 }: { id: WalletId; size?: number }) {
  const option = WALLET_OPTIONS.find((wallet) => wallet.id === id);
  const iconClass =
    "inline-flex shrink-0 items-center justify-center rounded-full bg-white";
  const artworkSize = id === "metamask" ? size : Math.round(size * 0.72);
  if (option) {
    return (
      <span className={iconClass} style={{ width: size, height: size }}>
        <Image
          alt=""
          className="shrink-0 object-contain"
          height={artworkSize}
          src={option.icon}
          style={{ width: artworkSize, height: artworkSize }}
          width={artworkSize}
        />
      </span>
    );
  }
  return null;
}

function WalletOption({
  option,
  detected,
  disabled,
  onChoose,
}: {
  option: (typeof WALLET_OPTIONS)[number];
  detected: boolean;
  disabled?: boolean;
  onChoose: (id: WalletId) => void;
}) {
  const { t: tr } = useLocale();

  return (
    <button
      className="wallet-option group/wallet flex min-h-[54px] w-full shrink-0 items-center justify-between gap-2 rounded-full border border-border px-4 text-left focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60"
      disabled={disabled}
      onClick={() => onChoose(option.id)}
      type="button"
    >
      <span className="flex min-w-0 items-center gap-[10px]">
        <WalletIcon id={option.id} />
        <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 py-2">
          <span className="whitespace-nowrap font-medium text-card-foreground text-sm">
            {option.name}
          </span>
          {detected && (
            <span className="rounded-full bg-(--success)/12 px-1.5 py-0.5 font-medium text-(--success-text) text-[10px] leading-none">
              {tr("Detected")}
            </span>
          )}
          {disabled && (
            <span className="text-muted-foreground text-xs">
              {tr("Unavailable")}
            </span>
          )}
        </span>
      </span>
      <ArrowRight
        aria-hidden="true"
        className="wallet-option-arrow shrink-0"
        size={16}
      />
    </button>
  );
}

export default function WalletControl({
  buttonClassName,
  buttonSize = "sm",
  disconnectedLabel,
  compactOnMobile = false,
  controlRef,
  renderTrigger,
}: {
  buttonClassName?: string;
  buttonSize?: ComponentProps<typeof Button>["size"];
  disconnectedLabel?: string;
  compactOnMobile?: boolean;
  controlRef?: RefObject<HTMLButtonElement | null> /** Compose a custom disconnected trigger without duplicating the wallet flow. */;
  renderTrigger?: ReactElement;
}) {
  const { t: tr } = useLocale();

  const connectLabel = tr(disconnectedLabel ?? "Connect Wallet");
  const mode = useExecutionMode();
  const auth = useRewardAccount();
  const portfolio = useOptionalTestnetPortfolio();
  const liveBalance = portfolio?.snapshot?.portfolio;
  const {
    address,
    walletId,
    available,
    connect,
    cancelPending,
    disconnect,
    requiredNetwork,
    networkMismatch,
    connecting,
    walletConnectAvailable,
  } = useWallet();
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<Stage>("select");
  const [selected, setSelected] = useState<WalletId>("metamask");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [step, setStep] = useState<WalletConnectionStep>("requesting-accounts");
  const [direction, setDirection] = useState(1);
  const [pairingUri, setPairingUri] = useState<string>();
  const [qrImage, setQrImage] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [verificationId, setVerificationId] = useState<number>();
  const verification =
    auth?.connectionVerification?.id === verificationId
      ? auth?.connectionVerification?.status
      : undefined;
  const requestId = useRef(0);
  const selectionStage = useRef<SelectionStage>("select");
  const animation = useOptionalAnimationPreferences();
  const reduceMotion = useReducedMotion();
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const triggerRef = controlRef ?? internalTriggerRef;
  useEffect(() => {
    if (stage === "verify" && verification === "verified") setOpen(false);
  }, [stage, verification]);
  const focusStageTitle = useCallback((node: HTMLElement | null) => {
    node
      ?.closest('[data-slot="dialog-popup"]')
      ?.scrollTo({ top: 0, behavior: "instant" });
    node?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    setQrImage(undefined);
    if (!pairingUri) return;
    let active = true;
    void import("qrcode")
      .then((qr) => qr.toDataURL(pairingUri, { width: 184, margin: 2 }))
      .then((data) => {
        if (active) setQrImage(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pairingUri]);

  const go = (next: Stage, back = false) => {
    setDirection(back ? -1 : 1);
    setStage(next);
  };
  const backToWallets = () => {
    requestId.current++;
    cancelPending();
    setPairingUri(undefined);
    go(selectionStage.current, true);
  };

  const choose = async (id: WalletId, origin?: SelectionStage) => {
    if (mode === "mainnet") return;
    if (origin) selectionStage.current = origin;
    const attempt = ++requestId.current;
    setVerificationId(undefined);
    setPairingUri(undefined);
    setCopied(false);
    setSelected(id);
    if (id === "walletconnect" ? !walletConnectAvailable : !available[id]) {
      setMessage(
        `${WALLET_OPTIONS.find((option) => option.id === id)?.name} was not found in this browser.`,
      );
      go("error");
      return;
    }
    setStep("requesting-accounts");
    go("request");
    try {
      const verification = await connect(id, {
        verifyOwnership: mode === "testnet" && !address && Boolean(auth),
        onStep: (next) => {
          if (attempt === requestId.current) setStep(next);
        },
        onPairingUri: (uri) => {
          if (attempt === requestId.current) setPairingUri(uri);
        },
      });
      if (attempt === requestId.current) {
        setPairingUri(undefined);
        if (verification === undefined) setOpen(false);
        else {
          setVerificationId(verification);
          go("verify");
        }
      }
    } catch (error) {
      if (attempt !== requestId.current) return;
      if (
        error instanceof Error &&
        error.message === "wallet-request-cancelled"
      ) {
        backToWallets();
        return;
      }
      setMessage(walletErrorMessage(error));
      setPairingUri(undefined);
      go("error");
    }
  };

  const selectedOption = WALLET_OPTIONS.find(
    (option) => option.id === selected,
  );
  const extraWallets = WALLET_OPTIONS.slice(3).filter(
    (option) => mode === "testnet" || option.id !== "walletconnect",
  );
  const query = search.trim().toLowerCase();
  const visibleWallets = query
    ? [...WALLET_OPTIONS.slice(0, 3), ...extraWallets].filter((option) =>
        option.name.toLowerCase().includes(query),
      )
    : extraWallets;
  const previewWallets = ["walletconnect", "trust", "rabby", "coinbase"]
    .flatMap((id) => extraWallets.filter((option) => option.id === id))
    .slice(0, 3);
  const retryable =
    selected === "walletconnect"
      ? walletConnectAvailable
      : Boolean(available[selected]);
  const verificationMessage =
    verification === "declined"
      ? "The wallet verification request was declined."
      : verification === "cancelled"
        ? "The selected wallet changed. Verify your current wallet again."
        : verification === "failed"
          ? "Wallet verification could not be completed. Try again."
          : undefined;
  const statusTitle =
    stage === "error"
      ? "Wallet connection error"
      : stage === "verify"
        ? verificationTitles[verification ?? "verifying"]
        : pairingUri
          ? "WalletConnect"
          : step === "adding-network"
            ? "Adding network…"
            : step === "switching-network"
              ? "Switching wallet network…"
              : "Requesting connection";
  const statusLabel =
    statusTitle === "WalletConnect" ? statusTitle : tr(statusTitle);
  const stageMotion =
    reduceMotion || animation?.allowed("entrances") === false
      ? {
          initial: false as const,
          animate: {},
          exit: {},
          transition: { duration: 0 },
        }
      : {
          custom: direction,
          initial: "enter",
          animate: "settled",
          exit: "exit",
          variants: {
            enter: (motionDirection: number) => ({
              x: `${100 * motionDirection}%`,
            }),
            settled: { x: 0 },
            exit: (motionDirection: number) => ({
              x: `${-100 * motionDirection}%`,
              pointerEvents: "none" as const,
            }),
          },
          transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const },
        };

  if (mode === "mainnet")
    return (
      <Button
        className={buttonClassName}
        disabled
        size={buttonSize}
        type="button"
      >
        {tr("Mainnet is not enabled")}
      </Button>
    );
  return (
    <>
      {address && walletId ? (
        <span className="inline-flex shrink-0 items-center gap-2">
          <ConnectedAccountControl
            address={address}
            buttonClassName={buttonClassName}
            buttonSize={buttonSize}
            compactOnMobile={compactOnMobile}
            onDisconnect={disconnect}
            portfolio={
              mode === "testnet" &&
              portfolio?.account === address.toLowerCase() &&
              liveBalance?.source === "live"
                ? {
                    ...liveBalance,
                    performance24h: portfolio.history?.portfolio,
                  }
                : undefined
            }
            triggerRef={triggerRef}
            walletId={walletId}
          />
          {networkMismatch && (
            <Button
              aria-expanded={open}
              aria-haspopup="dialog"
              aria-label={tr("Switch wallet to {network}", {
                network: requiredNetwork?.chainName ?? tr("Network"),
              })}
              className={cn(
                buttonClassName,
                compactOnMobile &&
                  "max-sm:size-9 max-sm:justify-center max-sm:px-0",
              )}
              disabled={connecting}
              onClick={() => {
                setOpen(true);
                void choose(walletId);
              }}
              size={buttonSize}
            >
              {compactOnMobile && (
                <ArrowRight
                  aria-hidden="true"
                  className="size-[18px] sm:hidden"
                />
              )}
              <span className={compactOnMobile ? "max-sm:hidden" : undefined}>
                {connecting
                  ? tr("Switching wallet network…")
                  : tr("Select network")}
              </span>
            </Button>
          )}
        </span>
      ) : (
        <Button
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label={connectLabel}
          className={cn(
            buttonClassName,
            compactOnMobile &&
              "max-sm:size-9 max-sm:justify-center max-sm:px-0",
          )}
          onClick={() => {
            setStage("select");
            selectionStage.current = "select";
            setOpen(true);
          }}
          ref={triggerRef}
          render={renderTrigger}
          size={buttonSize}
        >
          {compactOnMobile && (
            <Wallet aria-hidden="true" className="size-[18px] sm:hidden" />
          )}
          <span className={compactOnMobile ? "max-sm:hidden" : undefined}>
            {connectLabel}
          </span>
        </Button>
      )}

      <Dialog
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) {
            requestId.current++;
            setPairingUri(undefined);
            cancelPending();
          }
        }}
        onOpenChangeComplete={(next) => {
          if (!next) {
            setStage("select");
            setSearch("");
            selectionStage.current = "select";
          }
        }}
        open={open}
      >
        <DialogContent
          aria-label={
            stage === "select"
              ? tr("Connect Wallet")
              : stage === "more"
                ? tr("More wallets")
                : statusLabel
          }
          className={cn(
            "wallet-dialog w-[min(453px,calc(100vw-2rem))] rounded-(--radius-panel) border border-border bg-card text-card-foreground",
            styles.popup,
          )}
          finalFocus={triggerRef}
          mobileSheet
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-3 h-1 w-9 shrink-0 rounded-full bg-foreground/25 md:hidden"
          />

          <AutoHeight className={styles.flow}>
            <AnimatePresence
              custom={direction}
              initial={false}
              mode="popLayout"
            >
              {stage === "select" ? (
                <motion.div
                  className="flex flex-col px-6 pt-6 pb-[max(20px,env(safe-area-inset-bottom))] md:px-[30px]"
                  key="select"
                  {...stageMotion}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <DialogTitle
                        className="font-semibold text-card-foreground text-xl tracking-[0.2px] outline-none"
                        ref={focusStageTitle}
                        tabIndex={-1}
                      >
                        {tr("Connect Wallet")}
                      </DialogTitle>
                      <DialogDescription className="mt-2 font-normal text-muted-foreground text-xs tracking-[0.12px]">
                        {tr("Link your wallet to unlock all features.")}
                      </DialogDescription>
                    </div>
                    <DialogClose
                      render={
                        <OverlayCloseButton
                          aria-label={tr("Close wallet dialog")}
                        />
                      }
                    />
                  </div>
                  <div className="mt-7 flex flex-col gap-[10px] pt-2">
                    {WALLET_OPTIONS.slice(0, 3).map((option) => (
                      <WalletOption
                        detected={Boolean(available[option.id])}
                        key={option.id}
                        onChoose={(id) => void choose(id, "select")}
                        option={option}
                      />
                    ))}
                    <button
                      className={cn(
                        "wallet-option flex min-h-[54px] w-full items-center justify-between gap-3 rounded-full border border-border px-4 text-left font-medium text-sm focus-visible:outline-2 focus-visible:outline-ring",
                        styles.moreRow,
                      )}
                      onClick={() => go("more")}
                      type="button"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className="inline-flex shrink-0 gap-1"
                        >
                          {previewWallets.map((option) => (
                            <WalletIcon
                              id={option.id}
                              key={option.id}
                              size={22}
                            />
                          ))}
                        </span>
                        <span>{tr("More wallets")}</span>
                      </span>
                      <ArrowRight
                        aria-hidden="true"
                        className="wallet-option-arrow shrink-0"
                        size={16}
                      />
                    </button>
                  </div>
                  <p className="mx-auto pt-5 text-center text-[11px] text-muted-foreground leading-[1.35]">
                    {tr("By connecting a wallet, you agree to MoonPie's")}{" "}
                    <a
                      className="underline underline-offset-2 hover:text-card-foreground"
                      href={PRODUCT_LINKS.terms}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      {tr("Terms of Service")}
                    </a>
                    .
                  </p>
                </motion.div>
              ) : stage === "more" ? (
                <motion.div
                  className="flex flex-col px-6 pt-6 pb-[max(20px,env(safe-area-inset-bottom))] md:px-[30px]"
                  key="more"
                  {...stageMotion}
                >
                  <div className="flex items-center gap-3">
                    <Button
                      aria-label={tr("Back to wallet selection")}
                      onClick={() => go("select", true)}
                      size="icon"
                      variant="secondary"
                    >
                      <ArrowLeft aria-hidden="true" size={20} />
                    </Button>
                    <DialogTitle
                      className="min-w-0 flex-1 font-semibold text-card-foreground text-xl outline-none"
                      ref={focusStageTitle}
                      tabIndex={-1}
                    >
                      {tr("More wallets")}
                    </DialogTitle>
                    <DialogClose
                      render={
                        <OverlayCloseButton
                          aria-label={tr("Close wallet dialog")}
                        />
                      }
                    />
                  </div>
                  <DialogDescription className="sr-only">
                    {tr("Search supported wallets and choose one to connect.")}
                  </DialogDescription>
                  <div className="relative mt-6">
                    <Magnifer
                      aria-hidden="true"
                      className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted-foreground"
                      size={18}
                    />

                    <Input
                      aria-label={tr("Search wallets")}
                      autoComplete="off"
                      className="h-11 rounded-full py-2 pr-4 pl-11 text-sm"
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder={tr("Search wallets")}
                      type="search"
                      value={search}
                    />
                  </div>
                  <div className="mt-4">
                    <ul className="grid list-none gap-[10px] p-0">
                      {visibleWallets.map((option) => (
                        <li key={option.id}>
                          <WalletOption
                            detected={Boolean(available[option.id])}
                            disabled={
                              option.id === "walletconnect" &&
                              !walletConnectAvailable
                            }
                            onChoose={(id) => void choose(id, "more")}
                            option={option}
                          />
                        </li>
                      ))}
                    </ul>
                    {visibleWallets.length === 0 ? (
                      <output className="block py-8 text-center text-muted-foreground text-sm">
                        {tr("No wallets found.")}
                      </output>
                    ) : null}
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  className={styles.statusPanel}
                  key={stage}
                  {...stageMotion}
                >
                  <DialogClose
                    className="absolute top-6 right-6"
                    render={
                      <OverlayCloseButton
                        aria-label={tr("Close wallet dialog")}
                      />
                    }
                  />

                  <DialogTitle
                    aria-live="polite"
                    className="font-semibold text-card-foreground text-xl outline-none"
                    ref={focusStageTitle}
                    tabIndex={-1}
                  >
                    {statusLabel}
                  </DialogTitle>
                  <div
                    className={cn(styles.statusMark, "order-first")}
                    data-motion-disabled={
                      Boolean(
                        reduceMotion || animation?.allowed("updates") === false,
                      ) || undefined
                    }
                    data-pending={
                      stage === "request" ||
                      (stage === "verify" && !verificationMessage) ||
                      undefined
                    }
                  >
                    <WalletIcon id={selected} size={66} />
                    <span className="absolute right-[-4px] bottom-[-6px] flex size-10 items-center justify-center rounded-full border-2 border-card bg-muted">
                      <Image
                        alt=""
                        height={24}
                        src="/assets/icons/moonpieIcon.svg"
                        width={24}
                      />
                    </span>
                  </div>
                  <DialogDescription
                    className={
                      stage === "error" || verificationMessage
                        ? "mt-3 max-w-[320px] text-left"
                        : "mt-2 max-w-[280px] text-[13px] text-muted-foreground leading-[1.35]"
                    }
                    render={
                      stage === "error" || verificationMessage ? (
                        <InfoNotice variant="warning" />
                      ) : undefined
                    }
                  >
                    {stage === "error"
                      ? tr(message)
                      : stage === "verify"
                        ? tr(verificationMessage ?? WALLET_AUTH_COPY.prompt)
                        : pairingUri
                          ? tr("Scan this code with your wallet.")
                          : selected === "walletconnect" ||
                              step === "adding-network" ||
                              step === "switching-network" ||
                              step === "checking-connection"
                            ? (requiredNetwork?.chainName ??
                              selectedOption?.name)
                            : tr("Open {value0} to connect your wallet.", {
                                value0: selectedOption?.name ?? tr("Wallet"),
                              })}
                  </DialogDescription>
                  {stage === "request" && pairingUri && qrImage && (
                    <div className={styles.qr}>
                      <Image
                        alt={tr("WalletConnect QR code")}
                        height={184}
                        src={qrImage}
                        unoptimized
                        width={184}
                      />
                    </div>
                  )}
                  <div className={styles.actions}>
                    {stage === "verify" ? (
                      <DialogClose
                        render={<Button size="sm" variant="secondary" />}
                      >
                        {tr(verificationMessage ? "Continue" : "Close")}
                      </DialogClose>
                    ) : (
                      <Button
                        aria-label={tr(
                          selectionStage.current === "more"
                            ? "Back to more wallets"
                            : "Back to wallet selection",
                        )}
                        onClick={backToWallets}
                        size="sm"
                        variant="secondary"
                      >
                        <ArrowLeft aria-hidden="true" size={16} />
                        {tr("Back")}
                      </Button>
                    )}
                    {stage === "error" && (
                      <Button
                        onClick={() =>
                          retryable
                            ? void choose(selected)
                            : window.open(
                                selectedOption?.installUrl,
                                "_blank",
                                "noopener,noreferrer",
                              )
                        }
                        size="sm"
                      >
                        {retryable
                          ? tr("Try again")
                          : tr("Get {value0}", {
                              value0: selectedOption?.name ?? tr("Wallet"),
                            })}
                      </Button>
                    )}
                    {stage === "request" && pairingUri && (
                      <Button
                        onClick={() =>
                          void navigator.clipboard
                            .writeText(pairingUri)
                            .then(() => setCopied(true))
                            .catch(() => {})
                        }
                        size="sm"
                      >
                        {tr(copied ? "Copied" : "Copy link")}
                      </Button>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </AutoHeight>
        </DialogContent>
      </Dialog>
    </>
  );
}
