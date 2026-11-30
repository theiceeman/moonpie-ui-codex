import type { TokenChain } from "../../constants/types.ts";
import {
  bridgeAmountFromUnits,
  bridgeAmountToUnits,
} from "../bridge-amount.ts";
import type { ExecutionMode } from "../execution-context.ts";
import type { EthereumProvider } from "../wallet/provider.ts";
import {
  type ActiveTestnetFactoryProfile,
  requireTestnetCreationProfile,
  requireTestnetFactoryProfile,
  TESTNET_CHAIN_IDS,
  TestnetFactoryProfileMismatchError,
} from "./config.ts";
import { validateAssetsWallet } from "./wallet-assets.ts";

export type TestnetLaunchInput = Readonly<{
  chain: TokenChain;
  chainId: 42421 | 97;
  account: string;
  providerId?: string;
  name: string;
  symbol: string;
  initialPurchaseAmount: string;
  initialPurchaseUnit?: "payment" | "token";
  teamAllocation: 0 | 1 | 2 | 3 | 4 | 5;
  draftKey?: string;
}>;
export type TestnetLaunchQuote = Readonly<{
  input: TestnetLaunchInput;
  intentKey: string;
  factory: string;
  implementation: string;
  tokenImplementation: string;
  paymentToken: string;
  paymentSymbol: string;
  paymentDecimals: number;
  paymentBalance: string;
  initialPurchaseRaw: string;
  initialPurchaseAmount: string;
  allocationCostRaw: string;
  allocationCostAmount: string;
  paymentRequiredRaw: string;
  paymentRequiredAmount: string;
  allowanceRaw: string;
  approvalRequired: boolean;
  balanceSufficient: boolean;
  problem?: string;
  platformFeePercentageRaw: string;
  creationFeeAmount?: string;
  creationFeeSymbol: string;
  gasEstimate?: string;
  gasPriceRaw?: string;
  transactionFeeNative?: string;
  approvalGasEstimate?: string;
  approvalTransactionFeeNative?: string;
  gasUnavailableReason?: string;
  nativeSymbol: string;
  blockNumber: string;
  data: string;
  createdAt: number;
  initialTokenAmount?: string;
}>;
export type TestnetLaunchSubmission = Readonly<{
  mode: "testnet";
  route: "launch";
  action: "approve" | "create";
  hash: string;
  context: TestnetLaunchInput;
  to: string;
  data: string;
  factory: string;
  paymentToken: string;
  paymentRequiredRaw: string;
  implementation: string;
  tokenImplementation: string;
  submittedAt: number;
}>;
export type TestnetLaunchDeployment = Readonly<{
  profileId: ActiveTestnetFactoryProfile["profileId"];
  tokenAddress: string;
  exchangeAddress: string;
  creator: string;
  transactionHash: string;
  blockNumber: string;
  chainId: 42421 | 97;
  name: string;
  symbol: string;
  totalSupply: string;
  decimals: number;
  paymentToken: string;
}>;
export type TestnetLaunchInspection = Readonly<{
  status: "pending" | "confirmed" | "reverted" | "unknown";
  submission: TestnetLaunchSubmission;
  receipt?: Record<string, unknown>;
  deployment?: TestnetLaunchDeployment;
  reason?: string;
  transactionFeeNative?: string;
}>;
export type TestnetLaunchResult = Omit<
  TestnetLaunchInspection,
  "status" | "submission"
> &
  Readonly<{
    status: TestnetLaunchInspection["status"] | "not-required";
    action: "approve" | "create";
    quote: TestnetLaunchQuote;
    submission?: TestnetLaunchSubmission;
    submissions: readonly TestnetLaunchSubmission[];
    hash?: string;
  }>;
export type TestnetLaunchOptions = Readonly<{
  provider: EthereumProvider;
  mode: () => ExecutionMode;
  currentIntent: () => string | undefined;
  isCurrent: () => boolean;
  beforeCreate?: (quote: TestnetLaunchQuote) => Promise<string>;
  beforeWallet?: () => void;
  onSubmitted?: (submission: TestnetLaunchSubmission) => void | Promise<void>;
  onStatus?: (
    status:
      | "quoting"
      | "approving"
      | "approval-confirming"
      | "deploying"
      | "confirming",
  ) => void;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  receiptAttempts?: number;
  pollIntervalMs?: number;
  wait?: (milliseconds: number) => Promise<void>;
}>;
export class TestnetLaunchError extends Error {
  readonly code: string;
  submissions: readonly TestnetLaunchSubmission[];
  constructor(
    code: string,
    message: string,
    submissions: readonly TestnetLaunchSubmission[] = [],
  ) {
    super(message);
    this.name = "TestnetLaunchError";
    this.code = code;
    this.submissions = submissions;
  }
}
const maxUint = (BigInt(1) << BigInt(256)) - BigInt(1);
const scale = BigInt(10) ** BigInt(18);
const launchSupply = BigInt(1_000_000_000) * scale;
const hundred = BigInt(100);
const address = (v: unknown): v is string =>
  typeof v === "string" && /^0x[\da-f]{40}$/i.test(v) && !/^0x0{40}$/i.test(v);
const hash = (v: unknown): v is string =>
  typeof v === "string" && /^0x[\da-f]{64}$/i.test(v) && !/^0x0{64}$/i.test(v);
