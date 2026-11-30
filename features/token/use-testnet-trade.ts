"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Token } from "@/constants/types";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useOptionalTestnetAssets } from "@/features/profile/testnet-assets-provider";
import { useOptionalTestnetPortfolio } from "@/features/profile/testnet-portfolio-provider";
import { useWallet } from "@/features/wallet/wallet-provider";
import {
  approveGraduatedTrade,
  executeGraduatedTrade,
  type GraduatedTradeQuote,
  type GraduatedTradeSubmission,
  graduatedTradeQuoteChanged,
  graduatedTradeQuoteExpired,
  inspectGraduatedTradeSubmission,
  quoteGraduatedTrade,
} from "@/lib/testnet/graduated-trade";
import {
  approveLegacyTrade,
  executeLegacyTrade,
  inspectLegacyTradeSubmission,
  LegacyTradeError,
  type LegacyTradeInput,
  type LegacyTradeOptions,
  type LegacyTradeQuote,
  type LegacyTradeResult,
  type LegacyTradeSubmission,
  legacyTradeIntentKey,
  legacyTradeQuoteChanged,
  quoteLegacyTrade,
} from "@/lib/testnet/legacy-trade";
import { recordTestnetTradeSubmission } from "@/lib/testnet/trade-journal";
import type { TradeDirection } from "@/lib/trade-demo";
import {
  connectSelectedWallet,
  testnetWalletNetwork,
} from "@/lib/wallet/network";
import type { EthereumProvider } from "@/lib/wallet/provider";
import { useTokenData } from "./token-data-provider";

export type TestnetTradeStage =
  | "entry"
  | "switching"
  | "review"
  | "approval"
  | "approving"
  | "approval-confirming"
  | "refreshing-quote"
  | "approved"
  | "submitting"
  | "confirming"
  | "success"
  | "rejected"
  | "error";

type TradeQuote = LegacyTradeQuote | GraduatedTradeQuote;
type TradeResult = Omit<
  LegacyTradeResult,
  "quote" | "submissions" | "submission"
> & {
  quote: TradeQuote;
  submissions: readonly TradeSubmission[];
  submission?: TradeSubmission;
};
type TradeSubmission = LegacyTradeSubmission | GraduatedTradeSubmission;
function graduated(quote: TradeQuote): quote is GraduatedTradeQuote {
  return "route" in quote && quote.route === "graduated";
}
async function readTradeQuote(
  input: LegacyTradeInput,
  options: Omit<LegacyTradeOptions, "onSubmitted">,
  slippageBps: number,
): Promise<TradeQuote> {
  try {
    return await quoteLegacyTrade(input, { ...options, slippageBps });
  } catch (error) {
    if (tradeErrorCode(error) !== "inactive") throw error;
    return quoteGraduatedTrade(input, { ...options, slippageBps });
  }
}
function tradeErrorCode(error: unknown) {
  return error && typeof error === "object" && "code" in error
    ? error.code
    : undefined;
}
function quoteFailureMessage(error: unknown, willRetry = false) {
  return tradeErrorCode(error) === "rpc-unavailable"
    ? willRetry
      ? "Connection interrupted. Retrying your quote."
      : "Quote could not be loaded."
    : error instanceof LegacyTradeError
      ? error.message
      : "Quote could not be loaded.";
}
function needsReview(previous: TradeQuote, fresh: TradeQuote): boolean {
  if (graduated(previous))
    return (
      !graduated(fresh) ||
      graduatedTradeQuoteChanged(previous, fresh) ||
      graduatedTradeQuoteExpired(previous, fresh)
    );
  return graduated(fresh) || legacyTradeQuoteChanged(previous, fresh);
}
const reviewErrorCodes = new Set<unknown>([
  "quote-changed",
  "quote-expired",
  "stale-context",
  "insufficient-curve-funds",
  "insufficient-curve-inventory",
  "graduation-unavailable",
  "inactive",
]);
const maxQuoteAttempts = 3;
function storeSubmission(submission: TradeSubmission) {
  let storage: Storage | undefined;
  try {
    storage = window.localStorage;
  } catch {
    /* Session memory remains available when browser storage is denied. */
  }
  const result = recordTestnetTradeSubmission(submission, storage);
  window.dispatchEvent(new Event("moonpie:testnet-trade-recorded"));
  return result.persistent;
}

