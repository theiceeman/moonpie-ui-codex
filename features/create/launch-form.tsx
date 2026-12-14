"use client";

import {
  AltArrowDown,
  ArrowRight,
  Gallery,
  LinkRoundAngle,
} from "@solar-icons/react-perf/BoldDuotone";
import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Controller,
  type FieldError,
  type FieldPath,
  get,
  useFormState,
  useWatch,
} from "react-hook-form";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import { AutoHeight } from "@/components/ui/auto-height";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  FieldArea,
  FieldFileUpload,
  FieldInput,
  FieldRadioGroup,
} from "@/components/ui/field";
import Form, { useZodForm } from "@/components/ui/form";
import { FormSection } from "@/components/ui/form-section";
import { InfoModal } from "@/components/ui/info-modal";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { TokenChain } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { LaunchpadWalletControl } from "@/features/demo/launchpad-wallet-control";
import { useLaunchpadExecution } from "@/features/execution/launchpad-execution-provider";
import { useOptionalTestnetAssets } from "@/features/profile/testnet-assets-provider";
import { useWallet } from "@/features/wallet/wallet-provider";
import {
  bridgeAmountFromUnits,
  formatBridgeBalance,
} from "@/lib/bridge-amount";
import { launchInitialBuyUnits } from "@/lib/launch-demo";
import {
  DEMO_LAUNCH_BALANCE,
  DEMO_LAUNCH_SUPPLY,
  demoLaunchBalanceMessage,
  estimateDemoLaunch,
} from "@/lib/launch-estimate-demo";
import {
  LAUNCH_SAMPLE_IMAGE_PATH,
  sampleLaunchDetails,
} from "@/lib/launch-sample";
import { formatTestnetUnits } from "@/lib/testnet/launchpad-rpc";
import { TESTNET_MARKETS } from "@/lib/testnet/market-api";
import { formatTestnetAssetUnits } from "@/lib/testnet/wallet-assets";
import {
  formatLaunchAmount,
  formatPaymentAmount,
  formatTokenQuantity,
} from "@/lib/token-amount-format";
import { TOKEN_CHAINS } from "@/lib/token-chains";
import {
  type InitialBuyUnit,
  type LaunchFormInput,
  type LaunchFormValues,
  launchFormSchema,
  tokenIdentitySchema,
} from "@/lib/validations/token-schema";
import styles from "./create.module.css";
import { CreationFee } from "./creation-fee";
import { launchAllocationQuantity } from "./launch-allocation";
import { LaunchAmountInput } from "./launch-amount-input";
import {
  launchDraftSourceOnConnect,
  launchExecutionDraftScope,
  launchExecutionNotice,
} from "./launch-execution-policy";
import { LaunchGuide } from "./launch-guide";
import { launchClipboardImage } from "./launch-image-paste";
import { LaunchReview } from "./launch-review";
import { TokenDraftPreview } from "./token-draft-preview";
import { useLaunchDraft } from "./use-launch-draft";
import { useTestnetLaunchPurchasePreview } from "./use-testnet-launch-purchase-preview";

const supplyPercentages = [10, 20, 30, 40, 50];
const socialFields = [
  { key: "telegram", label: "Telegram", hint: "https://t.me/your-channel" },
  { key: "twitter", label: "Twitter/X", hint: "https://x.com/your-username" },
  { key: "website", label: "Website", hint: "https://your-website.com" },
] as const;

type LaunchFormProps = {
  mode: "quick" | "structured";
  active?: boolean;
  chain?: TokenChain;
};

export default function LaunchForm(props: LaunchFormProps) {
  const execution = useLaunchpadExecution();
  const wallet = useWallet();
  const scope = {
    mode: execution.mode,
    chain: props.chain ?? "assetchain",
    chainId: wallet.address ? wallet.chainId : undefined,
    providerId: wallet.address ? wallet.walletId : undefined,
    account: wallet.address,
    deployment:
      execution.mode === "testnet"
        ? TESTNET_MARKETS[props.chain ?? "assetchain"].factory
        : execution.context?.deployment,
  };
  const namespace = launchExecutionDraftScope(scope);
  const [transition, setTransition] = useState<{
    namespace?: string;
    draftFrom?: string;
  }>({ namespace });
  if (transition.namespace !== namespace)
    setTransition({
      namespace,
      draftFrom: launchDraftSourceOnConnect(transition.namespace, scope),
    });
  return (
    <LaunchFormSession
      {...props}
      draftFrom={transition.draftFrom}
      key={namespace ?? "demo"}
      namespace={namespace}
    />
  );
}