export const isTestnetLaunchCalldataSuffix = (
  value: unknown,
): value is string =>
  typeof value === "string" && /^4d504931[\da-f]{64}$/.test(value);
const object = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const word = (v: bigint) => v.toString(16).padStart(64, "0");
const aw = (v: string) => v.slice(2).toLowerCase().padStart(64, "0");
const ceil = (a: bigint, b: bigint) => (a + b - BigInt(1)) / b;
function fail(code: string, message: string): never {
  throw new TestnetLaunchError(code, message);
}
function quantity(v: unknown) {
  if (typeof v !== "string" || !/^0x(?:0|[1-9a-f][\da-f]{0,63})$/i.test(v))
    return fail("invalid-data", "The network returned invalid data.");
  return BigInt(v);
}
function uint(v: unknown) {
  if (typeof v !== "string" || !/^0x[\da-f]{64}$/i.test(v))
    return fail("invalid-data", "The contract returned invalid data.");
  return BigInt(v);
}
function decodedAddress(v: unknown) {
  if (
    typeof v !== "string" ||
    !/^0x0{24}[\da-f]{40}$/i.test(v) ||
    !address(`0x${v.slice(-40)}`)
  )
    return fail(
      "identity-mismatch",
      "The factory identity could not be verified.",
    );
  return `0x${v.slice(-40).toLowerCase()}`;
}
function abiText(v: unknown) {
  if (
    typeof v !== "string" ||
    !/^0x[\da-f]+$/i.test(v) ||
    v.length < 130 ||
    v.length > 4098 ||
    BigInt(`0x${v.slice(2, 66)}`) !== BigInt(32)
  )
    return fail("invalid-data", "Token metadata could not be read.");
  const length = Number(BigInt(`0x${v.slice(66, 130)}`));
  if (length < 1 || length > 128 || v.length < 130 + length * 2)
    return fail("invalid-data", "Token metadata could not be read.");
  return new TextDecoder("utf-8", { fatal: true }).decode(
    Uint8Array.from(v.slice(130, 130 + length * 2).match(/.{2}/g) ?? [], (x) =>
      Number.parseInt(x, 16),
    ),
  );
}
function inputOf(raw: TestnetLaunchInput): TestnetLaunchInput {
  const encoder = new TextEncoder();
  if (
    !raw ||
    !["assetchain", "bnb"].includes(raw.chain) ||
    !address(raw.account) ||
    typeof raw.name !== "string" ||
    !raw.name.trim() ||
    encoder.encode(raw.name).length > 32 ||
    typeof raw.symbol !== "string" ||
    !raw.symbol.trim() ||
    encoder.encode(raw.symbol).length > 32 ||
    Array.from(raw.name + raw.symbol).some(
      (c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127,
    ) ||
    typeof raw.initialPurchaseAmount !== "string" ||
    !/^\d+(?:\.\d+)?$/.test(raw.initialPurchaseAmount) ||
    raw.initialPurchaseAmount.length > 128 ||
    !Number.isInteger(raw.teamAllocation) ||
    raw.teamAllocation < 0 ||
    raw.teamAllocation > 5 ||
    (raw.initialPurchaseUnit !== undefined &&
      !["payment", "token"].includes(raw.initialPurchaseUnit)) ||
    (raw.draftKey !== undefined &&
      (typeof raw.draftKey !== "string" || raw.draftKey.length > 4096))
  )
    return fail(
      "invalid-input",
      "Review the token name, symbol and purchase amount.",
    );
  if (raw.chainId !== TESTNET_CHAIN_IDS[raw.chain])
    return fail("wrong-chain", "Select the matching Testnet deployment.");
  if (
    raw.teamAllocation !== 0 &&
    BigInt(raw.initialPurchaseAmount.replace(".", "")) !== BigInt(0)
  )
    return fail(
      "invalid-input",
      "Choose an initial purchase or a team allocation, not both.",
    );
  return Object.freeze({
    ...raw,
    account: raw.account.toLowerCase(),
    initialPurchaseUnit: raw.initialPurchaseUnit ?? "payment",
  });
}
export function testnetLaunchIntentKey(
  input: TestnetLaunchInput,
): string | undefined {
  try {
    const v = inputOf(input);
    return JSON.stringify([
      v.chain,
      v.chainId,
      v.account,
      v.providerId ?? "selected",
      v.name,
      v.symbol,
      v.initialPurchaseAmount,
      v.initialPurchaseUnit,
      v.teamAllocation,
      v.draftKey ?? "",
    ]);
  } catch {
    return undefined;
  }
}
function current(input: TestnetLaunchInput, options: TestnetLaunchOptions) {
  if (
    options.mode() !== "testnet" ||
    options.signal?.aborted ||
    !options.isCurrent() ||
    options.currentIntent() !== testnetLaunchIntentKey(input)
  )
    return fail(
      "stale-context",
      "Your wallet or launch details changed. Review again.",
    );
}
async function selected(
  input: TestnetLaunchInput,
  options: TestnetLaunchOptions,
) {
  current(input, options);
  try {
    await validateAssetsWallet(
      options.provider,
      input.account,
      input.chainId,
      options.signal,
    );
  } catch {
    return fail(
      "wallet-changed",
      "Select the matching wallet account and Testnet network.",
    );
  }
  current(input, options);
}
function rpcFor(
  rpcUrl: string,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
) {
  let serial = 0;
  return async (method: string, params: readonly unknown[] = []) => {
    const id = ++serial;
    const response = await fetcher(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([
        AbortSignal.timeout(20_000),
        ...(signal ? [signal] : []),
      ]),
    });
    const result = object(await response.json());
    if (
      !response.ok ||
      result.jsonrpc !== "2.0" ||
      result.id !== id ||
      result.error
    )
      return fail(
        "rpc-unavailable",
        "The factory could not complete this request.",
      );
    return result.result;
  };
}
function encodedString(value: string) {
  const bytes = new TextEncoder().encode(value);
  return (
    word(BigInt(bytes.length)) +
    Array.from(bytes, (x) => x.toString(16).padStart(2, "0"))
      .join("")
      .padEnd(Math.ceil(bytes.length / 32) * 64, "0")
  );
}
export function encodeTestnetLaunch(
  input: TestnetLaunchInput,
  paymentRaw: string,
  paymentToken: string,
) {
  const name = encodedString(input.name),
    symbol = encodedString(input.symbol),
    head = input.chain === "bnb" ? 160 : 128;
  return `${input.chain === "bnb" ? "0x5c797310" : "0x0f4e2456"}${word(BigInt(head))}${word(BigInt(head + name.length / 2))}${word(BigInt(paymentRaw))}${word(BigInt(input.teamAllocation))}${input.chain === "bnb" ? aw(paymentToken) : ""}${name}${symbol}`;
}
type LaunchFactoryCall = (to: string, data: string) => Promise<unknown>;
type LaunchPurchaseInput = Pick<
  TestnetLaunchInput,
  | "chain"
  | "account"
  | "initialPurchaseAmount"
  | "initialPurchaseUnit"
  | "teamAllocation"
