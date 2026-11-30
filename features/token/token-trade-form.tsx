"use client";

import {
  ArrowRight,
  RefreshCircle,
} from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import {
  CheckCircle,
  CloseCircle,
  DangerCircle,
  InfoCircle,
} from "@solar-icons/react-perf/category/ui/BoldDuotone";
import {
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { NumericFormat } from "react-number-format";
import ImageComponent from "@/components/image-component";
import { useAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { InputSurface } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { TokenPrice } from "@/components/ui/token-price";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useWallet } from "@/features/wallet/wallet-provider";
import { accountDisplay } from "@/lib/account-display";
import { bridgeAmountToUnits } from "@/lib/bridge-amount";
import { demoTradeApprovalLimit } from "@/lib/demo-trade-allowance";
import {
  curveCompletionAmount,
  LAUNCHPAD_BONDING_DEMO_TOKEN_KEY,
} from "@/lib/launchpad-dex-demo";
import {
  formatPaymentAmount,
  formatTokenQuantity,
} from "@/lib/token-amount-format";
import {
  getTokenChain,
  TOKEN_CHAINS,
  type TokenChain,
  tokenChainKey,
} from "@/lib/token-chains";
import { demoTokenDetails } from "@/lib/token-detail-data";
import {
  tradeAmountFromInputChange,
  tradeAmountInputDisplay,
  tradeAmountInputLimit,
} from "@/lib/trade-amount-input";
import {
  DEMO_TRADE_DECIMALS,
  type DemoTradeQuote,
  type DemoTradeRequest,
  demoTradeConfiguredForToken,
  demoTradeQuoteProblem,
  type TradeBalances,
  type TradeDirection,
  tradeAmountError,
  tradeBalancePercentage,
} from "@/lib/trade-demo";
import {
  selectTradeReceivePreview,
  type TradeReceivePreview,
} from "@/lib/trade-receive-preview";
import { WALLET_AUTH_COPY } from "@/lib/wallet-auth-copy";
import Icon from "@/public/icons";
import styles from "./trade-form.module.css";
import { useFittedAmount } from "./use-fitted-amount";
import { useTradeQuote } from "./use-trade-quote";

export type TradeFormProps = {
  token: Token;
  amount: string;
  onAmountChange: (amount: string) => void;
  balances: TradeBalances;
  onSettled: (quote: DemoTradeQuote) => DemoTradeQuote | undefined;
  restoreFocus: boolean;
  onRequestHandoffFocus: () => void;
  onFocusRestored: () => void;
};

type Stage =
  | "entry"
  | "connecting"
  | "network"
  | "switching"
  | "auth"
  | "signing"
  | "review"
  | "approval"
  | "approving"
  | "approval-confirming"
  | "approved"
  | "submitting"
  | "confirming"
  | "success"
  | "rejected"
  | "error"
  | "cancelled";
type Attempt = {
  quote: DemoTradeQuote;
  outcome: "success" | "rejected" | "error";
  approvalRequired: boolean;
};
const pendingStages = new Set<Stage>([
  "connecting",
  "switching",
  "signing",
  "approving",
  "approval-confirming",
  "submitting",
  "confirming",
]);

/** AutoHeight in TradeContainer owns size; this transition never duplicates a financial step. */
function TradeStep({
  step,
  disabled,
  className,
  children,
}: {
  step: string;
  disabled: boolean;
  className?: string;
  children: ReactNode;
}) {
  const host = useRef<HTMLDivElement>(null);
  const previousStep = useRef<string | undefined>(undefined);
  useLayoutEffect(() => {
    const changed = previousStep.current !== step;
    previousStep.current = step;
    if (
      !changed ||
      disabled ||
      !host.current ||
      typeof host.current.animate !== "function"
    )
      return;
    const animation = host.current.animate(
      [
        { opacity: 0.55, transform: "translateY(5px)", filter: "blur(1px)" },
        { opacity: 1, transform: "translateY(0)", filter: "blur(0px)" },
      ],

      { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    return () => animation.cancel();
  }, [step, disabled]);
  return (
    <div
      className={`${styles.step}${className ? ` ${className}` : ""}`}
      data-motion-disabled={disabled || undefined}
      ref={host}
    >
      {children}
    </div>
  );
}

export default function TokenTradeForm(
  props: TradeFormProps & { direction: TradeDirection },
) {
  const { t: tr } = useLocale();

  const demo = useLaunchpadDemo();
  const wallet = useWallet();
  const market = useMarketDemo();
  const chain = getTokenChain(props.token);
  const pair = chain ? TOKEN_CHAINS[chain] : undefined;
  if (wallet.address)
    return (
      <output aria-live="polite" className={styles.copy}>
        {tr("Trading is not connected for this wallet yet.")}
      </output>
    );

  if (!chain || !demoTradeConfiguredForToken(props.token))
    return (
      <output aria-live="polite" className={styles.copy}>
        {pair
          ? tr(
              "{value0} trading quotes and execution are unavailable on {value1}.",
              { value0: pair.paymentSymbol, value1: pair.name },
            )
          : tr("Trading quotes and execution are unavailable for this chain.")}
      </output>
    );

  // Preserve the parent draft but immediately discard accepted work when its
  // account, network, authentication or token availability ceases to apply.
  return (
    <TradeSession
      {...props}
      chain={chain}
      key={`${chain}:${props.token.id}:${props.token.symbol}:${props.direction}:${demo.sessionKey}:${demo.preview}:${demo.network}:${demo.authenticated}:${demo.tradeAvailability}:${market.generation}`}
    />
  );
}

function TradeSession({
  token,
  amount,
  onAmountChange,
  balances,
  onSettled,
  direction,
  restoreFocus,
  onRequestHandoffFocus,
  onFocusRestored,
  chain,
}: TradeFormProps & { direction: TradeDirection; chain: TokenChain }) {
  const { t: tr } = useLocale();

  const demo = useLaunchpadDemo();
  const pair = TOKEN_CHAINS[chain];
  const paymentSymbol = pair.paymentSymbol;
  const { allowed } = useAnimationPreferences();
  const reduceMotion = !allowed("updates");
  const { toast } = useToast();
  const market = useMarketDemo();
  const details = demoTokenDetails(token, market.pools[tokenChainKey(token)]);
  const bondingPool =
    market.bondingDemo &&
    tokenChainKey(token) === LAUNCHPAD_BONDING_DEMO_TOKEN_KEY
      ? market.pools[LAUNCHPAD_BONDING_DEMO_TOKEN_KEY]
      : undefined;
  const curveAmount =
    direction === "buy" && bondingPool
      ? curveCompletionAmount(bondingPool)
      : undefined;
  const [stage, setStage] = useState<Stage>("entry");
  const [attempt, setAttempt] = useState<Attempt>();
  const [failure, setFailure] = useState("");
  const [gateOutcome, setGateOutcome] = useState<
    "success" | "rejected" | "error"
  >("success");
  const [clock, setClock] = useState(0);
  const [editingAmount, setEditingAmount] = useState<string>();
  const [rejectedAmount, setRejectedAmount] = useState("");
  const inputRejected = useRef(false);
  const inputId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousStage = useRef<Stage | undefined>(undefined);
  const operation = useRef(0);
  const reportedToasts = useRef(new Set<string>());
  const errorId = useId();
  const exactAmountId = useId();
  const amountDisplay = tradeAmountInputDisplay(amount);
  const displayAmount =
    editingAmount === amount ? amount : (amountDisplay?.value ?? amount);
  useFittedAmount(inputRef, displayAmount, stage === "entry");
  const roundedAmount = editingAmount !== amount && amountDisplay?.rounded;
  const spendSymbol = direction === "buy" ? paymentSymbol : token.symbol;
  const receiveSymbol = direction === "buy" ? token.symbol : paymentSymbol;
  const formatSpend =
    direction === "buy" ? formatPaymentAmount : formatTokenQuantity;
  const formatReceive =
    direction === "buy" ? formatTokenQuantity : formatPaymentAmount;
  const spendBalance = direction === "buy" ? balances.payment : balances.token;
  const amountError = tradeAmountError(amount, spendBalance);
  const inputError = rejectedAmount || (amount ? amountError : undefined);
  const clearInputRejection = () => {
    inputRejected.current = false;
    setRejectedAmount("");
  };
  const amountDescription =
    [
      inputError ? errorId : undefined,
      roundedAmount ? exactAmountId : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined;
  const amountUnits = bridgeAmountToUnits(amount, DEMO_TRADE_DECIMALS);
  const amountMatches = (value: string) =>
    amountUnits !== undefined &&
    amountUnits > BigInt(0) &&
    amountUnits === bridgeAmountToUnits(value, DEMO_TRADE_DECIMALS);
  const eligible =
    demo.preview &&
    Boolean(demo.account) &&
    demo.network === chain &&
    demo.authenticated;
  // An accepted quote keeps its exact reviewed price until expiry; new entry
  // quotes follow the public sample market without interrupting confirmation.
  const quotePrice =
    stage === "entry"
      ? details?.priceUsdExact
      : (attempt?.quote.priceUsd ?? details?.priceUsdExact);
  const quotePool =
    stage === "entry"
      ? market.pools[tokenChainKey(token)]
      : attempt?.quote.pool;
  const request = useMemo<DemoTradeRequest | undefined>(
    () =>
      demo.preview &&
      demo.account &&
      demo.network === chain &&
      !amountError &&
      !rejectedAmount &&
      quotePrice
        ? {
            account: demo.account,
            network: chain,
            tokenId: token.id,
            symbol: token.symbol,
            direction,
            amount,
            priceUsd: quotePrice,
            pool: quotePool,
            marketGeneration: market.generation,
            balances: { payment: balances.payment, token: balances.token },
          }
        : undefined,
    [
      demo.account,
      demo.preview,
      demo.network,
      chain,
      amountError,
      rejectedAmount,
      token.id,
      token.symbol,
      direction,
      amount,
      quotePrice,
      quotePool,
      market.generation,
      balances.payment,
      balances.token,
    ],
  );
  const quote = useTradeQuote(request, demo.quoteOutcome);
  const receiveContext = JSON.stringify([
    demo.sessionKey,
    demo.account,
    chain,
    token.id,
    token.symbol,
    direction,
    balances.payment,
    balances.token,
  ]);
  const [receivePreview, setReceivePreview] = useState<TradeReceivePreview>();
  const currentReceive = selectTradeReceivePreview(receivePreview, {
    contextKey: receiveContext,
    valid: Boolean(request),
    status: quote.status,
    amount: quote.quote?.receiveAmount,
  });
  if (currentReceive !== receivePreview) setReceivePreview(currentReceive);
  const reviewed = attempt?.quote;
  const approvalRequired = stage === "review" && attempt?.approvalRequired;
  const approvalLimit = reviewed ? demoTradeApprovalLimit(reviewed) : "";
  const reviewedProblem =
    reviewed && request
      ? demoTradeQuoteProblem(reviewed, request, clock)
      : "context";
  const pending = pendingStages.has(stage);
  const purchase = direction === "buy";
  const tradeName = purchase ? "purchase" : "sale";

  const notifyOutcome = (
    outcome: "success" | "rejected" | "error" | "cancelled",
    description: string,
  ) => {
    const id = `trade:${errorId}:${direction}:${operation.current}:${reviewed?.createdAt ?? "gate"}:${stage}:${outcome}`;
    if (reportedToasts.current.has(id)) return;
    reportedToasts.current.add(id);
    toast({
      id,
      title:
        outcome === "success"
          ? purchase
            ? "Purchase complete"
            : "Sale complete"
          : outcome === "rejected"
            ? "Request declined"
            : outcome === "cancelled"
              ? "Trade cancelled"
              : "Trade interrupted",
      description,
      variant:
        outcome === "success"
          ? "success"
          : outcome === "error"
            ? "error"
            : "info",
      thumbnail:
        outcome === "success" ? { src: token.image, alt: "" } : undefined,
    });
  };

  useEffect(() => {
    const changed = previousStage.current !== stage;
    if (!changed && !restoreFocus) return;
    if (changed) {
      const target = stage === "entry" ? inputRef.current : headingRef.current;
      target
        ?.closest<HTMLElement>("[data-trade-sheet-scroll]")
        ?.scrollTo({ top: 0, behavior: reduceMotion ? "instant" : "smooth" });
    }
    if (stage === "entry") {
      if (restoreFocus) {
        const frame = window.requestAnimationFrame(() => {
          inputRef.current?.focus({ preventScroll: true });
          onFocusRestored();
        });
        previousStage.current = stage;
        return () => window.cancelAnimationFrame(frame);
      }
      if (previousStage.current && previousStage.current !== "entry")
        inputRef.current?.focus({ preventScroll: true });
    } else headingRef.current?.focus({ preventScroll: true });
    previousStage.current = stage;
  }, [stage, restoreFocus, onFocusRestored, reduceMotion]);

  useEffect(() => {
    if (
      !reviewed ||
      ["entry", "success", "error", "rejected", "cancelled"].includes(stage)
    )
      return;
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [reviewed, stage]);

  const fail = (message: string, rejected: boolean) => {
    setFailure(message);
    setStage(rejected ? "rejected" : "error");
    notifyOutcome(rejected ? "rejected" : "error", message);
  };
  const finishPending = useEffectEvent(() => {
    if (stage === "connecting") {
      onRequestHandoffFocus();
      demo.connectDemo();
    } else if (stage === "switching") {
      if (gateOutcome === "success") {
        onRequestHandoffFocus();
        demo.setNetwork(chain);
      } else fail("The network change was declined. You can try again.", true);
    } else if (stage === "signing") {
      if (gateOutcome === "success") {
        onRequestHandoffFocus();
        demo.setAuthenticated(true);
        setStage("entry");
      } else
        fail(
          gateOutcome === "rejected"
            ? "Wallet verification was declined."
            : "Wallet verification could not be completed. Please try again.",
          gateOutcome === "rejected",
        );
    } else if (stage === "approving") {
      if (attempt?.outcome === "rejected")
        fail(
          "The token approval was declined. Your balance is unchanged.",
          true,
        );
      else if (attempt?.outcome === "error")
        fail(
          "Token approval could not be completed. Your balance is unchanged.",
          false,
        );
      else setStage("approval-confirming");
    } else if (stage === "approval-confirming") {
      if (attempt && demo.approveTradeAllowance(attempt.quote))
        setStage("approved");
      else
        fail(
          "This approval is no longer available. Request a new quote.",
          false,
        );
    } else if (stage === "submitting") {
      if (attempt?.outcome === "rejected")
        fail(`The ${tradeName} was declined. Your balance is unchanged.`, true);
      else if (attempt?.outcome === "error")
        fail(
          `The ${tradeName} could not be submitted. Your balance is unchanged.`,
          false,
        );
      else setStage("confirming");
    } else if (stage === "confirming" && attempt) {
      let executed: DemoTradeQuote | undefined;
      if (
        demo.settleWithAllowance(attempt.quote, () => {
          executed = onSettled(attempt.quote);
          return Boolean(executed);
        }) &&
        executed
      ) {
        setAttempt({ ...attempt, quote: executed });
        setStage("success");
        notifyOutcome(
          "success",
          tr("{amount} {symbol} added to your local demo balance.", {
            amount:
              formatReceive(executed.receiveAmount) ?? executed.receiveAmount,
            symbol: receiveSymbol,
          }),
        );
      } else
        fail(
          "The price or available balance changed. Request a new quote.",
          false,
        );
    }
  });

  useEffect(() => {
    if (!pendingStages.has(stage)) return;
    const timer = window.setTimeout(
      () => finishPending(),
      stage === "confirming" ? 1600 : 1100,
    );
    return () => window.clearTimeout(timer);
  }, [stage]);

  const backToEntry = () => {
    setAttempt(undefined);
    setFailure("");
    setStage("entry");
  };
  const review = () => {
    if (inputRejected.current) {
      inputRef.current?.focus({ preventScroll: true });
      return;
    }
    ++operation.current;
    if (!demo.preview || !demo.account) {
      setStage("connecting");
      return;
    }
    if (demo.network !== chain) {
      setStage("network");
      return;
    }
    if (!demo.isAuthenticated()) {
      setStage("auth");
      return;
    }
    if (
      !request ||
      !quote.quote ||
      quote.status !== "ready" ||
      demoTradeQuoteProblem(quote.quote, request, Date.now())
    )
      return;
    setClock(Date.now());
    setAttempt({
      quote: quote.quote,
      outcome: demo.tradeOutcome,
      approvalRequired: demo.prepareTradeAllowance(quote.quote),
    });
    setStage("review");
  };
  const confirm = () => {
    if (
      !demo.isAuthenticated() ||
      !reviewed ||
      !request ||
      demoTradeQuoteProblem(reviewed, request, Date.now())
    ) {
      fail("This quote is no longer available. Request a new quote.", false);
      return;
    }
    setStage(!demo.hasTradeAllowance(reviewed) ? "approval" : "submitting");
  };
  const refreshQuote = () => {
    backToEntry();
    quote.refresh();
  };
  const approve = () => {
    if (
      !demo.isAuthenticated() ||
      !reviewed ||
      !request ||
      demoTradeQuoteProblem(reviewed, request, Date.now())
    ) {
      fail("This quote is no longer available. Request a new quote.", false);
      return;
    }
    setStage("approving");
  };

  if (stage === "entry" && bondingPool?.completed)
    return (
      <div className={styles.status}>
        <p className={styles.copy}>
          {tr(
            "Bonding complete. This token is ready on Swap with its core liquidity protected.",
          )}
        </p>
        <Button render={<Link href="/swap?token=assetchain%3Adfk" />}>
          {tr("Trade on Swap")}
        </Button>
        <Button
          render={<Link href="/swap/liquidity?token=assetchain%3Adfk" />}
          variant="secondary"
        >
          {tr("View liquidity")}
        </Button>
      </div>
    );

  if (
    demo.tradeAvailability === "migrating" ||
    (demo.tradeAvailability === "legacy" && purchase)
  )
    return (
      <div className={styles.status}>
        <p className={styles.copy}>
          {demo.tradeAvailability === "migrating"
            ? tr("Bonding curve completed. Liquidity migration in progress.")
            : tr(
                "Buying is unavailable for this legacy token. You can still sell your tokens.",
              )}
        </p>
        <Button disabled variant={direction}>
          {tr("Trading unavailable")}
        </Button>
      </div>
    );

  if (stage === "entry")
    return (
      <TradeStep disabled={reduceMotion} step={stage}>
        <form
          className={styles.panel}
          onSubmit={(event) => {
            event.preventDefault();
            review();
          }}
        >
          <div className={styles.entryFields}>
            {!details?.priceUsdExact && (
              <p className={styles.copy}>
                {tr("Trading opens when this token has a market price.")}
              </p>
            )}
            <InputSurface className={styles.amountField}>
              <div className={styles.fieldHead}>
                <label htmlFor={inputId}>
                  {purchase ? tr("You pay") : tr("You sell")}
                </label>
                <span>
                  {tr("Balance")}{" "}
                  <strong>
                    <AnimatedNumber
                      value={
                        demo.account ? (formatSpend(spendBalance) ?? "—") : "0"
                      }
                    />
                  </strong>
                </span>
              </div>
              <div className={styles.amountRow}>
                <NumericFormat
                  allowNegative={false}
                  aria-describedby={amountDescription}
                  aria-invalid={Boolean(inputError)}
                  aria-label={
                    purchase
                      ? tr("Amount to spend in {value0}", {
                          value0: paymentSymbol,
                        })
                      : tr("Amount of {value0} to sell", {
                          value0: token.symbol,
                        })
                  }
                  className={styles.amountInput}
                  getInputRef={inputRef}
                  id={inputId}
                  inputMode="decimal"
                  isAllowed={({ value }) => {
                    // Installed NumericFormat calls this only from its native
                    // change handler, never prop or blur normalization.
                    const limit = tradeAmountInputLimit(value, {
                      direction,
                      balance:
                        demo.preview && demo.account ? spendBalance : undefined,
                      totalSupply: details?.totalSupply,
                    });
                    if (limit.allowed) {
                      clearInputRejection();
                      return true;
                    }
                    inputRejected.current = true;
                    setRejectedAmount(
                      limit.reason === "balance"
                        ? tr(
                            "Amount exceeds your available {symbol} balance.",
                            {
                              symbol: spendSymbol,
                            },
                          )
                        : limit.reason === "supply"
                          ? tr("Amount exceeds this token's total supply.")
                          : limit.reason === "precision"
                            ? tr("Use up to 18 decimal places.")
                            : tr("Enter a valid amount."),
                    );
                    return false;
                  }}
                  maxLength={80}
                  onBlur={() => setEditingAmount(undefined)}
                  onValueChange={({ value }, sourceInfo) => {
                    const edit = tradeAmountFromInputChange(value, {
                      source: sourceInfo.source,
                      eventType: sourceInfo.event?.type,
                    });
                    if (edit === undefined) return;
                    clearInputRejection();
                    setEditingAmount(edit);
                    onAmountChange(edit);
                  }}
                  placeholder="0.00"
                  thousandSeparator=","
                  value={displayAmount}
                  valueIsNumericString
                />

                <span className={styles.currency}>
                  {purchase && chain === "assetchain" ? (
                    <Icon.xRWAIcon className="size-6" />
                  ) : (
                    <ImageComponent
                      alt=""
                      className="size-6 rounded-full"
                      src={purchase ? pair.paymentIcon : token.image}
                    />
                  )}
                  {spendSymbol}
                </span>
              </div>
              {roundedAmount && amountDisplay ? (
                <p className="sr-only" id={exactAmountId}>
                  {tr("Exact amount: ")}
                  {amountDisplay.exact} {spendSymbol}
                  {tr(". The visible amount is rounded for readability.")}
                </p>
              ) : null}
            </InputSurface>
            {purchase && (
              <div className={styles.fixedPresets}>
                <div className={styles.presetLabel}>
                  {tr("Quick amount ")}
                  <span>{spendSymbol}</span>
                </div>
                <div className={styles.presetRow}>
                  {["10", "50", "100", "250"].map((value) => (
                    <button
                      aria-label={tr("Spend {value0} {value1}", {
                        value0: value,
                        value1: spendSymbol,
                      })}
                      aria-pressed={amountMatches(value)}
                      key={value}
                      onClick={() => {
                        clearInputRejection();
                        setEditingAmount(undefined);
                        onAmountChange(value);
                      }}
                      type="button"
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <fieldset
              aria-label={tr("Use a percentage of your balance")}
              className={styles.presetRow}
            >
              {[25, 50, 75, 100].map((percent) => (
                <button
                  aria-label={tr("Use {value0}% of balance", {
                    value0: percent,
                  })}
                  aria-pressed={
                    Boolean(demo.account) &&
                    amountMatches(tradeBalancePercentage(spendBalance, percent))
                  }
                  disabled={!demo.account}
                  key={percent}
                  onClick={() => {
                    clearInputRejection();
                    setEditingAmount(undefined);
                    onAmountChange(
                      tradeBalancePercentage(spendBalance, percent),
                    );
                  }}
                  type="button"
                >
                  {percent === 100 ? tr("Max") : `${percent}%`}
                </button>
              ))}
            </fieldset>
            {curveAmount && (
              <button
                className={styles.secondary}
                disabled={
                  !demo.account ||
                  Boolean(tradeAmountError(curveAmount, balances.payment))
                }
                onClick={() => {
                  clearInputRejection();
                  setEditingAmount(undefined);
                  onAmountChange(curveAmount);
                }}
                type="button"
              >
                {tr("Complete curve")}
              </button>
            )}
            <div className={styles.receiveField}>
              <span className={styles.receiveLabel}>
                {quote.status === "loading" && currentReceive
                  ? tr("You receive · Updating…")
                  : tr("You receive")}
              </span>
              <output
                aria-busy={quote.status === "loading" || undefined}
                aria-live="polite"
                className={styles.receiveValue}
              >
                <AnimatedNumber
                  value={
                    currentReceive
                      ? `≈ ${formatReceive(currentReceive.amount)}`
                      : quote.status === "loading"
                        ? "…"
                        : !amount
                          ? "0"
                          : "—"
                  }
                />

                <span className={styles.receiveSymbol}>{receiveSymbol}</span>
              </output>
            </div>
            {details?.priceUsd !== undefined && (
              <div className={styles.rateRow}>
                <span>1 {token.symbol}</span>
                <TokenPrice value={details.priceUsdExact} />
              </div>
            )}
            {inputError ? (
              <p className={styles.error} id={errorId} role="alert">
                {inputError}
              </p>
            ) : null}
            {quote.status === "error" || quote.status === "expired" ? (
              <div className={styles.error} role="alert">
                {quote.status === "expired"
                  ? tr("Quote expired.")
                  : quote.error}{" "}
                <button
                  className={styles.secondary}
                  onClick={quote.refresh}
                  type="button"
                >
                  {tr("Refresh quote")}
                </button>
              </div>
            ) : null}
          </div>
          <Button
            className="w-full"
            disabled={
              Boolean(rejectedAmount) ||
              (eligible &&
                (!quotePrice ||
                  Boolean(amountError) ||
                  quote.status !== "ready"))
            }
            type="submit"
            variant={demo.account ? direction : "default"}
          >
            {!demo.account
              ? tr("Connect Wallet")
              : demo.network !== chain
                ? tr("Switch wallet to {value0}", { value0: pair.name })
                : !demo.authenticated
                  ? tr(WALLET_AUTH_COPY.action)
                  : !quotePrice
                    ? tr("Waiting for market price")
                    : purchase
                      ? tr("Buy {value0}", { value0: token.symbol })
                      : tr("Sell {value0}", { value0: token.symbol })}
          </Button>
        </form>
      </TradeStep>
    );

  const titles: Partial<Record<Stage, string>> = {
    connecting: tr("Connecting wallet…"),
    network: tr("Switch wallet to {network}", { network: pair.name }),
    switching: tr("Switching wallet network…"),
    auth: tr(WALLET_AUTH_COPY.action),
    signing: tr(WALLET_AUTH_COPY.pending),
    review: purchase ? tr("Review purchase") : tr("Review sale"),
    approval: tr("Approve {symbol}", { symbol: spendSymbol }),
    approving: tr("Waiting for approval…"),
    "approval-confirming": tr("Confirming approval…"),
    approved: tr("Approval complete"),
    submitting: purchase ? tr("Confirm purchase") : tr("Confirm sale"),
    confirming: tr("Confirming transaction…"),
    success: purchase ? tr("Purchase complete") : tr("Sale complete"),
    rejected: tr("Request declined"),
    error: tr("Something went wrong"),
    cancelled: tr("Trade cancelled"),
  };
  const pendingCopy: Partial<Record<Stage, string>> = {
    connecting: tr("Connecting to the selected wallet."),
    switching: tr("Waiting for the {network} connection.", {
      network: pair.name,
    }),
    signing: tr(WALLET_AUTH_COPY.prompt),
    approving: tr("Waiting for permission to use {symbol}.", {
      symbol: spendSymbol,
    }),
    "approval-confirming": tr("Waiting for the approval confirmation."),
    submitting: tr("Waiting for transaction confirmation in your wallet."),
    confirming: tr("Waiting for the transaction receipt."),
  };
  const failureCopy =
    failure === `The ${tradeName} was declined. Your balance is unchanged.`
      ? purchase
        ? tr("The purchase was declined. Your balance is unchanged.")
        : tr("The sale was declined. Your balance is unchanged.")
      : failure ===
          `The ${tradeName} could not be submitted. Your balance is unchanged.`
        ? purchase
          ? tr(
              "The purchase could not be submitted. Your balance is unchanged.",
            )
          : tr("The sale could not be submitted. Your balance is unchanged.")
        : tr(failure);
  const completed = stage === "success" || stage === "approved";
  const failed = stage === "error" || stage === "rejected";
  const StatusIcon = pending
    ? RefreshCircle
    : completed
      ? CheckCircle
      : failed
        ? DangerCircle
        : stage === "cancelled"
          ? CloseCircle
          : InfoCircle;

  return (
    <TradeStep className={styles.status} disabled={reduceMotion} step={stage}>
      <header className={styles.statusHeader}>
        <div
          className={styles.statusArt}
          data-pending={pending || undefined}
          data-tone={completed ? "success" : failed ? "error" : "info"}
        >
          <ImageComponent alt="" height={76} src={token.image} width={76} />
          <span className={styles.statusBadge}>
            <StatusIcon aria-hidden="true" size={27} />
          </span>
        </div>
        <h3
          className={styles.heading}
          data-launchpad-heading
          ref={headingRef}
          tabIndex={-1}
        >
          {titles[stage]}
        </h3>
        <div aria-atomic="true" aria-live="polite">
          {pending ? (
            <p className={styles.pending}>{pendingCopy[stage]}</p>
          ) : null}
          {stage === "network" ? (
            <p className={styles.copy}>
              {tr("Switch your wallet to {network} to trade {symbol}.", {
                network: pair.name,
                symbol: token.symbol,
              })}
            </p>
          ) : null}
          {stage === "auth" ? (
            <p className={styles.copy}>{tr(WALLET_AUTH_COPY.prompt)}</p>
          ) : null}
          {stage === "approval" ? (
            <p className={styles.copy}>
              {tr("Allow up to")}{" "}
              <Tooltip>
                <TooltipTrigger
                  aria-label={`${approvalLimit} ${spendSymbol}`}
                  className="cursor-default border-0 bg-transparent p-0 text-inherit underline decoration-dotted underline-offset-4"
                  render={<button type="button" />}
                >
                  {formatSpend(approvalLimit)} {spendSymbol}
                </TooltipTrigger>
                <TooltipContent>
                  {approvalLimit} {spendSymbol}
                </TooltipContent>
              </Tooltip>{" "}
              {tr(
                "for this token’s trades. This finite limit is your current balance. Future trades reuse the remaining approval; each trade still needs confirmation.",
              )}
            </p>
          ) : null}
          {stage === "approved" ? (
            <p className={styles.copy}>
              {purchase
                ? tr(
                    "Your token approval is ready. Confirm the purchase to continue.",
                  )
                : tr(
                    "Your token approval is ready. Confirm the sale to continue.",
                  )}
            </p>
          ) : null}
          {stage === "rejected" || stage === "error" ? (
            <p className={styles.error}>{failureCopy}</p>
          ) : null}
          {stage === "cancelled" ? (
            <p className={styles.copy}>
              {tr("The request was cancelled. Your balance is unchanged.")}
            </p>
          ) : null}
          {stage === "success" && reviewed ? (
            <p className={styles.successReceive}>
              <span>{tr("Received")}</span>
              <strong className={styles.amount}>
                {formatReceive(reviewed.receiveAmount)} {receiveSymbol}
              </strong>
              <small>{tr("Added to your local demo balance.")}</small>
            </p>
          ) : null}
        </div>
      </header>
      {reviewed && ["review", "approved", "success"].includes(stage) ? (
        <dl className={styles.summary}>
          <div>
            <dt>{stage === "success" ? tr("Spent") : tr("You pay")}</dt>
            <dd>
              {formatSpend(reviewed.amount)} {spendSymbol}
            </dd>
          </div>
          {stage !== "success" && (
            <div>
              <dt>{tr("You receive")}</dt>
              <dd className="font-semibold">
                {formatReceive(reviewed.receiveAmount)} {receiveSymbol}
              </dd>
            </div>
          )}
          {stage !== "success" ? (
            <>
              <div>
                <dt>{tr("Minimum received")}</dt>
                <dd>
                  {formatReceive(reviewed.minimumReceived)} {receiveSymbol}
                </dd>
              </div>
              <div>
                <dt>{tr("Fee")}</dt>
                <dd>
                  {formatPaymentAmount(reviewed.fee)} {reviewed.feeSymbol}
                </dd>
              </div>
            </>
          ) : null}
          <div>
            <dt>{tr("Network")}</dt>
            <dd>{pair.name}</dd>
          </div>
          <div>
            <dt>{tr("Account")}</dt>
            <dd>
              <Tooltip>
                <TooltipTrigger render={<span />}>
                  {accountDisplay(reviewed.account).shortAddress}
                </TooltipTrigger>
                <TooltipContent>
                  {accountDisplay(reviewed.account).shortAddress}
                </TooltipContent>
              </Tooltip>
            </dd>
          </div>
        </dl>
      ) : null}
      {reviewed && (stage === "review" || stage === "approved") ? (
        <p aria-live="off" className={styles.notice}>
          {reviewedProblem
            ? tr("Quote expired or changed. Refresh before continuing.")
            : tr("Quote expires in {value0}s", {
                value0: Math.max(
                  0,
                  Math.ceil((reviewed.expiresAt - clock) / 1000),
                ),
              })}
        </p>
      ) : null}
      <div className={styles.actions}>
        {stage === "network" ? (
          <Button
            onClick={() => {
              setGateOutcome(demo.networkOutcome);
              setStage("switching");
            }}
          >
            {tr("Switch wallet to {network}", { network: pair.name })}
          </Button>
        ) : null}
        {stage === "auth" ? (
          <Button
            onClick={() => {
              setGateOutcome(demo.authOutcome);
              setStage("signing");
            }}
          >
            {tr(WALLET_AUTH_COPY.action)}
          </Button>
        ) : null}
        {stage === "review" || stage === "approved" ? (
          reviewedProblem ? (
            <Button onClick={refreshQuote} variant={direction}>
              {tr("Refresh quote")}
            </Button>
          ) : (
            <Button onClick={confirm} variant={direction}>
              {approvalRequired ? (
                <>
                  {tr("Continue")}{" "}
                  <ArrowRight
                    aria-hidden="true"
                    className={styles.continueArrow}
                    size={16}
                  />
                </>
              ) : purchase ? (
                tr("Buy {value0}", { value0: token.symbol })
              ) : (
                tr("Sell {value0}", { value0: token.symbol })
              )}
            </Button>
          )
        ) : null}
        {stage === "approval" ? (
          <Button
            disabled={Boolean(reviewedProblem)}
            onClick={approve}
            variant={direction}
          >
            {tr("Approve {symbol}", { symbol: spendSymbol })}
          </Button>
        ) : null}
        {stage === "approval" && reviewedProblem ? (
          <button
            className={styles.secondary}
            onClick={refreshQuote}
            type="button"
          >
            {tr("Refresh quote")}
          </button>
        ) : null}
        {stage === "success" && bondingPool?.completed ? (
          <>
            <Button render={<Link href="/swap?token=assetchain%3Adfk" />}>
              {tr("Trade on Swap")}
            </Button>
            <Button
              render={<Link href="/swap/liquidity?token=assetchain%3Adfk" />}
              variant="secondary"
            >
              {tr("View liquidity")}
            </Button>
          </>
        ) : ["error", "rejected", "cancelled", "success"].includes(stage) ? (
          <Button
            onClick={
              stage === "success"
                ? () => {
                    onAmountChange("");
                    backToEntry();
                  }
                : backToEntry
            }
            variant={direction}
          >
            {stage === "success"
              ? tr("Trade {value0} again", { value0: token.symbol })
              : tr("Try again")}
          </Button>
        ) : null}
        {pending ? (
          <button
            className={styles.secondary}
            onClick={() => {
              setStage("cancelled");
              notifyOutcome(
                "cancelled",
                "The request stopped. Your local demo balance is unchanged.",
              );
            }}
            type="button"
          >
            {tr("Cancel")}
          </button>
        ) : !["error", "rejected", "cancelled", "success"].includes(stage) ? (
          <button
            className={styles.secondary}
            onClick={() => {
              if (!["review", "approved", "approval"].includes(stage))
                notifyOutcome(
                  "cancelled",
                  "The request stopped. Your local demo balance is unchanged.",
                );
              backToEntry();
            }}
            type="button"
          >
            {stage === "review" || stage === "approved" || stage === "approval"
              ? tr("Edit amount")
              : tr("Cancel")}
          </button>
        ) : null}
      </div>
    </TradeStep>
  );
}
