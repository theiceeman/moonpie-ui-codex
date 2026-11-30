"use client";

import { CheckCircle } from "@solar-icons/react-perf/BoldDuotone";
import {
  type RefObject,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import ImageComponent from "@/components/image-component";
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
import { InfoNotice } from "@/components/ui/info-notice";
import { LaunchCelebration } from "@/components/ui/launch-celebration";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import { type ToastVariant, useToast } from "@/components/ui/toast";
import type { Token, TokenChain } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useLaunchpadExecution } from "@/features/execution/launchpad-execution-provider";
import { useOptionalTestnetAssets } from "@/features/profile/testnet-assets-provider";
import { useWallet } from "@/features/wallet/wallet-provider";
import {
  createDemoLaunchExecutor,
  type DemoLaunchDeployment,
  type DemoLaunchProgress,
  LaunchDemoError,
  launchInitialBuyUnits,
} from "@/lib/launch-demo";
import {
  type DemoLaunchEstimate,
  demoLaunchBalanceMessage,
  estimateDemoLaunch,
} from "@/lib/launch-estimate-demo";
import { tokenHref } from "@/lib/record-identity";
import { TESTNET_MARKETS } from "@/lib/testnet/market-api";
import { formatLaunchAmount } from "@/lib/token-amount-format";
import { TOKEN_CHAINS } from "@/lib/token-chains";
import type { LaunchFormValues } from "@/lib/validations/token-schema";
import { WALLET_AUTH_COPY } from "@/lib/wallet-auth-copy";
import { CreationFee } from "./creation-fee";
import { launchAllocationQuantity } from "./launch-allocation";
import { launchExecutionNotice } from "./launch-execution-policy";
import { LaunchProgress } from "./launch-progress";
import styles from "./launch-review.module.css";
import { TestnetLaunchReview } from "./testnet-launch-review";

const stageCopy: Record<DemoLaunchProgress["stage"], string> = {
  "checking-network": "Checking Asset Chain",
  "signing-in": WALLET_AUTH_COPY.verifying,
  uploading: "Uploading your token image",
  "checking-access": "Checking token access",
  "awaiting-approval": "Waiting for token approval",
  deploying: "Creating your token",
  deployed: "Deployment complete",
  "saving-metadata": "Saving your token details",
  completed: "Launch complete",
};
const stageOrder = Object.keys(stageCopy);

export type LaunchReviewProps = Parameters<typeof LaunchReviewBody>[0];

/** One approved review design; environment-specific handlers cannot simulate real settlement. */
export function LaunchReview(props: LaunchReviewProps) {
  const mode = useExecutionMode();
  if (mode === "testnet") return <TestnetLaunchReview {...props} />;
  return <LaunchReviewBody {...props} key={mode} />;
}