>;

function factoryAllocationData(
  config: ActiveTestnetFactoryProfile,
  allocation: number,
) {
  const bsc = config.apiChain === "BSC";
  return `${bsc ? "0x8528f6b4" : "0x1819e143"}${word(BigInt(allocation))}${bsc ? aw(config.payment) : ""}`;
}

async function readInitialPurchasePricing(
  config: ActiveTestnetFactoryProfile,
  call: LaunchFactoryCall,
  oracle: string,
) {
  const [priceValue, feeValue, denominatorValue, oraclePriceValue] =
    await Promise.all([
      call(config.implementation, "0x7c5e2795"),
      call(config.factory, "0x24bcdfbd"),
      call(config.implementation, "0xd73792a9"),
      call(
        oracle,
        config.apiChain === "ASSETCHAIN"
          ? "0x8e15f473"
          : `0xcfed246b${aw(config.payment)}`,
      ),
    ]);
  const price = uint(priceValue),
    fee = uint(feeValue),
    denominator = uint(denominatorValue);
  const rate =
    typeof oraclePriceValue === "string" &&
    /^0x[\da-f]{128}$/i.test(oraclePriceValue)
      ? BigInt(`0x${oraclePriceValue.slice(2, 66)}`)
      : BigInt(0);
  if (rate <= BigInt(0) || price <= BigInt(0) || fee >= denominator)
    return fail(
      "conversion-unavailable",
      "The initial purchase conversion is unavailable.",
    );
  return { price, rate, fee, denominator };
}

function launchPurchaseRaw(
  input: LaunchPurchaseInput,
  paymentDecimals: number,
) {
  const raw = bridgeAmountToUnits(
    input.initialPurchaseAmount,
    input.initialPurchaseUnit === "token" ? 18 : paymentDecimals,
  );
  if (raw === undefined || raw > maxUint)
    return fail("invalid-amount", "The initial purchase amount is invalid.");
  return raw;
}

function initialPurchaseFromPricing(
  raw: bigint,
  unit: TestnetLaunchInput["initialPurchaseUnit"],
  platformFee: bigint,
  {
    price,
    rate,
    fee,
    denominator,
  }: Awaited<ReturnType<typeof readInitialPurchasePricing>>,
) {
  if (platformFee >= hundred * scale)
    return fail(
      "conversion-unavailable",
      "The initial purchase conversion is unavailable.",
    );
  const supplyAfterFee =
    launchSupply - (launchSupply * platformFee) / (hundred * scale);
  const bondingSupply = (supplyAfterFee * BigInt(80)) / hundred;
  let paymentRaw = raw;
  if (unit === "token") {
    const wholeTokens = ceil(raw, scale);
    if (wholeTokens * scale > bondingSupply)
      return fail(
        "invalid-amount",
        "The initial purchase amount is too large.",
      );
    paymentRaw = ceil(
      ceil(wholeTokens * price * scale, rate) * denominator,
      denominator - fee,
    );
  }
  if (paymentRaw > maxUint)
    return fail("invalid-amount", "The initial purchase amount is too large.");
  // The exchange applies its fee first, floors to whole tokens, and caps the
  // initial fill at the inventory assigned to the fresh bonding curve.
  const net = (paymentRaw * (denominator - fee)) / denominator;
  const output = ((net * rate) / scale / price) * scale;
  return {
    paymentRaw,
    tokenRaw: output > bondingSupply ? bondingSupply : output,
  };
}