/** Real execution only. No Demo quote, authentication or settlement enters this adapter. */
export function useTestnetTrade({
  token,
  direction,
  amount,
  enabled,
  balanceReady,
  slippageBps = 50,
  onSettled,
}: {
  token: Token;
  direction: TradeDirection;
  amount: string;
  enabled: boolean;
  balanceReady: boolean;
  slippageBps?: number;
  onSettled?: () => void;
}) {
  const mode = useExecutionMode();
  const wallet = useWallet();
  const data = useTokenData();
  const assets = useOptionalTestnetAssets();
  const portfolio = useOptionalTestnetPortfolio();
  const [revision, setRevision] = useState(0);
  const [stageState, setStage] = useState<TestnetTradeStage>("entry");
  const [failure, setFailure] = useState("");
  const [quoteUpdated, setQuoteUpdated] = useState(false);
  const [reviewedState, setReviewed] = useState<TradeQuote>();
  const [resultState, setResult] = useState<TradeResult>();
  const [submission, setSubmission] = useState<TradeSubmission>();
  const [storageFailed, setStorageFailed] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [checkingReceipt, setCheckingReceipt] = useState(false);
  const checkSubmittedReceipt = useRef<(() => Promise<void>) | undefined>(
    undefined,
  );
  const [observed, setObserved] = useState<{
    intentKey: string;
    status: "loading" | "ready" | "error";
    quote?: TradeQuote;
    error?: string;
    retryable?: boolean;
    refreshAvailable?: boolean;
  }>();
  const quoteFailures = useRef<{
    context: string;
    provider: EthereumProvider;
    revision: number;
    count: number;
  }>(undefined);
  const input: LegacyTradeInput | undefined =
    enabled &&
    mode === "testnet" &&
    token.testnet &&
    token.contractAddress &&
    token.chain &&
    wallet.address &&
    amount
      ? {
          chain: token.chain,
          chainId: token.testnet.chainId,
          account: wallet.address,
          exchange: token.testnet.exchangeAddress,
          token: token.contractAddress,
          paymentToken: token.testnet.paymentToken,
          factory: token.testnet.factory,
          direction,
          amount,
          providerId: wallet.walletId,
        }
      : undefined;
  const intentKey = input ? legacyTradeIntentKey(input) : undefined;
  const quoteContext = `${intentKey}:${slippageBps}`;
  const identity = `${mode}:${wallet.address}:${wallet.chainId}:${wallet.walletId}:${token.chain}:${token.contractAddress}:${token.testnet?.factory}:${direction}:${slippageBps}`;
  const generation = useRef(0);
  const signingBusy = useRef(false);
  const latest = useRef({
    mode,
    intentKey,
    provider: wallet.provider,
    identity,
  });
  useLayoutEffect(() => {
    const changed =
      latest.current.identity !== identity ||
      latest.current.provider !== wallet.provider;
    latest.current = { mode, intentKey, provider: wallet.provider, identity };
    if (changed) {
      generation.current += 1;
      setStage("entry");
      setReviewed(undefined);
      setResult(undefined);
      setFailure("");
      setQuoteUpdated(false);
      setSubmission(undefined);
    }
  }, [mode, intentKey, wallet.provider, identity]);
  useEffect(
    () => () => {
      generation.current += 1;
    },
    [],
  );

  const provider = wallet.provider;
  const network = token.testnet
    ? testnetWalletNetwork(token.chain ?? "assetchain")
    : undefined;
  const wrongNetwork = Boolean(
    token.testnet &&
      wallet.address &&
      wallet.chainId !== undefined &&
      wallet.chainId !== token.testnet.chainId,
  );
  const balancePending = Boolean(
    enabled &&
      mode === "testnet" &&
      wallet.address &&
      !wrongNetwork &&
      !balanceReady,
  );
  const options = (expectedIntent: string | undefined, serial: number) => ({
    provider: provider as NonNullable<typeof provider>,
    mode: () => latest.current.mode,
    currentIntent: () => latest.current.intentKey,
    isCurrent: () =>
      generation.current === serial &&
      latest.current.provider === provider &&
      latest.current.intentKey === expectedIntent,
    receiptAttempts: 0,
    onSubmitted: (value: TradeSubmission) => {
      // Persist independently of mounted UI: a submitted request survives a mode/account change.
      const saved = storeSubmission(value);
      if (generation.current === serial) {
        setSubmission(value);
        setStorageFailed(!saved);
      }
    },
    onStatus: (value: string) => {
      if (generation.current !== serial || value === "quoting") return;
      if (
        [
          "approving",
          "approval-confirming",
          "submitting",
          "confirming",
        ].includes(value)
      )
        setStage(value as TestnetTradeStage);
    },
  });

  // Refresh entry estimates as the market changes without replacing a reviewed quote.
  const quoteMarket = data.data;
  const quoteMarketKey = quoteMarket
    ? `${quoteMarket.bonded}:${quoteMarket.priceUsd}:${quoteMarket.curveFundingUsd}`
    : "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: intent and market keys capture quote inputs.
  useEffect(() => {
    if (!input || !intentKey || !provider) {
      quoteFailures.current = undefined;
      return;
    }
    if (
      !balanceReady ||
      wrongNetwork ||
      mode !== "testnet" ||
      stageState !== "entry"
    )
      return;
    if (
      quoteFailures.current?.context !== quoteContext ||
      quoteFailures.current.provider !== provider ||
      quoteFailures.current.revision !== revision
    )
      quoteFailures.current = {
        context: quoteContext,
        provider,
        revision,
        count: 0,
      };
    const failures = quoteFailures.current;
    if (failures.count >= maxQuoteAttempts) return;
    const controller = new AbortController();
    const serial = generation.current;
    setObserved((previous) => ({
      intentKey: quoteContext,
      status: "loading",
      quote: previous?.intentKey === quoteContext ? previous.quote : undefined,
    }));
    let timer: number | undefined;
    let reading = false;
    let needsRead = true;
    const load = async () => {
      timer = undefined;
      if (document.hidden || reading || controller.signal.aborted) return;
      reading = true;
      needsRead = false;
      try {
        const quote = await readTradeQuote(
          input,
          { ...options(intentKey, serial), signal: controller.signal },
          slippageBps,
        );
        if (!controller.signal.aborted) {
          failures.count = 0;
          setObserved({ intentKey: quoteContext, status: "ready", quote });
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        const retryable = tradeErrorCode(error) === "rpc-unavailable";
        if (retryable) {
          failures.count += 1;
          const willRetry = failures.count < maxQuoteAttempts;
          setObserved({
            intentKey: quoteContext,
            status: "error",
            error: quoteFailureMessage(error, willRetry),
            retryable: willRetry,
            refreshAvailable: !willRetry,
          });
          needsRead = willRetry;
          if (willRetry && !document.hidden) {
            const delay = 1_000 * 2 ** (failures.count - 1);
            timer = window.setTimeout(() => void load(), delay);
          }
          return;
        }
        setObserved({
          intentKey: quoteContext,
          status: "error",
          error: quoteFailureMessage(error),
        });
      } finally {
        reading = false;
      }
    };
    const resume = () => {
      if (!document.hidden && needsRead && timer === undefined) void load();
    };
    timer = window.setTimeout(() => void load(), 350);
    document.addEventListener("visibilitychange", resume);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [
    intentKey,
    quoteContext,
    slippageBps,
    provider,
    balanceReady,
    wrongNetwork,
    mode,
    revision,
    stageState,
    quoteMarketKey,
  ]);

  const current =
    observed?.intentKey === quoteContext && !wrongNetwork && balanceReady
      ? observed
      : undefined;
  const submittedAction =
    submission && stageState !== "entry" && stageState !== "review";
  const reviewed =
    reviewedState?.intentKey === intentKey || submittedAction
      ? reviewedState
      : undefined;
  const stage =
    reviewedState &&
    !reviewed &&
    !["confirming", "approval-confirming"].includes(stageState)
      ? "entry"
      : stageState;
  const handleError = (error: unknown, serial: number) => {
    if (generation.current !== serial) return;
    const message =
      error instanceof Error
        ? error.message
        : "The transaction could not be completed.";
    const rejected = Boolean(
      error &&
        typeof error === "object" &&
        "code" in error &&
        (error.code === 4001 || error.code === "wallet-rejected"),
    );
    setFailure(message);
    setStage(rejected ? "rejected" : "error");
  };
  const refreshReviewed = async (
    previous: TradeQuote,
    serial: number,
    afterApproval: boolean,
    next?: LegacyTradeQuote,
  ) => {
    const context = options(intentKey, serial);
    if (!context.isCurrent()) return;
    setStage("refreshing-quote");
    try {
      const fresh =
        next?.intentKey === previous.intentKey
          ? next
          : await readTradeQuote(previous.input, context, slippageBps);
      if (!context.isCurrent()) return;
      setObserved({ intentKey: quoteContext, status: "ready", quote: fresh });
      if (
        afterApproval &&
        !fresh.approvalRequired &&
        !needsReview(previous, fresh)
      ) {
        // Retain the reviewed economics and any original execution bounds.
        setStage("approved");
      } else {
        setReviewed(fresh);
        setSubmission(undefined);
        setResult(undefined);
        setFailure("");
        setQuoteUpdated(true);
        setStage("review");
      }
    } catch (error) {
      if (!context.isCurrent()) return;
      const willRetry = tradeErrorCode(error) === "rpc-unavailable";
      setObserved({
        intentKey: quoteContext,
        status: "error",
        error: quoteFailureMessage(error, willRetry),
        retryable: willRetry,
      });
      setReviewed(undefined);
      setSubmission(undefined);
      setResult(undefined);
      setQuoteUpdated(false);
      setStage("entry");
    }
  };
  const recoverOrFail = async (
    error: unknown,
    previous: TradeQuote,
    serial: number,
    action: TradeSubmission["action"],
  ) => {
    if (generation.current !== serial) return;
    const code = tradeErrorCode(error);
    const submitted =
      error instanceof LegacyTradeError
        ? error.submissions.findLast((record) => record.action === action)
        : undefined;
    if (submitted) {
      // A returned hash owns this action. Continue checking it instead of sending again.
      setSubmission(submitted);
      setStage(action === "approve" ? "approval-confirming" : "confirming");
      return;
    }
    if (code === "rpc-unavailable" || reviewErrorCodes.has(code)) {
      await refreshReviewed(
        previous,
        serial,
        false,
        error instanceof LegacyTradeError ? error.freshQuote : undefined,
      );
      return;
    }
    handleError(error, serial);
  };
  const applyResult = async (
    result: TradeResult,
    previous: TradeQuote,
    serial: number,
  ) => {
    if (generation.current !== serial) return;
    setResult(result);
    if (result.status === "confirmed" || result.status === "not-required") {
      if (result.action === "approve") {
        await refreshReviewed(previous, serial, true);
        return;
      }
      setStage("success");
      assets?.refresh();
      portfolio?.refresh();
      onSettled?.();
      if (result.status === "confirmed" && result.submission) {
        const original = result.submission.context;
        window.dispatchEvent(
          new CustomEvent("moonpie:testnet-trade-confirmed", {
            detail: {
              chain: original.chain,
              chainId: original.chainId,
              account: original.account,
              tokenAddress: original.token,
              exchangeAddress: original.exchange,
              hash: result.submission.hash,
              blockNumber: result.receipt?.blockNumber,
            },
          }),
        );
      } else data.refresh();
      setRevision((value) => value + 1);
    } else if (result.status === "reverted") {
      setFailure(
        "The transaction reverted. Check its receipt before trying again.",
      );
      setStage("error");
    } else {
      setStage(
        result.action === "approve" ? "approval-confirming" : "confirming",
      );
    }
  };

  const finishReceipt = useEffectEvent(
    (result: TradeResult, quote: TradeQuote, serial: number) =>
      applyResult(result, quote, serial),
  );
  useEffect(() => {
    if (
      !submission ||
      !reviewedState ||
      waiting ||
      (stageState !== "confirming" && stageState !== "approval-confirming")
    )
      return;
    const controller = new AbortController();
    const serial = generation.current;
    const startedAt = Date.now();
    let timer: number | undefined;
    let running = false;
    let finished = false;
    let requested = false;
    const check = async () => {
      if (
        running ||
        finished ||
        document.hidden ||
        controller.signal.aborted ||
        generation.current !== serial
      )
        return;
      window.clearTimeout(timer);
      running = true;
      requested = false;
      setCheckingReceipt(true);
      try {
        const inspection =
          submission.route === "graduated"
            ? await inspectGraduatedTradeSubmission(submission, {
                signal: controller.signal,
              })
            : await inspectLegacyTradeSubmission(submission, {
                signal: controller.signal,
              });
        if (
          controller.signal.aborted ||
          generation.current !== serial ||
          (inspection.status !== "confirmed" &&
            inspection.status !== "reverted")
        )
          return;
        finished = true;
        await finishReceipt(
          {
            ...inspection,
            quote: reviewedState,
            action: submission.action,
            submissions: [submission],
            hash: submission.hash,
          },
          reviewedState,
          serial,
        );
      } catch {
        // The existing hash stays active through temporary receipt read failures.
      } finally {
        running = false;
        if (!controller.signal.aborted) setCheckingReceipt(false);
        if (!controller.signal.aborted && !finished && !document.hidden) {
          const elapsed = Date.now() - startedAt;
          const delay = requested
            ? 0
            : elapsed < 20_000
              ? 1_500
              : elapsed < 120_000
                ? 4_000
                : 12_000;
          timer = window.setTimeout(check, delay);
        }
      }
    };
    const requestCheck = async () => {
      if (running) requested = true;
      else await check();
    };
    const visibility = () => {
      if (document.hidden) window.clearTimeout(timer);
      else void requestCheck();
    };
    checkSubmittedReceipt.current = requestCheck;
    timer = window.setTimeout(check, 0);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      checkSubmittedReceipt.current = undefined;
      setCheckingReceipt(false);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [reviewedState, stageState, submission, waiting]);

  const submittedHash = submission?.hash.toLowerCase();
  const sawSubmittedTrade = Boolean(
    submittedHash &&
      data.data?.trades.status === "ready" &&
      data.data.trades.data.some(
        (trade) => trade.hash.toLowerCase() === submittedHash,
      ),
  );
  useEffect(() => {
    if (sawSubmittedTrade && !waiting) void checkSubmittedReceipt.current?.();
  }, [sawSubmittedTrade, waiting]);

  return {
    stage,
    failure,
    quoteUpdated,
    reviewed,
    minimumReceived: reviewed?.route ? reviewed.minReceiveAmount : undefined,
    priceImpactPct: reviewed?.priceImpactPct,
    quotedPriceImpactPct:
      current?.status === "ready" ? current.quote?.priceImpactPct : undefined,
    result: resultState,
    submission,
    explorerUrl:
      submission && network?.blockExplorerUrls[0]
        ? `${network.blockExplorerUrls[0]}/tx/${submission.hash}`
        : undefined,
    storageFailed,
    waiting: waiting || checkingReceipt,
    wrongNetwork,
    balancePending,
    quoteResult: {
      status:
        !input || !intentKey || wrongNetwork
          ? "idle"
          : (current?.status ?? "loading"),
      quote: current?.quote,
      error: current?.error,
      retryable: current?.retryable === true,
      refreshAvailable: current?.refreshAvailable === true,
      refresh: () => setRevision((value) => value + 1),
    },
    review: () => {
      if (!current?.quote || current.status !== "ready") return;
      generation.current += 1;
      setReviewed(current.quote);
      setResult(undefined);
      setSubmission(undefined);
      setFailure("");
      setQuoteUpdated(false);
      setStage("review");
    },
    confirm: async () => {
      if (
        !reviewed ||
        !provider ||
        signingBusy.current ||
        (stage !== "review" && stage !== "approved")
      )
        return;
      if (reviewed.approvalRequired && stage !== "approved") {
        setStage("approval");
        return;
      }
      const serial = generation.current;
      signingBusy.current = true;
      setWaiting(true);
      setStage("submitting");
      try {
        const result = graduated(reviewed)
          ? await executeGraduatedTrade(reviewed, options(intentKey, serial))
          : await executeLegacyTrade(reviewed, options(intentKey, serial));
        await applyResult(result, reviewed, serial);
      } catch (error) {
        await recoverOrFail(error, reviewed, serial, reviewed.input.direction);
      } finally {
        signingBusy.current = false;
        setWaiting(false);
      }
    },
    approve: async () => {
      if (!reviewed || !provider || signingBusy.current || stage !== "approval")
        return;
      const serial = generation.current;
      signingBusy.current = true;
      setWaiting(true);
      setStage("approving");
      try {
        const result = graduated(reviewed)
          ? await approveGraduatedTrade(reviewed, options(intentKey, serial))
          : await approveLegacyTrade(reviewed, options(intentKey, serial));
        await applyResult(result, reviewed, serial);
      } catch (error) {
        await recoverOrFail(error, reviewed, serial, "approve");
      } finally {
        signingBusy.current = false;
        setWaiting(false);
      }
    },
    checkReceipt: () => checkSubmittedReceipt.current?.(),
    switchNetwork: async () => {
      if (!provider || !network) return;
      const serial = generation.current;
      setStage("switching");
      try {
        await connectSelectedWallet({
          provider,
          network,
          isCurrent: () =>
            latest.current.provider === provider &&
            latest.current.mode === "testnet",
        });
        if (generation.current === serial) setStage("entry");
      } catch (error) {
        handleError(error, serial);
      }
    },
    reset: () => {
      generation.current += 1;
      setReviewed(undefined);
      setSubmission(undefined);
      setResult(undefined);
      setFailure("");
      setQuoteUpdated(false);
      setStage("entry");
      setRevision((value) => value + 1);
    },
  };
}