function LaunchReviewBody({
  chain,
  details,
  active,
  onEdit,
  onReset,
  onComplete,
  onLockChange,
  returnFocusRef,
  open,
  onOpenChange,
}: {
  chain: TokenChain;
  details: LaunchFormValues;
  active: boolean;
  onEdit: () => void;
  onReset: () => void;
  onComplete: () => Promise<void>;
  onLockChange: (locked: boolean) => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t: tr } = useLocale();
  const execution = useLaunchpadExecution();
  const simulation = execution.mode === "demo";
  const assets = useOptionalTestnetAssets();
  const demo = useLaunchpadDemo();
  const wallet = useWallet();
  const actualWalletConnected = Boolean(wallet.address);
  const hasSampleWallet =
    simulation &&
    demo.preview &&
    !actualWalletConnected &&
    Boolean(demo.account);
  const { toast } = useToast();
  const id = useId();
  const [phase, setPhase] = useState<
    "review" | "gate" | "gate-pending" | "running" | "error" | "success"
  >("review");
  const [pendingGate, setPendingGate] = useState<
    "wallet" | "network" | "auth"
  >();
  const [progress, setProgress] = useState<DemoLaunchProgress>();
  const [checkpoint, setCheckpoint] = useState<DemoLaunchDeployment>();
  const [createdToken, setCreatedToken] = useState<Token>();
  const [acceptedEstimate, setAcceptedEstimate] =
    useState<DemoLaunchEstimate>();
  const [message, setMessage] = useState("");
  const [successKey, setSuccessKey] = useState<string>();
  const [imageUrl, setImageUrl] = useState<string>();
  const closeAction = useRef<"edit" | "reset" | "pause">("edit");
  const closeHandled = useRef(false);
  useEffect(() => {
    if (open) closeHandled.current = false;
  }, [open]);
  useEffect(() => {
    const url = URL.createObjectURL(details.image);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [details.image]);
  const estimate = useMemo(() => {
    if (chain !== "assetchain" || !hasSampleWallet) return undefined;
    try {
      return estimateDemoLaunch(details);
    } catch {
      return undefined;
    }
  }, [chain, details, hasSampleWallet]);
  const reviewChain = checkpoint?.chain ?? chain;
  const reviewEstimate = checkpoint ? acceptedEstimate : estimate;
  const payment = TOKEN_CHAINS[reviewChain];
  const paymentAsset = assets?.networks
    .find((network) => network.chainId === TESTNET_MARKETS[reviewChain].chainId)
    ?.snapshot?.assets.find(
      (asset) =>
        asset.address?.toLowerCase() ===
          TESTNET_MARKETS[reviewChain].payment.toLowerCase() &&
        asset.status === "ready",
    );
  const paymentSymbol = simulation
    ? payment.paymentSymbol
    : (paymentAsset?.symbol ?? "—");
  const initialBuyLabel =
    details.mode === "quick" && details.initialBuyUnit === "token"
      ? `$${details.symbol}`
      : paymentSymbol;
  const allocationQuantity =
    simulation && details.mode === "structured"
      ? launchAllocationQuantity(details.percentage)
      : undefined;
  const initialBuyUnits =
    details.mode === "quick"
      ? launchInitialBuyUnits(details.liquidityAmount)
      : undefined;
  const hasPurchase =
    details.mode === "structured" ||
    (initialBuyUnits !== undefined && initialBuyUnits > BigInt(0));
  const economicsUnavailable =
    !simulation ||
    (!checkpoint && (chain !== "assetchain" || (hasSampleWallet && !estimate)));
  const insufficient = Boolean(
    demo.account && !checkpoint && estimate && !estimate.affordable,
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const controller = useRef<AbortController | null>(null);
  const attempt = useRef(0);
  const reportedToasts = useRef(new Set<string>());
  const deployment = useRef<DemoLaunchDeployment | undefined>(undefined);
  const completing = useRef<number | undefined>(undefined);
  const mounted = useRef(true);
  const session = useRef(demo.sessionKey);
  const selectedChain = useRef(chain);
  const gateContext = useRef({
    network: demo.network,
    authenticated: demo.authenticated,
  });
  const context = useRef({
    chain,
    sessionKey: demo.sessionKey,
    network: demo.network,
    authenticated: demo.authenticated,
    active,
  });
  context.current = {
    chain,
    sessionKey: demo.sessionKey,
    network: demo.network,
    authenticated: demo.authenticated,
    active,
  };

  const notifyOutcome = (
    operation: number,
    stage: string,
    title: string,
    description: string,
    variant: ToastVariant,
  ) => {
    const toastId = `launch:${id}:${operation}:${stage}`;
    if (reportedToasts.current.has(toastId)) return;
    reportedToasts.current.add(toastId);
    toast({ id: toastId, title, description, variant });
  };

  const stop = useCallback((reason: string) => {
    if (completing.current !== undefined) return;
    ++attempt.current;
    controller.current?.abort();
    controller.current = null;
    setPendingGate(undefined);
    if (deployment.current) {
      setMessage(reason);
      setPhase("error");
    } else {
      setMessage("");
      setProgress(undefined);
      setPhase("review");
    }
  }, []);

  useEffect(() => {
    if (!active && controller.current)
      stop("Launch paused after deployment. Save the token details to finish.");
  }, [active, stop]);

  useEffect(() => {
    if (selectedChain.current === chain) return;
    selectedChain.current = chain;
    if (createdToken) return;
    stop(
      "The selected chain changed after deployment. Select the original chain to finish saving this token.",
    );
    if (!deployment.current)
      setMessage(
        "The selected chain changed. Review your token details again.",
      );
  }, [chain, createdToken, stop]);

  useEffect(() => {
    if (session.current !== demo.sessionKey) {
      session.current = demo.sessionKey;
      ++attempt.current;
      controller.current?.abort();
      controller.current = null;
      setPendingGate(undefined);
      setProgress(undefined);
      if (createdToken) return;
      if (deployment.current) {
        setPhase("error");
        setMessage(
          "The wallet changed after deployment. Reconnect the original wallet to finish saving this token.",
        );
      } else {
        setPhase((current) => (current === "gate" ? "gate" : "review"));
        setMessage("");
      }
    }
  }, [demo.sessionKey, createdToken]);

  useEffect(() => {
    const changed =
      gateContext.current.network !== demo.network ||
      gateContext.current.authenticated !== demo.authenticated;
    gateContext.current = {
      network: demo.network,
      authenticated: demo.authenticated,
    };
    if (changed && controller.current)
      stop(
        "The network or wallet verification changed. Reconnect before saving the token details.",
      );
  }, [demo.network, demo.authenticated, stop]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      completing.current = undefined;
      ++attempt.current;
      controller.current?.abort();
    };
  }, []);
  useEffect(() => {
    onLockChange(
      phase === "running" ||
        phase === "gate-pending" ||
        phase === "success" ||
        Boolean(checkpoint),
    );
    return () => onLockChange(false);
  }, [phase, checkpoint, onLockChange]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: Screen transitions move focus; switching launch tabs keeps focus on the tab trigger.
  useEffect(() => {
    if (active) heading.current?.focus();
  }, [phase]);

  const recoveryWalletChanged = Boolean(
    checkpoint &&
      demo.account?.toLowerCase() !== checkpoint.account.toLowerCase(),
  );
  const recoveryChainChanged = Boolean(
    checkpoint && chain !== checkpoint.chain,
  );
  const gate = recoveryChainChanged
    ? "recovery-chain"
    : recoveryWalletChanged
      ? "recovery-wallet"
      : !demo.account
        ? "wallet"
        : demo.network !== "assetchain"
          ? "network"
          : !demo.authenticated
            ? "auth"
            : undefined;

  const start = () => {
    if (!simulation) return;
    if (!active || controller.current) return;
    setMessage("");
    if (actualWalletConnected || economicsUnavailable) return;
    if (insufficient && estimate) {
      setMessage(demoLaunchBalanceMessage(estimate, tr));
      setPhase("error");
      notifyOutcome(
        attempt.current,
        "balance-error",
        "Insufficient balance",
        demoLaunchBalanceMessage(estimate, tr),
        "error",
      );
      return;
    }
    if (gate || !demo.account) {
      setPhase("gate");
      return;
    }
    const accepted = { ...context.current };
    const currentAttempt = ++attempt.current;
    const pending = new AbortController();
    controller.current = pending;
    if (!deployment.current) setAcceptedEstimate(estimate);
    setPhase("running");
    const validContext = () =>
      attempt.current === currentAttempt &&
      !pending.signal.aborted &&
      accepted.chain === context.current.chain &&
      accepted.sessionKey === context.current.sessionKey &&
      accepted.network === context.current.network &&
      accepted.authenticated === context.current.authenticated;
    const current = () => validContext() && context.current.active;
    createDemoLaunchExecutor(demo.launchScenario)({
      input: { chain, account: demo.account, details },
      recovery: deployment.current,
      signal: pending.signal,
      onProgress: (event) => {
        if (!current()) return;
        if ("deployment" in event) {
          deployment.current = event.deployment;
          setCheckpoint(event.deployment);
        }
        setProgress(event);
      },
    })
      .then(async (result) => {
        if (!validContext()) return;
        const token = demo.registerCreatedToken(details, result);
        // The launch is complete. Finish durable draft deletion before showing
        // success links, so a full-document return cannot restore old bytes.
        completing.current = currentAttempt;
        controller.current = null;
        setCreatedToken(token);
        setSuccessKey(result.deployment.id);
        await onComplete();
        if (!mounted.current || completing.current !== currentAttempt) return;
        setPhase("success");
        notifyOutcome(
          currentAttempt,
          "success",
          "Token created",
          tr("{name} ({symbol}) is ready in this local preview.", {
            name: details.name,
            symbol: details.symbol,
          }),
          "success",
        );
      })
      .catch((error: unknown) => {
        if (!validContext()) return;
        if (error instanceof LaunchDemoError && error.deployment) {
          deployment.current = error.deployment;
          setCheckpoint(error.deployment);
        }
        const failure =
          error instanceof LaunchDemoError &&
          error.code === "insufficient-balance" &&
          estimate
            ? demoLaunchBalanceMessage(estimate, tr)
            : error instanceof Error
              ? error.message
              : "The launch could not be completed. Please try again.";
        setMessage(failure);
        setPhase("error");
        const rejected =
          error instanceof LaunchDemoError && error.code === "wallet-rejected";
        notifyOutcome(
          currentAttempt,
          rejected ? "rejected" : "error",
          rejected ? "Launch declined" : "Launch interrupted",
          failure,
          rejected ? "info" : "error",
        );
      })
      .finally(() => {
        if (controller.current === pending) controller.current = null;
      });
  };

  const continueGate = () => {
    if (!simulation) return;
    if (!active || controller.current) return;
    if (actualWalletConnected || insufficient || economicsUnavailable) return;
    setMessage("");
    if (gate === "recovery-wallet" || gate === "recovery-chain") return;
    if (!gate) {
      start();
      return;
    }
    const accepted = { ...context.current };
    const currentAttempt = ++attempt.current;
    const outcome =
      gate === "network"
        ? demo.networkOutcome
        : gate === "auth"
          ? demo.authOutcome
          : "success";
    const pending = new AbortController();
    controller.current = pending;
    setPendingGate(gate);
    setPhase("gate-pending");
    const timer = window.setTimeout(() => {
      pending.signal.removeEventListener("abort", cancelTimer);
      if (
        pending.signal.aborted ||
        currentAttempt !== attempt.current ||
        !context.current.active ||
        accepted.chain !== context.current.chain ||
        accepted.sessionKey !== context.current.sessionKey ||
        accepted.network !== context.current.network ||
        accepted.authenticated !== context.current.authenticated
      )
        return;
      // Release the pending operation before its local gate update changes context.
      controller.current = null;
      setPendingGate(undefined);
      setPhase("gate");
      if (gate === "wallet") demo.connectDemo();
      else if (gate === "network") {
        if (outcome === "rejected") {
          setMessage(
            "Network switch declined. Switch to Asset Chain to continue.",
          );
          notifyOutcome(
            currentAttempt,
            "network-rejected",
            "Network request declined",
            "Your launch details remain available to retry.",
            "info",
          );
        } else demo.setNetwork("assetchain");
      } else if (outcome === "rejected") {
        setMessage(
          "Wallet verification declined. Your launch details are still saved here.",
        );
        notifyOutcome(
          currentAttempt,
          "auth-rejected",
          WALLET_AUTH_COPY.declined,
          "Your launch details remain available to retry.",
          "info",
        );
      } else if (outcome === "error") {
        setMessage(
          "Wallet verification could not be completed. Try again when you are ready.",
        );
        notifyOutcome(
          currentAttempt,
          "auth-error",
          WALLET_AUTH_COPY.failed,
          "Try verifying your wallet again when you are ready.",
          "error",
        );
      } else demo.setAuthenticated(true);
    }, 1000);
    const cancelTimer = () => window.clearTimeout(timer);
    pending.signal.addEventListener("abort", cancelTimer, { once: true });
  };

  const title =
    phase === "success"
      ? "Launch complete"
      : phase === "error"
        ? checkpoint
          ? "Finish saving your token"
          : "Launch interrupted"
        : phase === "running"
          ? checkpoint
            ? "Saving token details"
            : "Launching your token"
          : phase === "gate" || phase === "gate-pending"
            ? "Continue your launch"
            : "Review token details";

  const busy = phase === "running" || phase === "gate-pending";
  const dismissBlocked = busy;
  const closeAndReset = () => {
    if (controller.current) return;
    closeAction.current = "reset";
    onOpenChange(false);
  };

  return (
    <>
      <Dialog
        disablePointerDismissal={dismissBlocked}
        onOpenChange={(next, eventDetails) => {
          if (next) return;
          if (dismissBlocked || controller.current) {
            eventDetails.cancel();
            return;
          }
          closeAction.current =
            phase === "success" ? "reset" : checkpoint ? "pause" : "edit";
          onOpenChange(false);
        }}
        onOpenChangeComplete={(next) => {
          if (next || open || closeHandled.current) return;
          closeHandled.current = true;
          if (closeAction.current === "reset") onReset();
          else if (closeAction.current === "edit") onEdit();
        }}
        open={open && active}
      >
        <DialogContent
          className={styles.popup}
          finalFocus={returnFocusRef}
          initialFocus={heading}
          mobileSheet
        >
          <DialogClose
            className={styles.close}
            disabled={dismissBlocked}
            render={
              <OverlayCloseButton aria-label={tr("Close token launch")} />
            }
          />

          <header className={styles.heading}>
            <DialogTitle className={styles.title} ref={heading} tabIndex={-1}>
              {tr(title)}
            </DialogTitle>
            <DialogDescription className={styles.description}>
              {phase === "success"
                ? tr("Your token is ready in this local preview.")
                : checkpoint
                  ? tr("Finish saving this token without deploying it again.")
                  : busy
                    ? tr("Follow the launch progress below.")
                    : tr("Confirm your token and launch costs.")}
            </DialogDescription>
          </header>
          <div className={styles.body}>
            {!busy && (
              <div className={styles.identity}>
                <div className={styles.artwork}>
                  {imageUrl && (
                    <ImageComponent
                      alt=""
                      height={64}
                      src={imageUrl}
                      width={64}
                    />
                  )}
                </div>
                <div className={styles.tokenName}>
                  <strong>{details.name}</strong>
                  <span>${details.symbol}</span>
                </div>
                {phase === "success" && (
                  <CheckCircle
                    aria-hidden="true"
                    className={styles.successIcon}
                    size={28}
                  />
                )}
              </div>
            )}
            {!busy && phase !== "success" && (
              <dl className={styles.details}>
                <div>
                  <dt>
                    {checkpoint ? tr("Deployment chain") : tr("Blockchain")}
                  </dt>
                  <dd>
                    {TOKEN_CHAINS[reviewChain].name}
                    {!simulation
                      ? ` ${tr(execution.mode === "testnet" ? "Testnet" : "Mainnet")}`
                      : ""}
                  </dd>
                </div>
                <div>
                  <dt>{tr("Launch type")}</dt>
                  <dd>
                    {details.mode === "quick"
                      ? tr("Quick Launch")
                      : tr("Structured Launch")}
                  </dd>
                </div>
                <div>
                  <dt>
                    {details.mode === "structured"
                      ? tr("Team allocation")
                      : tr("Initial buy")}
                  </dt>
                  <dd>
                    {details.mode === "structured"
                      ? `${details.percentage}%`
                      : `${formatLaunchAmount(details.liquidityAmount || "0")} ${initialBuyLabel}`}
                  </dd>
                </div>
                {details.mode === "structured" && (
                  <div>
                    <dt>{tr("Tokens received")}</dt>
                    <dd>
                      {allocationQuantity
                        ? formatLaunchAmount(allocationQuantity)
                        : "—"}{" "}
                      ${details.symbol}
                    </dd>
                  </div>
                )}
                <div>
                  <dt>{tr("Creation fee")}</dt>
                  <dd>
                    <CreationFee amount={simulation ? 0 : undefined} />
                  </dd>
                </div>
                {hasPurchase && (reviewEstimate || !simulation) && (
                  <>
                    {(details.mode === "structured" ||
                      details.initialBuyUnit === "token") && (
                      <div className={styles.costStart}>
                        <dt>
                          {details.mode === "structured"
                            ? tr("Token purchase")
                            : tr("Purchase cost")}
                        </dt>
                        <dd>
                          {reviewEstimate
                            ? formatLaunchAmount(reviewEstimate.purchaseCost)
                            : "—"}{" "}
                          {paymentSymbol}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt>{tr("Transaction fee")}</dt>
                      <dd>
                        {reviewEstimate
                          ? formatLaunchAmount(reviewEstimate.transactionFee)
                          : "—"}{" "}
                        {paymentSymbol}
                      </dd>
                    </div>
                  </>
                )}
                {(reviewEstimate || !simulation) && (
                  <div className={styles.total}>
                    <dt>
                      {checkpoint
                        ? tr("Accepted total")
                        : tr("Estimated total")}
                    </dt>
                    <dd>
                      {reviewEstimate
                        ? formatLaunchAmount(reviewEstimate.totalCost)
                        : "—"}{" "}
                      {paymentSymbol}
                    </dd>
                  </div>
                )}
              </dl>
            )}
            {simulation && chain === "bnb" && !checkpoint && (
              <output aria-live="polite" className={styles.notice}>
                {tr(
                  "A launch quote for {symbol} on {network} is required to continue.",
                  {
                    symbol: payment.paymentSymbol,
                    network: "BNB Chain",
                  },
                )}
              </output>
            )}
            {simulation && actualWalletConnected && phase !== "success" && (
              <output aria-live="polite" className={styles.notice}>
                {tr("A launch quote is required to continue with this wallet.")}
                {checkpoint
                  ? tr(
                      " Reconnect the original sample wallet to finish saving.",
                    )
                  : ""}
              </output>
            )}
            {!simulation && (
              <output aria-live="polite" className={styles.notice}>
                {tr(
                  launchExecutionNotice(execution.mode, chain) ??
                    "Mainnet execution is disabled.",
                )}
              </output>
            )}
            {recoveryChainChanged && checkpoint && phase !== "success" && (
              <output aria-live="polite" className={styles.notice}>
                {tr("Select {network} to save the existing deployment.", {
                  network: TOKEN_CHAINS[checkpoint.chain].name,
                })}
              </output>
            )}
            {insufficient && estimate && (
              <p className={styles.error} role="alert">
                {demoLaunchBalanceMessage(estimate, tr)}
              </p>
            )}
            {phase === "gate" && !actualWalletConnected && (
              <output aria-live="polite" className={styles.notice}>
                {gate === "recovery-chain" && checkpoint
                  ? tr(
                      "Select {value0} to finish saving the existing deployment.",
                      { value0: TOKEN_CHAINS[checkpoint.chain].name },
                    )
                  : gate === "recovery-wallet" && checkpoint
                    ? tr(
                        "Reconnect the original wallet {value0}…{value1} to finish saving.",
                        {
                          value0: checkpoint.account.slice(0, 6),
                          value1: checkpoint.account.slice(-4),
                        },
                      )
                    : gate === "wallet"
                      ? tr("Connect your wallet to continue.")
                      : gate === "network"
                        ? tr("Switch to Asset Chain to launch your token.")
                        : gate === "auth"
                          ? WALLET_AUTH_COPY.prompt
                          : tr(
                              "Your wallet is verified and the network is ready.",
                            )}
              </output>
            )}
            {busy && (
              <LaunchProgress
                imageUrl={imageUrl}
                maxProgress={8}
                progress={
                  phase === "running"
                    ? progress
                      ? stageOrder.indexOf(progress.stage)
                      : 0
                    : undefined
                }
                stageLabel={
                  phase === "gate-pending"
                    ? pendingGate === "wallet"
                      ? "Connecting wallet…"
                      : pendingGate === "network"
                        ? "Switching to Asset Chain…"
                        : WALLET_AUTH_COPY.pending
                    : progress
                      ? stageCopy[progress.stage]
                      : "Preparing your launch"
                }
                symbol={details.symbol}
              />
            )}
            {message && (
              <p className={styles.notice} role="alert">
                {tr(message)}
              </p>
            )}
            {phase === "success" && (
              <p className={styles.successCopy}>
                {tr("Your token details have been saved.")}
              </p>
            )}
          </div>
          <footer className={styles.actions}>
            {busy ? (
              <Button
                disabled={Boolean(createdToken)}
                onClick={() => {
                  if (completing.current !== undefined) return;
                  const cancelledAttempt = attempt.current;
                  const retained = Boolean(deployment.current);
                  stop(
                    "Launch paused after deployment. Retry saving to finish without creating another token.",
                  );
                  notifyOutcome(
                    cancelledAttempt,
                    "cancelled",
                    "Launch cancelled",
                    retained
                      ? "The local deployment is retained. Retry saving its details to finish."
                      : "The request stopped before a demo token was created.",
                    "info",
                  );
                }}
                size="sm"
                type="button"
                variant="outline"
              >
                {tr("Cancel")}
              </Button>
            ) : phase === "success" ? (
              <>
                {createdToken && (
                  <Link
                    className={buttonVariants({ size: "sm" })}
                    href={tokenHref(createdToken)}
                    onNavigate={onReset}
                  >
                    {tr("View token")}
                  </Link>
                )}
                <Button
                  onClick={closeAndReset}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {tr("Launch another token")}
                </Button>
                <Link
                  className={styles.exploreLink}
                  href="/"
                  onNavigate={onReset}
                >
                  {tr("Explore tokens")}
                </Link>
              </>
            ) : (
              <>
                <Button
                  disabled={
                    actualWalletConnected ||
                    economicsUnavailable ||
                    insufficient ||
                    recoveryChainChanged ||
                    (phase === "gate" && gate === "recovery-wallet")
                  }
                  onClick={phase === "gate" ? continueGate : start}
                  size="sm"
                  type="button"
                >
                  {!simulation
                    ? tr("Launch unavailable")
                    : actualWalletConnected
                      ? tr("Waiting for quote")
                      : recoveryChainChanged && checkpoint
                        ? tr("Waiting for {value0}", {
                            value0: TOKEN_CHAINS[checkpoint.chain].name,
                          })
                        : economicsUnavailable
                          ? tr("Waiting for quote")
                          : insufficient
                            ? tr("Insufficient balance")
                            : phase === "gate"
                              ? gate === "recovery-wallet"
                                ? tr("Waiting for original wallet")
                                : gate === "wallet"
                                  ? tr("Connect Wallet")
                                  : gate === "network"
                                    ? tr("Switch to Asset Chain")
                                    : gate === "auth"
                                      ? WALLET_AUTH_COPY.action
                                      : checkpoint
                                        ? tr("Retry saving details")
                                        : tr("Launch token")
                              : phase === "error"
                                ? checkpoint
                                  ? tr("Retry saving details")
                                  : tr("Try again")
                                : tr("Launch token")}
                </Button>
                {!checkpoint && (
                  <DialogClose
                    render={
                      <Button size="sm" type="button" variant="outline" />
                    }
                  >
                    {tr("Edit details")}
                  </DialogClose>
                )}
                {checkpoint && (
                  <Button
                    onClick={closeAndReset}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {tr("Start a new launch")}
                  </Button>
                )}
              </>
            )}
          </footer>
          {!busy && phase !== "success" && !checkpoint && (
            <InfoNotice>
              {tr(
                "Once created, your token’s name, ticker and other on-chain details cannot be edited. Review them carefully.",
              )}
            </InfoNotice>
          )}
        </DialogContent>
      </Dialog>
      {phase === "success" && <LaunchCelebration resultKey={successKey} />}
    </>
  );
}