/** Read-only first-buy and allocation estimate, without allowance or gas simulation. */
export async function previewTestnetLaunchPurchase(
  input: LaunchPurchaseInput,
  options: {
    provider: EthereumProvider;
    signal?: AbortSignal;
    fetcher?: typeof fetch;
  },
) {
  const config = requireTestnetCreationProfile(input.chain);
  const checked = inputOf({
    ...input,
    chainId: config.chainId,
    name: "Preview",
    symbol: "PREVIEW",
  });
  const signal = AbortSignal.any([
    AbortSignal.timeout(10_000),
    ...(options.signal ? [options.signal] : []),
  ]);
  await validateAssetsWallet(
    options.provider,
    checked.account,
    config.chainId,
    signal,
  );
  const rpc = rpcFor(config.rpc, options.fetcher, signal);
  const [chain, block] = await Promise.all([
    rpc("eth_chainId"),
    rpc("eth_blockNumber"),
  ]);
  if (quantity(chain) !== BigInt(config.chainId))
    return fail(
      "wrong-chain",
      "The factory data source is on another network.",
    );
  quantity(block);
  const call: LaunchFactoryCall = (to, data) =>
    rpc("eth_call", [{ to, data }, block]);
  const [impl, payment, decimals, symbol] = await Promise.all([
    call(config.factory, "0x57e08f1e"),
    config.apiChain === "BSC"
      ? call(config.factory, `0xb1c5578c${aw(config.payment)}`)
      : call(config.factory, "0x3013ce29"),
    call(config.payment, "0x313ce567"),
    call(config.payment, "0x95d89b41"),
  ]);
  if (
    decodedAddress(impl) !== config.implementation.toLowerCase() ||
    (config.apiChain === "BSC"
      ? uint(payment) !== BigInt(1)
      : decodedAddress(payment) !== config.payment.toLowerCase())
  )
    return fail(
      "identity-mismatch",
      "The selected factory or payment asset changed. Review again.",
    );
  const paymentDecimals = Number(uint(decimals));
  if (paymentDecimals !== 18)
    return fail("invalid-decimals", "The payment token decimals are invalid.");
  const raw = launchPurchaseRaw(checked, paymentDecimals);
  let tokenRaw = BigInt(0);
  let paymentRaw = BigInt(0);
  if (checked.teamAllocation > 0) {
    tokenRaw = (launchSupply * BigInt(checked.teamAllocation * 10)) / hundred;
    paymentRaw = uint(
      await call(
        config.factory,
        factoryAllocationData(config, checked.teamAllocation),
      ),
    );
  } else if (raw > BigInt(0)) {
    const [oracle, platformFee] = await Promise.all([
      call(config.factory, "0x7dc0d1d0"),
      call(config.factory, "0xcdd78cfc"),
    ]);
    const pricing = await readInitialPurchasePricing(
      config,
      call,
      decodedAddress(oracle),
    );
    ({ tokenRaw, paymentRaw } = initialPurchaseFromPricing(
      raw,
      checked.initialPurchaseUnit,
      uint(platformFee),
      pricing,
    ));
  }
  signal.throwIfAborted();
  return {
    tokenAmount: bridgeAmountFromUnits(tokenRaw, 18),
    purchaseCost: bridgeAmountFromUnits(paymentRaw, paymentDecimals),
    paymentSymbol: abiText(symbol),
  };
}

