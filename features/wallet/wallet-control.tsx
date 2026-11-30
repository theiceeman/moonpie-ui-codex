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
  useRef,
  useState,
} from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import { PRODUCT_LINKS } from "@/constants/links";
import { cn } from "@/lib/utils";
import {
  WALLET_OPTIONS,
  type WalletId,
  walletErrorMessage,
} from "@/lib/wallet/provider";
import { ConnectedAccountControl } from "./connected-account-control";
import { useWallet } from "./wallet-provider";

type SelectionStage = "select" | "more";
type Stage = SelectionStage | "request" | "error";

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
  onChoose,
}: {
  option: (typeof WALLET_OPTIONS)[number];
  detected: boolean;
  onChoose: (id: WalletId) => void;
}) {
  const { t: tr } = useLocale();

  return (
    <button
      className="wallet-option group/wallet flex min-h-[54px] w-full shrink-0 items-center justify-between gap-2 rounded-full border border-border px-4 text-left focus-visible:outline-2 focus-visible:outline-ring"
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
  const { address, walletId, available, connect, cancelPending, disconnect } =
    useWallet();
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<Stage>("select");
  const [selected, setSelected] = useState<WalletId>("metamask");
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const selectionStage = useRef<SelectionStage>("select");
  const animation = useOptionalAnimationPreferences();
  const reduceMotion = useReducedMotion();
  const internalTriggerRef = useRef<HTMLButtonElement>(null);
  const triggerRef = controlRef ?? internalTriggerRef;
  const focusStageTitle = useCallback((node: HTMLElement | null) => {
    node?.closest(".wallet-flow")?.scrollTo({ top: 0, behavior: "instant" });
    node?.focus({ preventScroll: true });
  }, []);

  const choose = async (id: WalletId, origin?: SelectionStage) => {
    if (origin) selectionStage.current = origin;
    setSelected(id);
    if (!available[id]) {
      setMessage(
        `${WALLET_OPTIONS.find((option) => option.id === id)?.name} was not found in this browser.`,
      );
      setStage("error");
      return;
    }
    setStage("request");
    try {
      await connect(id);
      setOpen(false);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "wallet-request-cancelled"
      )
        return;
      setMessage(walletErrorMessage(error));
      setStage("error");
    }
  };

  const selectedOption = WALLET_OPTIONS.find(
    (option) => option.id === selected,
  );
  const visibleWallets = WALLET_OPTIONS.filter((option) =>
    option.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const stageMotion =
    reduceMotion || animation?.allowed("entrances") === false
      ? {
          initial: false as const,
          animate: {},
          exit: {},
          transition: { duration: 0 },
        }
      : {
          initial: { opacity: 0 },
          animate: { opacity: 1 },
          exit: { opacity: 0 },
          transition: { duration: 0.18 },
        };

  return (
    <>
      {address && walletId ? (
        <ConnectedAccountControl
          address={address}
          buttonClassName={buttonClassName}
          buttonSize={buttonSize}
          compactOnMobile={compactOnMobile}
          onDisconnect={disconnect}
          triggerRef={triggerRef}
          walletId={walletId}
        />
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
          className="wallet-dialog w-[min(453px,calc(100vw-2rem))] rounded-(--radius-panel) border border-border bg-card text-card-foreground"
          finalFocus={triggerRef}
          mobileSheet
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-3 h-1 w-9 shrink-0 rounded-full bg-foreground/25 md:hidden"
          />

          <div className="wallet-flow no-scrollbar">
            <AnimatePresence initial={false} mode="wait">
              {stage === "select" ? (
                <motion.div
                  className="flex min-h-[430px] flex-col px-6 pt-6 pb-[max(20px,env(safe-area-inset-bottom))] md:px-[30px]"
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
                      className="mx-auto inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 font-medium text-card-foreground/70 text-sm transition-colors hover:text-card-foreground focus-visible:outline-2 focus-visible:outline-ring"
                      onClick={() => setStage("more")}
                      type="button"
                    >
                      {tr("More wallets")}
                      <ArrowRight aria-hidden="true" size={16} />
                    </button>
                  </div>
                  <p className="mx-auto mt-auto pt-4 text-center text-[11px] text-muted-foreground leading-[1.35]">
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
                  className="flex h-[430px] flex-col px-6 pt-6 pb-[max(20px,env(safe-area-inset-bottom))] md:px-[30px]"
                  key="more"
                  {...stageMotion}
                >
                  <div className="flex items-center gap-3">
                    <Button
                      aria-label={tr("Back to wallet selection")}
                      onClick={() => setStage("select")}
                      size="icon"
                      variant="ghost"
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
                  <div className="mt-4 min-h-0 flex-1 overflow-y-auto overscroll-contain pr-1">
                    <ul className="grid list-none gap-[10px] p-0">
                      {visibleWallets.map((option) => (
                        <li key={option.id}>
                          <WalletOption
                            detected={Boolean(available[option.id])}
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
                  className="relative flex min-h-[430px] flex-col items-center justify-center px-7 text-center"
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
                    className="sr-only"
                    ref={focusStageTitle}
                    tabIndex={-1}
                  >
                    {stage === "request"
                      ? tr("Requesting connection")
                      : tr("Wallet connection error")}
                  </DialogTitle>
                  <div className="relative mb-6 flex size-28 items-center justify-center rounded-full border border-border">
                    <WalletIcon id={selected} size={75} />
                    <span className="absolute right-[-4px] bottom-[-6px] flex size-10 items-center justify-center rounded-full border-2 border-card bg-muted">
                      <Image
                        alt=""
                        height={24}
                        src="/assets/icons/moonpieIcon.svg"
                        width={24}
                      />
                    </span>
                  </div>
                  <p
                    aria-live="polite"
                    className="font-semibold text-base text-card-foreground tracking-[0.16px]"
                    data-launchpad-heading
                  >
                    {stage === "request"
                      ? tr("Requesting Connection")
                      : tr("Request Error")}
                  </p>
                  <DialogDescription className="mt-2 max-w-[280px] text-[13px] text-muted-foreground leading-[1.35]">
                    {stage === "request"
                      ? tr("Open {value0} to connect your wallet.", {
                          value0: selectedOption?.name ?? tr("Wallet"),
                        })
                      : tr(message)}
                  </DialogDescription>
                  {stage === "error" && (
                    <button
                      className="mt-4 font-medium text-card-foreground text-xs underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                      onClick={() =>
                        available[selected]
                          ? void choose(selected)
                          : window.open(
                              selectedOption?.installUrl,
                              "_blank",
                              "noopener,noreferrer",
                            )
                      }
                      type="button"
                    >
                      {available[selected]
                        ? tr("Try again")
                        : tr("Get {value0}", {
                            value0: selectedOption?.name ?? tr("Wallet"),
                          })}
                    </button>
                  )}
                  <button
                    aria-label={
                      selectionStage.current === "more"
                        ? tr("Back to more wallets")
                        : tr("Back to wallet selection")
                    }
                    className="absolute bottom-[30px] flex size-[35px] items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={() => {
                      cancelPending();
                      setStage(selectionStage.current);
                    }}
                    type="button"
                  >
                    <ArrowLeft aria-hidden="true" size={24} />
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