function LaunchFormSession({
  mode,
  active = true,
  chain = "assetchain",
  namespace,
  draftFrom,
}: LaunchFormProps & { namespace?: string; draftFrom?: string }) {
  const { t: tr } = useLocale();
  const execution = useLaunchpadExecution();
  const assets = useOptionalTestnetAssets();
  const simulation = execution.mode === "demo";
  const supplyOptions = supplyPercentages.map((value) => ({
    label: tr("{percentage}% Supply", { percentage: value }),
    value: String(value),
  }));

  const id = useId();
  const demo = useLaunchpadDemo();
  const wallet = useWallet();
  const hasSampleWallet =
    simulation && demo.preview && !wallet.address && Boolean(demo.account);
  const launchAccount = simulation ? demo.account : wallet.address;
  const [socialOpen, setSocialOpen] = useState(false);
  const [reviewed, setReviewed] = useState<LaunchFormValues | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [locked, setLocked] = useState(false);
  const fillContext = useRef({ active, locked, sessionKey: demo.sessionKey });
  fillContext.current = { active, locked, sessionKey: demo.sessionKey };
  const reviewButton = useRef<HTMLButtonElement>(null);
  const initialBuyDrafts = useRef<Partial<Record<InitialBuyUnit, string>>>({});
  const form = useZodForm({
    schema: launchFormSchema,
    mode: "onTouched",
    defaultValues: {
      mode,
      name: "",
      symbol: "",
      description: "",
      socialLinks: { telegram: "", twitter: "", website: "" },
      ...(mode === "quick"
        ? { liquidityAmount: "", initialBuyUnit: "payment" }
        : { percentage: "" }),
    },
  });
  const { clearDraft } = useLaunchDraft({
    mode,
    form,
    unitDrafts: initialBuyDrafts,
    namespace,
    draftFrom,
  });
  useEffect(() => {
    if (!active || locked || reviewOpen) return;
    const pasteImage = (event: ClipboardEvent) => {
      if (event.defaultPrevented) return;
      const pasted = launchClipboardImage(event.clipboardData);
      if (pasted.kind === "none") return;
      event.preventDefault();
      if (pasted.kind === "invalid") {
        form.setError("image", { message: pasted.message });
        return;
      }
      form.setValue("image", pasted.file, {
        shouldDirty: true,
        shouldTouch: true,
        shouldValidate: true,
      });
      setReviewed(null);
    };
    window.addEventListener("paste", pasteImage);
    return () => window.removeEventListener("paste", pasteImage);
  }, [active, locked, reviewOpen, form]);
  const {
    sampleFillRequest,
    sampleFillPending,
    consumeSampleFill,
    reportSampleFill,
    sessionKey,
  } = demo;
  useEffect(() => {
    if (!simulation || !active || !sampleFillPending || !sampleFillRequest)
      return;
    const nonce = sampleFillRequest;
    if (locked) {
      if (consumeSampleFill(nonce)) reportSampleFill(nonce, "blocked");
      return;
    }
    const controller = new AbortController();
    reportSampleFill(nonce, "loading");
    const fill = async () => {
      const response = await fetch(LAUNCH_SAMPLE_IMAGE_PATH, {
        signal: controller.signal,
        redirect: "error",
        credentials: "same-origin",
        cache: "force-cache",
      });
      if (
        !response.ok ||
        new URL(response.url).origin !== window.location.origin
      )
        throw new Error("Sample image unavailable.");
      const blob = await response.blob();
      const image = new File([blob], "moonpie-sample.jpg", { type: blob.type });
      const values = sampleLaunchDetails(image, mode, nonce);
      const current = fillContext.current;
      if (
        controller.signal.aborted ||
        !current.active ||
        current.locked ||
        current.sessionKey !== sessionKey ||
        !consumeSampleFill(nonce)
      )
        return;
      form.reset(values, { keepDefaultValues: true });
      initialBuyDrafts.current = {};
      setReviewed(null);
      reportSampleFill(nonce, "filled");
    };
    fill().catch(() => {
      if (!controller.signal.aborted && consumeSampleFill(nonce))
        reportSampleFill(nonce, "error");
    });
    return () => controller.abort();
  }, [
    active,
    simulation,
    locked,
    mode,
    sampleFillRequest,
    sampleFillPending,
    sessionKey,
    consumeSampleFill,
    reportSampleFill,
    form,
  ]);
  const percentage = useWatch({ control: form.control, name: "percentage" });
  const liquidityAmount = useWatch({
    control: form.control,
    name: "liquidityAmount",
  });
  const initialBuyUnit =
    useWatch({ control: form.control, name: "initialBuyUnit" }) ?? "payment";
  const symbol = useWatch({ control: form.control, name: "symbol" });
  const name = useWatch({ control: form.control, name: "name" });
  const description = useWatch({ control: form.control, name: "description" });
  const image = useWatch({ control: form.control, name: "image" });
  const identityReady = tokenIdentitySchema.safeParse({
    name,
    symbol,
    image,
  }).success;
  const purchaseDisabled = locked || !identityReady;
  const purchaseHint = !launchAccount
    ? "Connect your wallet to continue."
    : !identityReady
      ? "Upload a token image and enter its name and ticker to continue."
      : undefined;
  const [unitTokenPreview, setUnitTokenPreview] = useState<string>();
  useEffect(() => {
    if (!image) {
      setUnitTokenPreview(undefined);
      return;
    }
    const url = URL.createObjectURL(image);
    setUnitTokenPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [image]);
  const estimate = useMemo(() => {
    if (
      !simulation ||
      chain !== "assetchain" ||
      (mode === "structured" && !percentage)
    )
      return undefined;
    try {
      return estimateDemoLaunch(
        mode === "quick"
          ? { mode, liquidityAmount, initialBuyUnit }
          : { mode, percentage: percentage ?? "" },
      );
    } catch {
      return undefined;
    }
  }, [simulation, chain, mode, liquidityAmount, initialBuyUnit, percentage]);
  const insufficient = Boolean(
    hasSampleWallet && estimate && !estimate.affordable,
  );
  const payment = TOKEN_CHAINS[chain];
  const initialBuyUnits =
    mode === "quick" ? launchInitialBuyUnits(liquidityAmount) : undefined;
  const initialBuyAmount =
    initialBuyUnits === undefined
      ? "0"
      : bridgeAmountFromUnits(initialBuyUnits, 18);
  const allocationSelected =
    mode === "structured" &&
    supplyOptions.some((option) => option.value === percentage);
  const allocationQuantity = launchAllocationQuantity(percentage);
  const hasPurchase = allocationSelected || initialBuyAmount !== "0";
  const financialReady = Boolean(launchAccount) && identityReady;
  const walletOnSelectedChain =
    wallet.chainId === TESTNET_MARKETS[chain].chainId;
  const previewAccount =
    active &&
    execution.mode === "testnet" &&
    financialReady &&
    hasPurchase &&
    walletOnSelectedChain
      ? wallet.address
      : undefined;
  const teamAllocation = (allocationSelected ? Number(percentage) / 10 : 0) as
    | 0
    | 1
    | 2
    | 3
    | 4
    | 5;
  const purchaseRequest = useMemo(
    () =>
      previewAccount
        ? {
            chain,
            account: previewAccount,
            initialPurchaseAmount: initialBuyAmount,
            initialPurchaseUnit: initialBuyUnit,
            teamAllocation,
          }
        : undefined,
    [chain, initialBuyAmount, initialBuyUnit, previewAccount, teamAllocation],
  );
  const purchasePreview = useTestnetLaunchPurchasePreview(
    purchaseRequest,
    wallet.provider,
  );
  const purchaseQuote =
    purchasePreview.status === "ready" ? purchasePreview.quote : undefined;
  const purchaseQuotePending = purchasePreview.status === "loading";
  const purchaseQuoteError =
    purchasePreview.status === "error" ? purchasePreview.message : undefined;
  const liveTokenAmount = purchaseQuote
    ? formatTokenQuantity(purchaseQuote.tokenAmount)
    : undefined;
  const livePurchaseCost = purchaseQuote
    ? formatPaymentAmount(purchaseQuote.purchaseCost)
    : undefined;
  const actualDeployment =
    execution.mode === "testnet" &&
    chain === "assetchain" &&
    execution.deployment.status === "ready"
      ? execution.deployment.value
      : undefined;
  const actualBalance =
    actualDeployment &&
    execution.contextKey &&
    execution.balances.status === "ready" &&
    execution.balances.key === execution.contextKey &&
    execution.balances.value?.account.toLowerCase() ===
      wallet.address?.toLowerCase()
      ? execution.balances.value
      : undefined;
  const observedPayment =
    !simulation &&
    assets?.mode === "testnet" &&
    assets.account === wallet.address?.toLowerCase()
      ? assets.networks
          .find((network) => network.chainId === TESTNET_MARKETS[chain].chainId)
          ?.snapshot?.assets.find(
            (asset) =>
              asset.address?.toLowerCase() ===
                TESTNET_MARKETS[chain].payment.toLowerCase() &&
              asset.status === "ready",
          )
      : undefined;
  const paymentSymbol = simulation
    ? payment.paymentSymbol
    : (observedPayment?.symbol ??
      purchaseQuote?.paymentSymbol ??
      actualDeployment?.paymentSymbol ??
      "—");
  const paymentIcon = simulation ? payment.paymentIcon : undefined;
  const balanceText =
    hasSampleWallet && chain === "assetchain"
      ? `${formatLaunchAmount(String(DEMO_LAUNCH_BALANCE))} xRWA`
      : observedPayment?.balanceRaw !== undefined &&
          observedPayment.decimals !== undefined
        ? `${formatLaunchAmount(formatTestnetAssetUnits(observedPayment.balanceRaw, observedPayment.decimals) ?? "—")} ${observedPayment.symbol}`
        : actualBalance
          ? `${formatLaunchAmount(formatTestnetUnits(actualBalance.paymentRaw, actualBalance.paymentDecimals))} ${actualBalance.paymentSymbol}`
          : simulation
            ? "N/A"
            : "—";
  const executionNotice = launchExecutionNotice(execution.mode, chain);
  const hasTokenTicker = Boolean(symbol?.trim());
  const tokenUnitLabel = `$${symbol?.trim() || ""}`;
  const amountUnitLabel =
    initialBuyUnit === "token" && hasTokenTicker
      ? tokenUnitLabel
      : paymentSymbol;
  useLayoutEffect(() => {
    if (
      mode !== "quick" ||
      hasTokenTicker ||
      initialBuyUnit !== "token" ||
      locked
    )
      return;
    // Clearing the ticker restores the payment draft without relabelling a token quantity.
    initialBuyDrafts.current.token = form.getValues("liquidityAmount") ?? "";
    form.setValue("initialBuyUnit", "payment", { shouldDirty: true });
    form.setValue("liquidityAmount", initialBuyDrafts.current.payment ?? "", {
      shouldDirty: true,
      shouldValidate: true,
    });
    setReviewed(null);
  }, [form, hasTokenTicker, initialBuyUnit, locked, mode]);
  const reviewReady =
    execution.mode !== "mainnet" &&
    financialReady &&
    (mode === "quick" || allocationSelected);
  const visibleEstimate =
    financialReady && hasSampleWallet ? estimate : undefined;
  const receivedSymbol = symbol?.trim() || tr("tokens");
  const liveReceiveText =
    liveTokenAmount !== undefined
      ? `${liveTokenAmount} ${receivedSymbol}`
      : purchaseQuotePending
        ? tr("Updating quote…")
        : purchaseQuoteError
          ? tr(purchaseQuoteError)
          : execution.mode === "testnet" &&
              hasPurchase &&
              wallet.chainId !== undefined &&
              !walletOnSelectedChain
            ? tr("Switch wallet to {value0}", { value0: payment.name })
            : "—";
  const { errors } = useFormState({ control: form.control });
  const error = (name: FieldPath<LaunchFormInput>) => {
    const fieldError = get(errors, name) as FieldError | undefined;
    return typeof fieldError?.message === "string"
      ? fieldError.message
      : undefined;
  };
  const changeInitialBuyUnit = (next: string | null) => {
    if (
      locked ||
      !identityReady ||
      !launchAccount ||
      mode !== "quick" ||
      (next !== "payment" && next !== "token") ||
      (next === "token" && !hasTokenTicker) ||
      next === initialBuyUnit
    )
      return;
    // Keep each unit's draft; switching units never reinterprets an old number.
    initialBuyDrafts.current[initialBuyUnit] =
      form.getValues("liquidityAmount") ?? "";
    form.setValue("initialBuyUnit", next, { shouldDirty: true });
    form.setValue("liquidityAmount", initialBuyDrafts.current[next] ?? "", {
      shouldDirty: true,
      shouldValidate: true,
    });
    setReviewed(null);
  };

  return (
    <Form
      className={styles.formLayout}
      form={form}
      noValidate
      onChange={() => {
        if (!locked) setReviewed(null);
      }}
      onSubmit={(event) => {
        if (!active || !reviewReady || locked || reviewed) {
          event.preventDefault();
          return;
        }
        return form.handleSubmit(
          (values) => {
            if (values.mode === "quick") {
              const units = launchInitialBuyUnits(values.liquidityAmount);
              if (units === undefined) {
                form.setError(
                  "liquidityAmount",
                  { message: "Use up to 18 decimal places." },
                  { shouldFocus: true },
                );
                setReviewed(null);
                return;
              }
              setReviewed(
                execution.mode === "testnet"
                  ? {
                      ...values,
                      liquidityAmount: bridgeAmountFromUnits(units, 18),
                    }
                  : values,
              );
            } else {
              setReviewed(values);
            }
            setReviewOpen(true);
          },
          (validationErrors) => {
            setReviewed(null);
            if (validationErrors.socialLinks) setSocialOpen(true);
          },
        )(event);
      }}
    >
      <fieldset className={styles.fields} disabled={locked}>
        <FormSection
          description={tr("A name, a ticker, a little personality.")}
          step="02"
          title={tr("Token identity")}
        >
          <div className={styles.identity}>
            <div>
              <Controller
                control={form.control}
                name="image"
                render={({ field }) => (
                  <FieldFileUpload
                    disabled={locked}
                    error={error("image")}
                    hint="JPG, PNG, SVG or GIF. Up to 10 MB."
                    hintPosition="inside"
                    id={`${id}-image`}
                    inputRef={field.ref}
                    label="Token image"
                    onBlur={field.onBlur}
                    onFileChange={(file) => {
                      if (locked) return;
                      field.onChange(file ?? null);
                      setReviewed(null);
                    }}
                    showFileName={false}
                    size="compact"
                    value={field.value}
                  />
                )}
              />
            </div>
            <div className={styles.identityInputs}>
              <FieldInput
                {...form.register("name")}
                autoComplete="off"
                error={error("name")}
                id={`${id}-name`}
                label={tr("Token name")}
                maxLength={30}
                placeholder={tr("e.g. Moon Crew")}
                type="text"
              />

              <FieldInput
                {...form.register("symbol")}
                autoCapitalize="characters"
                autoComplete="off"
                error={error("symbol")}
                hint="The $ symbol is added automatically. Enter your ticker without it."
                hintPlacement="below"
                id={`${id}-symbol`}
                label={tr("Ticker")}
                maxLength={10}
                placeholder={tr("e.g. MOON")}
                type="text"
              />
            </div>
          </div>
          <FieldArea
            {...form.register("description")}
            error={error("description")}
            id={`${id}-description`}
            label={tr("Description")}
            optional
            placeholder={tr("What’s the story behind your token?")}
          />

          <Collapsible onOpenChange={setSocialOpen} open={socialOpen}>
            <CollapsibleTrigger className={styles.socialToggle} type="button">
              <span>
                <LinkRoundAngle aria-hidden="true" size={16} />
                {tr(" Social links")} <small>{tr("Optional")}</small>
              </span>
              <AltArrowDown aria-hidden="true" size={16} />
            </CollapsibleTrigger>
            <CollapsiblePanel>
              <div className={styles.socialFields}>
                {socialFields.map(({ key, label, hint }) => (
                  <FieldInput
                    {...form.register(`socialLinks.${key}`)}
                    autoComplete="url"
                    error={error(`socialLinks.${key}`)}
                    id={`${id}-${key}`}
                    key={key}
                    label={label}
                    optional
                    placeholder={hint}
                    type="url"
                  />
                ))}
              </div>
            </CollapsiblePanel>
          </Collapsible>
        </FormSection>
        <Tooltip disabled={!purchaseHint}>
          <TooltipTrigger
            render={
              <fieldset
                aria-label={
                  mode === "quick"
                    ? tr("Your first buy requirements")
                    : tr("Team allocation requirements")
                }
                className={styles.purchaseHint}
              />
            }
            tabIndex={purchaseHint ? 0 : undefined}
          >
            <FormSection
              actions={
                mode === "structured" ? (
                  <InfoModal
                    title={tr("Team allocation")}
                    triggerLabel={tr("About team allocation")}
                  >
                    <p>
                      {tr(
                        "Team allocation is the share of the fixed token supply reserved for your team.",
                      )}
                    </p>
                    <p>
                      {tr(
                        simulation
                          ? "Choose between 10% and 50%. Token creation is free. Review the token purchase amount and its transaction fee when a quote is available."
                          : "Review the token purchase amount and transaction fee when a quote is available.",
                      )}
                    </p>
                  </InfoModal>
                ) : (
                  <InfoModal
                    title={tr("Your first buy")}
                    triggerLabel={tr("About the first buy")}
                  >
                    <p>
                      {tr(
                        simulation
                          ? "Token creation is free. An initial buy is optional."
                          : "Leave empty to launch without an initial buy.",
                      )}
                    </p>
                    <p>
                      {tr(
                        "Enter an amount to buy some of your token at launch, or leave it empty to launch without buying tokens. Review the amount and its transaction fee when a quote is available. No purchase means no purchase transaction fee.",
                      )}
                    </p>
                  </InfoModal>
                )
              }
              className={styles.purchaseSection}
              data-disabled={!identityReady || undefined}
              description={
                !identityReady
                  ? tr("Add a token name, ticker and image to continue.")
                  : mode === "quick"
                    ? tr("Leave empty to launch without an initial buy.")
                    : tr("Choose the share reserved for your team.")
              }
              optional={mode === "quick"}
              step="03"
              title={
                mode === "quick" ? tr("Your first buy") : tr("Team allocation")
              }
            >
              <AutoHeight
                aria-disabled={!identityReady || undefined}
                className={styles.firstBuyBody}
                inert={purchaseDisabled || undefined}
              >
                {!launchAccount ? (
                  <div className={styles.purchasePrompt}>
                    <p>
                      {mode === "quick"
                        ? tr(
                            "Connect your wallet to add an optional first buy.",
                          )
                        : tr(
                            "Connect your wallet to choose your team allocation.",
                          )}
                    </p>
                    <LaunchpadWalletControl
                      disconnectedLabel={tr("Connect wallet")}
                    />
                  </div>
                ) : mode === "quick" ? (
                  <fieldset
                    className={styles.firstBuyFields}
                    disabled={purchaseDisabled}
                    inert={purchaseDisabled || undefined}
                  >
                    <legend className="sr-only">
                      {tr("Optional first buy")}
                    </legend>
                    <Controller
                      control={form.control}
                      name="liquidityAmount"
                      render={({ field }) => (
                        <LaunchAmountInput
                          className="pr-44"
                          currencyControl={
                            hasTokenTicker ? (
                              <Select
                                disabled={purchaseDisabled || !launchAccount}
                                onValueChange={changeInitialBuyUnit}
                                value={initialBuyUnit}
                              >
                                <Tooltip>
                                  <TooltipTrigger
                                    render={
                                      <SelectTrigger
                                        aria-label={tr(
                                          "Amount unit: {value0}",
                                          {
                                            value0: amountUnitLabel,
                                          },
                                        )}
                                        className={styles.amountUnit}
                                        style="filter"
                                      />
                                    }
                                  >
                                    {initialBuyUnit === "payment" &&
                                    paymentIcon ? (
                                      <ImageComponent
                                        alt=""
                                        height={20}
                                        src={paymentIcon}
                                        width={20}
                                      />
                                    ) : initialBuyUnit === "token" &&
                                      unitTokenPreview ? (
                                      <ImageComponent
                                        alt=""
                                        height={20}
                                        src={unitTokenPreview}
                                        width={20}
                                      />
                                    ) : (
                                      <Gallery aria-hidden="true" size={18} />
                                    )}
                                    <span>{amountUnitLabel}</span>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    {tr("Choose the amount unit")}
                                  </TooltipContent>
                                </Tooltip>
                                <SelectPopup
                                  align="end"
                                  alignItemWithTrigger={false}
                                >
                                  <SelectItem value="payment">
                                    <span className={styles.unitOption}>
                                      {paymentIcon ? (
                                        <ImageComponent
                                          alt=""
                                          height={20}
                                          src={paymentIcon}
                                          width={20}
                                        />
                                      ) : (
                                        <Gallery aria-hidden="true" size={18} />
                                      )}

                                      {paymentSymbol}
                                    </span>
                                  </SelectItem>
                                  <SelectItem value="token">
                                    <span className={styles.unitOption}>
                                      {unitTokenPreview ? (
                                        <ImageComponent
                                          alt=""
                                          height={20}
                                          src={unitTokenPreview}
                                          width={20}
                                        />
                                      ) : (
                                        <Gallery aria-hidden="true" size={18} />
                                      )}
                                      {tokenUnitLabel}
                                    </span>
                                  </SelectItem>
                                </SelectPopup>
                              </Select>
                            ) : undefined
                          }
                          currencyIcon={paymentIcon}
                          currencyLabel={amountUnitLabel}
                          error={
                            error("liquidityAmount") ||
                            (insufficient && estimate
                              ? demoLaunchBalanceMessage(estimate, tr)
                              : undefined)
                          }
                          id={`${id}-amount`}
                          inputMode="decimal"
                          inputRef={field.ref}
                          label={tr("Amount")}
                          name={field.name}
                          onBlur={field.onBlur}
                          onRawValueChange={field.onChange}
                          placeholder="0"
                          value={field.value ?? ""}
                        />
                      )}
                    />

                    <div className={styles.balanceLine}>
                      <span>
                        {tr("You receive:")}{" "}
                        <output aria-busy={purchaseQuotePending || undefined}>
                          {simulation
                            ? hasSampleWallet && estimate
                              ? `${formatBridgeBalance(estimate.tokenAmount)} ${receivedSymbol}`
                              : chain === "bnb"
                                ? "N/A"
                                : "—"
                            : liveReceiveText}
                        </output>
                      </span>
                      <span>
                        {tr("Balance:")} {balanceText}
                      </span>
                    </div>
                  </fieldset>
                ) : (
                  <Controller
                    control={form.control}
                    name="percentage"
                    render={({ field, fieldState }) => (
                      <fieldset
                        aria-describedby={
                          fieldState.error
                            ? `${id}-allocation-error`
                            : undefined
                        }
                        className={styles.firstBuyFields}
                        disabled={purchaseDisabled}
                        inert={purchaseDisabled || undefined}
                        onBlur={field.onBlur}
                        ref={field.ref}
                        tabIndex={-1}
                      >
                        <legend className="sr-only">
                          {tr("Team allocation")}
                        </legend>
                        <FieldRadioGroup
                          hint="Share of the fixed token supply."
                          label={tr("Team allocation")}
                          name={field.name}
                          onValueChange={(value) => {
                            field.onChange(value);
                            setReviewed(null);
                          }}
                          options={supplyOptions}
                          value={field.value ?? ""}
                        />

                        {fieldState.error && (
                          <p
                            className="mt-3 text-destructive text-sm"
                            id={`${id}-allocation-error`}
                            role="alert"
                          >
                            {tr(fieldState.error.message ?? "")}
                          </p>
                        )}
                        <div className={styles.balanceLine}>
                          <span>{tr("Balance")}</span>
                          <span>{balanceText}</span>
                        </div>
                        {insufficient && estimate && (
                          <p
                            className="mt-3 text-destructive text-sm"
                            role="alert"
                          >
                            {demoLaunchBalanceMessage(estimate, tr)}
                          </p>
                        )}
                      </fieldset>
                    )}
                  />
                )}
              </AutoHeight>
            </FormSection>
          </TooltipTrigger>
          {purchaseHint && <TooltipContent>{purchaseHint}</TooltipContent>}
        </Tooltip>
      </fieldset>
      <aside
        aria-label={tr("Token preview and launch summary")}
        className={styles.aside}
      >
        <TokenDraftPreview
          chain={chain}
          description={description}
          image={image}
          name={name}
          symbol={symbol}
        />

        <AutoHeight
          aria-label={tr("Launch summary")}
          as="section"
          className={styles.summary}
        >
          <div className={styles.summaryHeading}>
            <h2>{tr("Launch summary")}</h2>
            <InfoModal
              title={tr("Launch costs")}
              triggerLabel={tr("About launch costs")}
            >
              <p>
                {simulation
                  ? tr(
                      "Token creation is free. Buying tokens, including a team allocation, has a purchase amount and a transaction fee.",
                    )
                  : tr(
                      "Review your token details before continuing. Your wallet confirms the next step.",
                    )}
              </p>
              <p>
                {tr(
                  "When a quote is available, the total combines the purchase amount and its transaction fee. These costs appear when a quote is available for the selected chain and wallet.",
                )}
              </p>
            </InfoModal>
          </div>
          <dl>
            <div>
              <dt>{tr("Blockchain")}</dt>
              <dd>
                {TOKEN_CHAINS[chain].name}
                {!simulation
                  ? ` ${tr(execution.mode === "testnet" ? "Testnet" : "Mainnet")}`
                  : ""}
              </dd>
            </div>
            <div>
              <dt>{tr("Launch type")}</dt>
              <dd>
                {mode === "quick"
                  ? tr("Quick Launch")
                  : tr("Structured Launch")}
              </dd>
            </div>
            <div>
              <dt>{tr("Payment asset")}</dt>
              <dd>{paymentSymbol}</dd>
            </div>
            <div>
              <dt>{tr("Creation fee")}</dt>
              <dd>
                <CreationFee
                  amount={execution.mode === "mainnet" ? undefined : 0}
                  symbol={paymentSymbol}
                />
              </dd>
            </div>
            <div>
              <dt>{tr("Token supply")}</dt>
              <dd>
                {simulation ? formatBridgeBalance(DEMO_LAUNCH_SUPPLY) : "—"}
              </dd>
            </div>
            {financialReady &&
              allocationSelected &&
              (allocationQuantity || !simulation) && (
                <>
                  <div>
                    <dt>{tr("Team allocation")}</dt>
                    <dd>{percentage}%</dd>
                  </div>
                  <div>
                    <dt>{tr("Tokens received")}</dt>
                    <dd>
                      {simulation && allocationQuantity
                        ? `${formatBridgeBalance(allocationQuantity)} ${hasTokenTicker ? tokenUnitLabel : receivedSymbol}`
                        : liveReceiveText}
                    </dd>
                  </div>
                </>
              )}
            {financialReady && hasPurchase && mode === "quick" && (
              <div>
                <dt>{tr("Initial buy")}</dt>
                <dd>
                  {formatBridgeBalance(initialBuyAmount)} {amountUnitLabel}
                </dd>
              </div>
            )}
          </dl>
          {(visibleEstimate || !simulation) && (
            <dl className={styles.costDetails}>
              {hasPurchase &&
                (mode === "structured" || initialBuyUnit === "token") && (
                  <div>
                    <dt>
                      {mode === "structured"
                        ? tr("Token purchase")
                        : tr("Purchase cost")}
                    </dt>
                    <dd>
                      {visibleEstimate
                        ? formatBridgeBalance(visibleEstimate.purchaseCost)
                        : (livePurchaseCost ?? "—")}{" "}
                      {paymentSymbol}
                    </dd>
                  </div>
                )}
              {hasPurchase && (
                <div>
                  <dt>{tr("Transaction fee")}</dt>
                  <dd>
                    {visibleEstimate
                      ? formatBridgeBalance(visibleEstimate.transactionFee)
                      : "—"}{" "}
                    {paymentSymbol}
                  </dd>
                </div>
              )}
              <div className={styles.summaryTotal}>
                <dt>{tr("Estimated total")}</dt>
                <dd>
                  {visibleEstimate
                    ? formatBridgeBalance(visibleEstimate.totalCost)
                    : "—"}{" "}
                  {paymentSymbol}
                </dd>
              </div>
            </dl>
          )}
          <p className={styles.summaryFoot}>
            {tr(
              "Review your token details before continuing. Your wallet confirms the next step.",
            )}
          </p>
          {executionNotice && (
            <output className={`${styles.summaryFoot} block`}>
              {tr(executionNotice)}
            </output>
          )}
          {!launchAccount ? (
            <div className={styles.wallet}>
              <LaunchpadWalletControl
                buttonClassName="w-full justify-center text-[13px]"
                disconnectedLabel={tr("Connect wallet")}
              />
            </div>
          ) : reviewed || reviewReady ? (
            <Button
              className={styles.reviewButton}
              disabled={locked && reviewOpen}
              onClick={reviewed ? () => setReviewOpen(true) : undefined}
              ref={reviewButton}
              size="sm"
              type={reviewed ? "button" : "submit"}
            >
              {reviewed ? tr("Resume launch") : tr("Review token")}{" "}
              <ArrowRight aria-hidden="true" size={16} />
            </Button>
          ) : null}
        </AutoHeight>
        <LaunchGuide mode={mode} />
      </aside>
      {reviewed && (
        <LaunchReview
          active={active}
          chain={chain}
          details={reviewed}
          onComplete={clearDraft}
          onEdit={() => {
            setReviewOpen(false);
            setReviewed(null);
            reviewButton.current?.focus();
          }}
          onLockChange={setLocked}
          onOpenChange={setReviewOpen}
          onReset={() => {
            setReviewOpen(false);
            clearDraft();
            form.reset();
            initialBuyDrafts.current = {};
            setReviewed(null);
            setSocialOpen(false);
            reviewButton.current?.focus();
          }}
          open={reviewOpen}
          returnFocusRef={reviewButton}
        />
      )}
    </Form>
  );
}