const issued = new WeakSet<TestnetLaunchQuote>();
export async function quoteTestnetLaunch(
  raw: TestnetLaunchInput,
  options: TestnetLaunchOptions,
): Promise<TestnetLaunchQuote> {
  const input = inputOf(raw),
    config = requireTestnetCreationProfile(input.chain);
  await selected(input, options);
  options.onStatus?.("quoting");
  const rpc = rpcFor(config.rpc, options.fetcher, options.signal);
  if (quantity(await rpc("eth_chainId")) !== BigInt(input.chainId))
    return fail(
      "wrong-chain",
      "The factory data source is on another network.",
    );
  const block = await rpc("eth_blockNumber");
  quantity(block);
  const call = (to: string, data: string) =>
    rpc("eth_call", [{ to, data }, block]);
  const [
    code,
    impl,
    tokenImpl,
    paymentAllowed,
    decimalsValue,
    symbolValue,
    balanceValue,
    allowanceValue,
    allocationValue,
    platformFeeValue,
    oracleValue,
  ] = await Promise.all([
    rpc("eth_getCode", [config.factory, block]),
    call(config.factory, "0x57e08f1e"),
    call(config.factory, "0x2f3a3d5d"),
    input.chain === "bnb"
      ? call(config.factory, `0xb1c5578c${aw(config.payment)}`)
      : call(config.factory, "0x3013ce29"),
    call(config.payment, "0x313ce567"),
    call(config.payment, "0x95d89b41"),
    call(config.payment, `0x70a08231${aw(input.account)}`),
    call(config.payment, `0xdd62ed3e${aw(input.account)}${aw(config.factory)}`),
    call(config.factory, factoryAllocationData(config, input.teamAllocation)),
    call(config.factory, "0xcdd78cfc"),
    call(config.factory, "0x7dc0d1d0"),
  ]);
  const selector = input.chain === "bnb" ? "5c797310" : "0f4e2456";
  const tokenImplementation = decodedAddress(tokenImpl);
  if (
    typeof code !== "string" ||
    !/^0x(?:[\da-f]{2})+$/i.test(code) ||
    !code.toLowerCase().includes(selector) ||
    decodedAddress(impl) !== config.implementation.toLowerCase() ||
    (config.tokenImplementation &&
      tokenImplementation !== config.tokenImplementation.toLowerCase()) ||
    (input.chain === "bnb"
      ? uint(paymentAllowed) !== BigInt(1)
      : decodedAddress(paymentAllowed) !== config.payment.toLowerCase())
  )
    return fail(
      "identity-mismatch",
      "The selected factory or payment asset changed. Review again.",
    );
  const paymentDecimals = Number(uint(decimalsValue));
  if (paymentDecimals > 36)
    return fail("invalid-decimals", "The payment token decimals are invalid.");
  let initialRaw = launchPurchaseRaw(input, paymentDecimals);
  let initialTokenAmount: string | undefined;
  if (initialRaw > BigInt(0) && input.initialPurchaseUnit === "token") {
    const pricing = await readInitialPurchasePricing(
      config,
      call,
      decodedAddress(oracleValue),
    );
    const purchase = initialPurchaseFromPricing(
      initialRaw,
      input.initialPurchaseUnit,
      uint(platformFeeValue),
      pricing,
    );
    initialTokenAmount = bridgeAmountFromUnits(purchase.tokenRaw, 18);
    initialRaw = purchase.paymentRaw;
  }
  const allocationRaw = uint(allocationValue),
    paymentRequired = initialRaw + allocationRaw,
    available = uint(balanceValue),
    permitted = uint(allowanceValue),
    platformFee = uint(platformFeeValue);
  if (paymentRequired > maxUint)
    return fail("invalid-amount", "The initial purchase amount is too large.");
  const data = encodeTestnetLaunch(
    input,
    initialRaw.toString(),
    config.payment,
  );
  const approvalRequired = permitted < paymentRequired;
  const balanceSufficient = available >= paymentRequired;
  let gasEstimate: bigint | undefined,
    approvalGasEstimate: bigint | undefined,
    gasPrice: bigint | undefined;
  await Promise.all([
    rpc("eth_gasPrice")
      .then((v) => {
        gasPrice = quantity(v);
      })
      .catch(() => {}),
    balanceSufficient
      ? rpc("eth_estimateGas", [
          { from: input.account, to: config.factory, data, value: "0x0" },
        ])
          .then((v) => {
            gasEstimate = quantity(v);
          })
          .catch(() => {})
      : Promise.resolve(),
    approvalRequired
      ? rpc("eth_estimateGas", [
          {
            from: input.account,
            to: config.payment,
            data: `0x095ea7b3${aw(config.factory)}${word(paymentRequired)}`,
            value: "0x0",
          },
        ])
          .then((v) => {
            approvalGasEstimate = quantity(v);
          })
          .catch(() => {})
      : Promise.resolve(),
  ]);
  await selected(input, options);
  const quote: TestnetLaunchQuote = Object.freeze({
    input,
    intentKey: testnetLaunchIntentKey(input) as string,
    factory: config.factory.toLowerCase(),
    implementation: config.implementation.toLowerCase(),
    tokenImplementation,
    paymentToken: config.payment.toLowerCase(),
    paymentSymbol: abiText(symbolValue),
    paymentDecimals,
    paymentBalance: bridgeAmountFromUnits(available, paymentDecimals),
    initialPurchaseRaw: initialRaw.toString(),
    initialPurchaseAmount: bridgeAmountFromUnits(initialRaw, paymentDecimals),
    allocationCostRaw: allocationRaw.toString(),
    allocationCostAmount: bridgeAmountFromUnits(allocationRaw, paymentDecimals),
    paymentRequiredRaw: paymentRequired.toString(),
    paymentRequiredAmount: bridgeAmountFromUnits(
      paymentRequired,
      paymentDecimals,
    ),
    allowanceRaw: permitted.toString(),
    approvalRequired,
    balanceSufficient,
    problem: balanceSufficient
      ? undefined
      : "Insufficient payment-token balance for this initial purchase.",
    platformFeePercentageRaw: platformFee.toString(),
    // This percentage is allocated from the new token supply. The creator's
    // payable amounts are the selected purchase/allocation and network gas.
    creationFeeAmount: "0",
    creationFeeSymbol: input.symbol,
    gasEstimate: gasEstimate?.toString(),
    gasPriceRaw: gasPrice?.toString(),
    transactionFeeNative:
      gasEstimate !== undefined && gasPrice !== undefined
        ? bridgeAmountFromUnits(gasEstimate * gasPrice, 18)
        : undefined,
    approvalGasEstimate: approvalGasEstimate?.toString(),
    approvalTransactionFeeNative:
      approvalGasEstimate !== undefined && gasPrice !== undefined
        ? bridgeAmountFromUnits(approvalGasEstimate * gasPrice, 18)
        : undefined,
    gasUnavailableReason:
      gasEstimate !== undefined
        ? undefined
        : !balanceSufficient
          ? "Insufficient payment-token balance."
          : approvalRequired
            ? "The network transaction fee can be estimated after token approval."
            : "The factory could not estimate this launch. Simulation will run before a signature.",
    nativeSymbol: config.nativeSymbol,
    blockNumber: quantity(block).toString(),
    data,
    createdAt: Date.now(),
    initialTokenAmount,
  });
  issued.add(quote);
  return quote;
}

const deploymentTopic =
  "0xd7b4770d872cf541c7302a5671e3ceb80df26b15aacab2ba0f395c3056b9ad5f";
export async function inspectTestnetLaunchSubmission(
  submission: TestnetLaunchSubmission,
  options: {
    fetcher?: typeof fetch;
    signal?: AbortSignal;
    confirmations?: number;
  } = {},
): Promise<TestnetLaunchInspection> {
  const unknown = (reason: string): TestnetLaunchInspection => ({
    status: "unknown",
    submission,
    reason,
  });
  try {
    const input = inputOf(submission.context);
    if (
      submission.mode !== "testnet" ||
      submission.route !== "launch" ||
      !hash(submission.hash) ||
      !address(submission.factory) ||
      !["approve", "create"].includes(submission.action)
    )
      return unknown("invalid-submission");
    const config = requireTestnetFactoryProfile(
      input.chain,
      submission.factory,
    );
    if (
      submission.factory !== config.factory.toLowerCase() ||
      submission.paymentToken !== config.payment.toLowerCase() ||
      submission.implementation !== config.implementation.toLowerCase() ||
      !address(submission.tokenImplementation) ||
      (config.tokenImplementation &&
        submission.tokenImplementation !==
          config.tokenImplementation.toLowerCase())
    )
      return unknown("invalid-submission");
    const to =
      submission.action === "approve"
        ? submission.paymentToken
        : submission.factory;
    if (
      submission.to !== to ||
      typeof submission.data !== "string" ||
      submission.data.length > 8192 ||
      !/^0x[\da-f]+$/i.test(submission.data) ||
      !submission.data.startsWith(
        submission.action === "approve"
          ? "0x095ea7b3"
          : input.chain === "bnb"
            ? "0x5c797310"
            : "0x0f4e2456",
      )
    )
      return unknown("invalid-submission");
    if (
      submission.action === "approve" &&
      submission.data !==
        `0x095ea7b3${aw(submission.factory)}${word(BigInt(submission.paymentRequiredRaw))}`
    )
      return unknown("calldata-mismatch");
    if (submission.action === "create") {
      const base = encodeTestnetLaunch(
        input,
        uint(`0x${submission.data.slice(138, 202)}`).toString(),
        submission.paymentToken,
      );
      if (
        submission.data !== base &&
        (config.profileId !== "protected-v1" ||
          !submission.data.startsWith(base) ||
          !isTestnetLaunchCalldataSuffix(submission.data.slice(base.length)))
      )
        return unknown("calldata-mismatch");
    }
    const rpc = rpcFor(config.rpc, options.fetcher, options.signal);
    if (quantity(await rpc("eth_chainId")) !== BigInt(input.chainId))
      return unknown("wrong-chain");
    const receipt = await rpc("eth_getTransactionReceipt", [submission.hash]);
    if (receipt === null)
      return { status: "pending", submission, reason: "not-mined" };
    const r = object(receipt);
    if (
      String(r.transactionHash).toLowerCase() !== submission.hash ||
      String(r.from).toLowerCase() !== input.account ||
      String(r.to).toLowerCase() !== to ||
      !hash(r.blockHash) ||
      !["0x0", "0x1"].includes(String(r.status))
    )
      return unknown("receipt-mismatch");
    const height = quantity(r.blockNumber),
      confirmations = options.confirmations ?? 2;
    if (
      !Number.isInteger(confirmations) ||
      confirmations < 1 ||
      confirmations > 100
    )
      return unknown("invalid-confirmations");
    const [canonical, transaction, head] = await Promise.all([
      rpc("eth_getBlockByNumber", [r.blockNumber, false]),
      rpc("eth_getTransactionByHash", [submission.hash]),
      rpc("eth_blockNumber"),
    ]);
    const tx = object(transaction),
      chainId =
        tx.chainId !== undefined
          ? quantity(tx.chainId)
          : tx.v !== undefined && quantity(tx.v) >= BigInt(35)
            ? (quantity(tx.v) - BigInt(35)) / BigInt(2)
            : undefined;
    if (
      object(canonical).hash !== r.blockHash ||
      String(tx.hash).toLowerCase() !== submission.hash ||
      String(tx.from).toLowerCase() !== input.account ||
      String(tx.to).toLowerCase() !== to ||
      tx.input !== submission.data ||
      quantity(tx.value) !== BigInt(0) ||
      chainId !== BigInt(input.chainId) ||
      tx.blockHash !== r.blockHash ||
      quantity(tx.blockNumber) !== height
    )
      return unknown("transaction-mismatch");
    if (quantity(head) - height + BigInt(1) < BigInt(confirmations))
      return {
        status: "pending",
        submission,
        reason: "awaiting-confirmations",
      };
    const transactionFeeNative =
      r.gasUsed !== undefined && r.effectiveGasPrice !== undefined
        ? bridgeAmountFromUnits(
            quantity(r.gasUsed) * quantity(r.effectiveGasPrice),
            18,
          )
        : undefined;
    if (r.status === "0x0")
      return {
        status: "reverted",
        submission,
        receipt: r,
        reason: "reverted-receipt",
        transactionFeeNative,
      };
    if (submission.action === "approve")
      return {
        status: "confirmed",
        submission,
        receipt: r,
        transactionFeeNative,
      };
    const logs = Array.isArray(r.logs)
      ? r.logs
          .map(object)
          .filter(
            (x) =>
              String(x.address).toLowerCase() === submission.factory &&
              String(x.transactionHash).toLowerCase() === submission.hash &&
              x.removed !== true &&
              Array.isArray(x.topics) &&
              x.topics.length === 1 &&
              x.topics[0] === deploymentTopic &&
              typeof x.data === "string" &&
              /^0x[\da-f]{192}$/i.test(x.data),
          )
      : [];
    if (logs.length !== 1) return unknown("deployment-event-unavailable");
    const event = logs[0].data as string,
      tokenAddress = decodedAddress(`0x${event.slice(2, 66)}`),
      exchangeAddress = decodedAddress(`0x${event.slice(66, 130)}`),
      creator = decodedAddress(`0x${event.slice(130, 194)}`);
    if (
      creator !== input.account ||
      tokenAddress === exchangeAddress ||
      [tokenAddress, exchangeAddress].includes(submission.paymentToken)
    )
      return unknown("deployment-identity-mismatch");
    const call = (to: string, data: string) =>
      rpc("eth_call", [{ to, data }, r.blockNumber]);
    const [
      tokenCode,
      exchangeCode,
      actualToken,
      actualPayment,
      tokenExchange,
      name,
      symbol,
      decimals,
      totalSupply,
      factoryTokenImplementation,
    ] = await Promise.all([
      rpc("eth_getCode", [tokenAddress, r.blockNumber]),
      rpc("eth_getCode", [exchangeAddress, r.blockNumber]),
      call(exchangeAddress, "0xfc0c546a"),
      call(exchangeAddress, "0x3013ce29"),
      call(tokenAddress, "0x842a2a10"),
      call(tokenAddress, "0x06fdde03"),
      call(tokenAddress, "0x95d89b41"),
      call(tokenAddress, "0x313ce567"),
      call(tokenAddress, "0x18160ddd"),
      config.tokenImplementation ||
        call(submission.factory, "0x2f3a3d5d").then(decodedAddress),
    ]);
    const clone = (implementation: string) =>
      `0x363d3d373d3d3d363d73${implementation.slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3`;
    if (
      typeof tokenCode !== "string" ||
      factoryTokenImplementation.toLowerCase() !==
        submission.tokenImplementation ||
      tokenCode.toLowerCase() !== clone(submission.tokenImplementation) ||
      typeof exchangeCode !== "string" ||
      exchangeCode.toLowerCase() !== clone(submission.implementation) ||
      decodedAddress(actualToken) !== tokenAddress ||
      decodedAddress(actualPayment) !== submission.paymentToken ||
      decodedAddress(tokenExchange) !== exchangeAddress ||
      abiText(name) !== input.name ||
      abiText(symbol) !== input.symbol ||
      uint(decimals) > BigInt(36)
    )
      return unknown("deployment-code-mismatch");
    return {
      status: "confirmed",
      submission,
      receipt: r,
      transactionFeeNative,
      deployment: {
        profileId: config.profileId,
        tokenAddress,
        exchangeAddress,
        creator,
        transactionHash: submission.hash,
        blockNumber: height.toString(),
        chainId: input.chainId,
        name: input.name,
        symbol: input.symbol,
        totalSupply: bridgeAmountFromUnits(
          uint(totalSupply),
          Number(uint(decimals)),
        ),
        decimals: Number(uint(decimals)),
        paymentToken: submission.paymentToken,
      },
    };
  } catch (error) {
    if (error instanceof TestnetFactoryProfileMismatchError)
      return unknown("invalid-submission");
    return unknown(options.signal?.aborted ? "aborted" : "rpc-unavailable");
  }
}
const submitted = new WeakMap<TestnetLaunchQuote, TestnetLaunchSubmission[]>(),
  busy = new Set<string>();
async function submit(
  quote: TestnetLaunchQuote,
  options: TestnetLaunchOptions,
  approval: boolean,
): Promise<TestnetLaunchResult> {
  if (!issued.has(quote))
    return fail("invalid-quote", "Request a fresh launch quote.");
  const key = `${quote.intentKey}:${approval ? "approve" : "create"}`,
    prior = submitted.get(quote) ?? [];
  if (
    busy.has(key) ||
    prior.some((x) => x.action === (approval ? "approve" : "create"))
  )
    throw new TestnetLaunchError(
      "already-submitted",
      "This launch request already has a transaction. Check its status.",
      prior,
    );
  busy.add(key);
  try {
    const fresh = await quoteTestnetLaunch(quote.input, options);
    if (
      fresh.factory !== quote.factory ||
      fresh.paymentRequiredRaw !== quote.paymentRequiredRaw ||
      fresh.data !== quote.data ||
      fresh.platformFeePercentageRaw !== quote.platformFeePercentageRaw ||
      fresh.implementation !== quote.implementation ||
      fresh.tokenImplementation !== quote.tokenImplementation
    )
      return fail(
        "quote-changed",
        "The launch cost changed. Review a fresh quote.",
      );
    if (!fresh.balanceSufficient)
      return fail(
        "insufficient-balance",
        "Insufficient payment-token balance for this initial purchase.",
      );
    if (approval && !fresh.approvalRequired)
      return {
        status: "not-required",
        action: "approve",
        quote: fresh,
        submissions: [],
      };
    if (!approval && fresh.approvalRequired)
      return fail(
        "approval-required",
        "Approve the required payment amount before creating your token.",
      );
    const input = fresh.input,
      config = requireTestnetFactoryProfile(input.chain, fresh.factory),
      to = approval ? fresh.paymentToken : fresh.factory;
    let data = approval
      ? `0x095ea7b3${aw(fresh.factory)}${word(BigInt(fresh.paymentRequiredRaw))}`
      : fresh.data;
    if (!approval && options.beforeCreate) {
      await selected(input, options);
      const suffix = await options.beforeCreate(fresh);
      if (
        config.profileId !== "protected-v1" ||
        !isTestnetLaunchCalldataSuffix(suffix)
      )
        return fail(
          "intent-unavailable",
          "The artwork save could not be verified. Try again before launching.",
        );
      data += suffix;
    }
    const rpc = rpcFor(config.rpc, options.fetcher, options.signal);
    const simulated = await rpc("eth_call", [
      { from: input.account, to, data, value: "0x0" },
      "latest",
    ]);
    if (approval && simulated !== "0x" && uint(simulated) !== BigInt(1))
      return fail("approval-refused", "The token refused this approval.");
    if (!approval) {
      if (typeof simulated !== "string" || !/^0x[\da-f]{128}$/i.test(simulated))
        return fail(
          "launch-unavailable",
          "The factory could not complete this request.",
        );
      const token = decodedAddress(`0x${simulated.slice(2, 66)}`),
        exchange = decodedAddress(`0x${simulated.slice(66, 130)}`);
      if (token === exchange || [token, exchange].includes(fresh.paymentToken))
        return fail(
          "identity-mismatch",
          "The selected factory or payment asset changed. Review again.",
        );
    }
    quantity(
      await rpc("eth_estimateGas", [
        { from: input.account, to, data, value: "0x0" },
      ]),
    );
    await selected(input, options);
    options.onStatus?.(approval ? "approving" : "deploying");
    current(input, options);
    if (!approval) options.beforeWallet?.();
    let returned: unknown;
    try {
      returned = await options.provider.request({
        method: "eth_sendTransaction",
        params: [
          {
            from: input.account,
            to,
            data,
            value: "0x0",
            chainId: `0x${input.chainId.toString(16)}`,
          },
        ],
      });
    } catch (error) {
      throw new TestnetLaunchError(
        object(error).code === 4001 ? "wallet-rejected" : "wallet-unavailable",
        object(error).code === 4001
          ? "The launch request was declined in your wallet."
          : "Your wallet could not submit the launch transaction.",
        prior,
      );
    }
    if (!hash(returned))
      return fail(
        "invalid-hash",
        "The wallet did not return a valid transaction hash.",
      );
    const record: TestnetLaunchSubmission = Object.freeze({
      mode: "testnet",
      route: "launch",
      action: approval ? "approve" : "create",
      hash: returned.toLowerCase(),
      context: input,
      to,
      data,
      factory: fresh.factory,
      paymentToken: fresh.paymentToken,
      paymentRequiredRaw: fresh.paymentRequiredRaw,
      implementation: fresh.implementation,
      tokenImplementation: fresh.tokenImplementation,
      submittedAt: Date.now(),
    });
    submitted.set(quote, [...prior, record]);
    try {
      void Promise.resolve(options.onSubmitted?.(record)).catch(() => {});
    } catch {}
    try {
      options.onStatus?.(approval ? "approval-confirming" : "confirming");
    } catch {}
    let inspection: TestnetLaunchInspection = {
      status: "pending",
      submission: record,
    };
    const attempts = Math.max(1, Math.min(80, options.receiptAttempts ?? 40));
    for (let i = 0; i < attempts; i++) {
      inspection = await inspectTestnetLaunchSubmission(record, {
        fetcher: options.fetcher,
      });
      if (inspection.status !== "pending") break;
      if (i + 1 < attempts)
        await (
          options.wait ??
          ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
        )(Math.max(0, Math.min(5_000, options.pollIntervalMs ?? 1500)));
    }
    if (approval && inspection.status === "confirmed") {
      try {
        const actual = uint(
          await rpcFor(config.rpc, options.fetcher)("eth_call", [
            { to, data: `0xdd62ed3e${aw(input.account)}${aw(fresh.factory)}` },
            "latest",
          ]),
        );
        if (actual < BigInt(fresh.paymentRequiredRaw))
          inspection = {
            ...inspection,
            status: "unknown",
            reason: "allowance-not-confirmed",
          };
      } catch {
        inspection = {
          ...inspection,
          status: "unknown",
          reason: "allowance-unavailable",
        };
      }
    }
    return {
      ...inspection,
      action: record.action,
      quote: fresh,
      submissions: submitted.get(quote) ?? [record],
      hash: record.hash,
    };
  } catch (error) {
    if (error instanceof TestnetLaunchError) {
      if (!error.submissions.length)
        error.submissions = submitted.get(quote) ?? prior;
      throw error;
    }
    throw new TestnetLaunchError(
      "launch-unavailable",
      "This launch could not be completed. Check any submitted transaction before retrying.",
      submitted.get(quote) ?? prior,
    );
  } finally {
    busy.delete(key);
  }
}
export const approveTestnetLaunch = (
  quote: TestnetLaunchQuote,
  options: TestnetLaunchOptions,
) => submit(quote, options, true);
export const executeTestnetLaunch = (
  quote: TestnetLaunchQuote,
  options: TestnetLaunchOptions,
) => submit(quote, options, false);
