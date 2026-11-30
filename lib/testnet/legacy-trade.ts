import type { TokenChain } from "../../constants/types.ts";
import {
  bridgeAmountFromUnits,
  bridgeAmountToUnits,
} from "../bridge-amount.ts";
import type { ExecutionMode } from "../execution-context.ts";
import type { EthereumProvider } from "../wallet/provider.ts";
import {
  requireTestnetFactoryProfile,
  requireTestnetNetwork,
  TestnetFactoryProfileMismatchError,
} from "./config.ts";
import {
  classifyTestnetTradeRpcError,
  fetchTestnetTradeRpc,
  testnetTradePriceImpactWarningPct,
} from "./trade-rpc.ts";

export type LegacyTradeInput = Readonly<{
  chain: TokenChain;
  chainId: 42421 | 97;
  account: string;
  exchange: string;
  token: string;
  paymentToken: string;
  direction: "buy" | "sell";
  amount: string;
  providerId?: string;
  factory?: string;
}>;
type CurveTradeQuote = Readonly<{
  input: LegacyTradeInput;
  intentKey: string;
  amount: string;
  receiveAmount: string;
  spendRaw: string;
  receiveRaw: string;
  spendDecimals: number;
  receiveDecimals: number;
  spendSymbol: string;
  receiveSymbol: string;
  spendBalance: string;
  allowanceRaw: string;
  approvalRequired: boolean;
  createdAt: number;
  feeAmount: string;
  feeSymbol: string;
  paymentDecimals: number;
  blockNumber: string;
  factory: string;
  priceImpactPct?: number;
}>;
export type LegacyTradeQuote = CurveTradeQuote &
  (
    | Readonly<{ route?: undefined }>
    | Readonly<{
        route: "protected-curve";
        slippageBps: number;
        minReceiveRaw: string;
        minReceiveAmount: string;
        blockTimestamp: number;
        deadline: number;
      }>
  );
type TradeSubmissionReference = Readonly<{
  mode: "testnet";
  action: "approve" | "buy" | "sell";
  hash: string;
  /** Earlier legacy journal records can omit the factory. */
  factory?: string;
  context: LegacyTradeInput;
  to: string;
  data: string;
  submittedAt: number;
}>;
export type LegacyTradeSubmission = TradeSubmissionReference &
  Readonly<{ route?: "protected-curve" }>;
export type LegacyTradeStatus =
  | "quoting"
  | "approving"
  | "approval-confirming"
  | "submitting"
  | "confirming";
export type LegacyTradeOptions = Readonly<{
  provider: EthereumProvider;
  mode: () => ExecutionMode;
  currentIntent: () => string | undefined;
  isCurrent: () => boolean;
  onSubmitted?: (submission: LegacyTradeSubmission) => void;
  onStatus?: (status: LegacyTradeStatus) => void;
  fetcher?: typeof fetch;
  signal?: AbortSignal;
  slippageBps?: number;
  receiptAttempts?: number;
  pollIntervalMs?: number;
  wait?: (milliseconds: number) => Promise<void>;
}>;
type TradeWalletOptions = Pick<
  LegacyTradeOptions,
  "provider" | "mode" | "currentIntent" | "isCurrent" | "signal"
>;
export type LegacyTradeInspection = Readonly<{
  status: "pending" | "confirmed" | "reverted" | "unknown";
  submission: LegacyTradeSubmission;
  receipt?: Record<string, unknown>;
  blockCreatedAt?: number;
  reason?: string;
  receivedAmount?: string;
  spentAmount?: string;
  feeAmount?: string;
  receivedRaw?: string;
  spentRaw?: string;
  feeRaw?: string;
}>;
export type LegacyTradeResult = Readonly<{
  status: LegacyTradeInspection["status"] | "not-required";
  action: LegacyTradeSubmission["action"];
  quote: LegacyTradeQuote;
  submissions: readonly LegacyTradeSubmission[];
  submission?: LegacyTradeSubmission;
  hash?: string;
  receipt?: Record<string, unknown>;
  blockCreatedAt?: number;
  reason?: string;
  receivedAmount?: string;
  spentAmount?: string;
  feeAmount?: string;
}>;
export class LegacyTradeError extends Error {
  readonly code: string;
  readonly freshQuote?: LegacyTradeQuote;
  submissions: readonly TradeSubmissionReference[];
  constructor(
    code: string,
    message: string,
    submissions: readonly TradeSubmissionReference[] = [],
    freshQuote?: LegacyTradeQuote,
  ) {
    super(message);
    this.name = "LegacyTradeError";
    this.code = code;
    this.submissions = submissions;
    this.freshQuote = freshQuote;
  }
}

export function tradeWalletSubmissionError(
  error: unknown,
  prior: readonly TradeSubmissionReference[],
): LegacyTradeError {
  switch (object(error).code) {
    case 4001:
      return new LegacyTradeError(
        "wallet-rejected",
        "The request was cancelled in your wallet.",
        prior,
      );
    case 4100:
      return new LegacyTradeError(
        "wallet-unauthorized",
        "Your wallet has not authorized this account to trade on MoonPie. Reconnect and review again.",
        prior,
      );
    case 4200:
      return new LegacyTradeError(
        "wallet-unsupported",
        "This wallet does not support sending this transaction. Choose another wallet and review again.",
        prior,
      );
    case 4900:
      return new LegacyTradeError(
        "wallet-disconnected",
        "Your wallet lost its network connection. Reconnect and review again.",
        prior,
      );
    case 4901:
      return new LegacyTradeError(
        "wrong-chain",
        "Your wallet is not connected to this Testnet. Check the selected network and review again.",
        prior,
      );
    default:
      return new LegacyTradeError(
        "wallet-unavailable",
        "The wallet did not return a transaction hash. Check your wallet activity before retrying.",
        prior,
      );
  }
}

// Keccak selectors/topics verified with web3_sha3 on the configured Testnet RPC.
export const LEGACY_TRADE_SELECTORS = Object.freeze({
  token: "0xfc0c546a",
  payment: "0x3013ce29",
  supportedPayment: "0xb1c5578c",
  implementation: "0x57e08f1e",
  saleActive: "0x68428a1b",
  buy: "0x3610724e",
  sell: "0x6c11bcd3",
  buyQuote: "0xac762957",
  sellQuote: "0xa3678956",
  approve: "0x095ea7b3",
  allowance: "0xdd62ed3e",
  balance: "0x70a08231",
  tokenBalance: "0x9e1a4d19",
  ammReserve: "0xadb0269e",
  paymentTokenBalance: "0xad960b56",
  paymentPriceUsd: "0x28651e9a",
  curveInitialPrice: "0x1d0806ae",
  curveCurrentPrice: "0x9d1b464a",
  curveCoefficient: "0x6482c48d",
  totalTokensSold: "0x63b20117",
  raiseTarget: "0x85131976",
  positionManager: "0xb44a2722",
  decimals: "0x313ce567",
  symbol: "0x95d89b41",
});
const topics = {
  buy: "0x7480906ebd104a6d59b01553a078610f77a08ac2216d4b046f920bed1e5108ea",
  sell: "0x5f8ccb668d2a9f5f48270b12bfb6a77914b45591e9ca6f9f8a87830918c722ed",
} as const;
const insufficientCurveFunds =
  "The bonding curve has insufficient funds for this sale. Enter a smaller amount.";
const bscTestnetV3Migrator = "0x46a15b0b27311cedf172ab29e4f4766fbe7f4364";
const usd18 = BigInt("1000000000000000000");
const notEnoughPaymentToken = "0x9dfde5bd";
const protectedTradeSelectors = { buy: "0xa4ce25a7", sell: "0x709ef231" };
const protectedQuoteLifetimeSeconds = 1200;
const expiredTrade = "0x203d82d8";
const insufficientOutput = "0xbb2875c3";
const protectedQuotes = new WeakSet<LegacyTradeQuote>();
const maxUint = (BigInt(1) << BigInt(256)) - BigInt(1);
const address = (v: unknown): v is string =>
  typeof v === "string" && /^0x[\da-f]{40}$/i.test(v) && !/^0x0{40}$/i.test(v);
const hash = (v: unknown): v is string =>
  typeof v === "string" && /^0x[\da-f]{64}$/i.test(v) && !/^0x0{64}$/i.test(v);
const object = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};

/** The curve quotes at its current spot, then updates the spot after the fill. */
function curveTradePriceImpact(
  prices: readonly bigint[] | undefined,
  tokenAmount: bigint,
  buy: boolean,
) {
  if (!prices) return;
  const [initial, current, coefficient, sold] = prices;
  if (initial <= BigInt(0) || current < initial || (!buy && tokenAmount > sold))
    return;
  const spot = (tokens: bigint) =>
    initial + (coefficient * (tokens / usd18) ** BigInt(2)) / usd18;
  // Fail open for execution if a deployment's curve differs from this model.
  if (spot(sold) !== current) return;
  const next = spot(buy ? sold + tokenAmount : sold - tokenAmount);
  if (next > maxUint) return;
  const movement = buy ? next - current : current - next;
  return (Number(movement) / Number(current)) * 100;
}

const staticMetadata = new WeakMap<
  typeof fetch,
  Map<string, { expires: number; result: Promise<unknown> }>
>();
export function cachedTestnetTradeMetadata(
  fetcher: typeof fetch,
  key: string,
  read: () => Promise<unknown>,
) {
  let cache = staticMetadata.get(fetcher);
  if (!cache) {
    cache = new Map();
    staticMetadata.set(fetcher, cache);
  }
  const present = cache.get(key);
  if (present && present.expires > Date.now()) return present.result;
  if (cache.size >= 200) cache.delete(cache.keys().next().value as string);
  const result = read().catch((error) => {
    cache.delete(key);
    throw error;
  });
  cache.set(key, { expires: Date.now() + 90_000, result });
  return result;
}
function fail(code: string, message: string): never {
  throw new LegacyTradeError(code, message);
}
function uint(v: unknown) {
  if (typeof v !== "string" || !/^0x[\da-f]{64}$/i.test(v))
    return fail("invalid-data", "The contract returned invalid data.");
  return BigInt(v);
}
function quantity(v: unknown) {
  if (typeof v !== "string" || !/^0x(?:0|[1-9a-f][\da-f]{0,63})$/i.test(v))
    return fail("invalid-data", "The network returned invalid data.");
  return BigInt(v);
}
const word = (v: bigint) => v.toString(16).padStart(64, "0");
const addressWord = (v: string) => v.slice(2).toLowerCase().padStart(64, "0");
function matchingClone(code: unknown, implementation: string) {
  return (
    typeof code === "string" &&
    code.toLowerCase() ===
      `0x363d3d373d3d3d363d73${implementation.slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3`
  );
}
function decodedAddress(v: unknown) {
  if (
    typeof v !== "string" ||
    !/^0x0{24}[\da-f]{40}$/i.test(v) ||
    !address(`0x${v.slice(-40)}`)
  )
    return fail(
      "identity-mismatch",
      "The exchange identity could not be verified.",
    );
  return `0x${v.slice(-40).toLowerCase()}`;
}
function symbol(v: unknown) {
  if (
    typeof v !== "string" ||
    !/^0x[\da-f]+$/i.test(v) ||
    v.length > 4098 ||
    v.length < 130 ||
    BigInt(`0x${v.slice(2, 66)}`) !== BigInt(32)
  )
    return fail("invalid-data", "The token symbol could not be verified.");
  const length = Number(BigInt(`0x${v.slice(66, 130)}`));
  if (
    !Number.isSafeInteger(length) ||
    length < 1 ||
    length > 64 ||
    v.length < 130 + length * 2
  )
    return fail("invalid-data", "The token symbol could not be verified.");
  return new TextDecoder("utf-8", { fatal: true }).decode(
    Uint8Array.from(
      v.slice(130, 130 + length * 2).match(/.{2}/g) ?? [],
      (pair) => Number.parseInt(pair, 16),
    ),
  );
}
function inputOf(input: LegacyTradeInput): LegacyTradeInput {
  if (
    !input ||
    (input.chain !== "assetchain" && input.chain !== "bnb") ||
    (input.direction !== "buy" && input.direction !== "sell") ||
    !address(input.account) ||
    !address(input.exchange) ||
    !address(input.token) ||
    !address(input.paymentToken) ||
    (input.factory !== undefined && !address(input.factory)) ||
    typeof input.amount !== "string" ||
    !/^\d+(?:\.\d+)?$/.test(input.amount) ||
    input.amount.length > 128
  )
    return fail("invalid-input", "Review the token, wallet and amount again.");
  const config = requireTestnetFactoryProfile(input.chain, input.factory);
  if (
    input.chainId !== config.chainId ||
    input.paymentToken.toLowerCase() !== config.payment.toLowerCase()
  )
    return fail("identity-mismatch", "Select the matching Testnet deployment.");
  return Object.freeze({
    ...input,
    account: input.account.toLowerCase(),
    exchange: input.exchange.toLowerCase(),
    token: input.token.toLowerCase(),
    paymentToken: input.paymentToken.toLowerCase(),
    factory: config.factory.toLowerCase(),
  });
}
export function legacyTradeIntentKey(
  input: LegacyTradeInput,
): string | undefined {
  try {
    const value = inputOf(input);
    return JSON.stringify([
      value.chain,
      value.chainId,
      value.account,
      value.providerId ?? "selected",
      value.exchange,
      value.token,
      value.paymentToken,
      value.direction,
      value.amount,
      value.factory,
    ]);
  } catch {
    return undefined;
  }
}
function current(input: LegacyTradeInput, options: TradeWalletOptions) {
  if (options.mode() !== "testnet")
    return fail("wrong-mode", "Trading is available only in Testnet mode.");
  if (
    options.signal?.aborted ||
    !options.isCurrent() ||
    options.currentIntent() !== legacyTradeIntentKey(input)
  )
    return fail("stale-context", "Your wallet or trade changed. Review again.");
}
/** Selected-provider checks are shared by legacy and independently validated graduated routes. */
export async function validateLegacyTradeWallet(
  input: LegacyTradeInput,
  options: TradeWalletOptions,
) {
  const value = inputOf(input);
  current(value, options);
  const request = async (method: string) => {
    current(value, options);
    const result = await options.provider.request({ method });
    current(value, options);
    return result;
  };
  if (quantity(await request("eth_chainId")) !== BigInt(value.chainId))
    return fail("wrong-chain", "Switch your wallet to the selected Testnet.");
  const accounts = await request("eth_accounts");
  if (
    !Array.isArray(accounts) ||
    !address(accounts[0]) ||
    accounts[0].toLowerCase() !== value.account
  )
    return fail("wrong-account", "Your wallet account changed. Review again.");
  if (quantity(await request("eth_chainId")) !== BigInt(value.chainId))
    return fail("wrong-chain", "Your wallet network changed. Review again.");
  return value;
}
function rpcFor(
  chain: TokenChain,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
) {
  const config = requireTestnetNetwork(chain);
  let nextId = 0;
  return async (method: string, params: unknown[] = []) => {
    if (signal?.aborted)
      throw new LegacyTradeError("aborted", "The request was cancelled.");
    const id = ++nextId;
    const response = await fetchTestnetTradeRpc(
      fetcher,
      config.rpc,
      JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      signal,
      15_000,
    ).catch(() =>
      fail("rpc-unavailable", "The Testnet could not complete this request."),
    );
    if (!response.ok)
      return fail(
        "rpc-unavailable",
        "The Testnet could not complete this request.",
      );
    const body = await response
      .text()
      .catch(() =>
        fail("rpc-unavailable", "The Testnet could not complete this request."),
      );
    if (body.length > 1_048_576)
      return fail("invalid-data", "The network returned invalid data.");
    let data: ReturnType<typeof object>;
    try {
      data = object(JSON.parse(body));
    } catch {
      return fail(
        "rpc-unavailable",
        "The Testnet could not complete this request.",
      );
    }
    const calldata = object(params[0]).data;
    if (
      data.jsonrpc === "2.0" &&
      data.id === id &&
      typeof calldata === "string"
    ) {
      const selector = calldata.slice(0, 10);
      const revert = object(data.error).data;
      if (
        (selector === LEGACY_TRADE_SELECTORS.sell ||
          selector === protectedTradeSelectors.sell) &&
        revert === notEnoughPaymentToken
      )
        return fail("insufficient-curve-funds", insufficientCurveFunds);
      if (
        selector === protectedTradeSelectors.buy ||
        selector === protectedTradeSelectors.sell
      ) {
        if (revert === expiredTrade)
          return fail(
            "quote-expired",
            "The trade quote expired. Review again.",
          );
        if (revert === insufficientOutput)
          return fail(
            "quote-changed",
            "The trade quote changed. Review the updated amounts.",
          );
      }
    }
    if (data.jsonrpc !== "2.0" || data.id !== id)
      return fail("invalid-data", "The network returned invalid data.");
    if (data.error) {
      const kind = classifyTestnetTradeRpcError(object(data.error));
      if (kind === "unavailable")
        return fail(
          "rpc-unavailable",
          "The Testnet could not complete this request.",
        );
      if (kind === "rejected")
        return fail(
          "rpc-rejected",
          "The contract could not complete this request.",
        );
    }
    if (data.error || !("result" in data))
      return fail("invalid-data", "The network returned invalid data.");
    return data.result;
  };
}
export async function quoteLegacyTrade(
  rawInput: LegacyTradeInput,
  options: LegacyTradeOptions,
): Promise<LegacyTradeQuote> {
  const input = await validateLegacyTradeWallet(rawInput, options);
  options.onStatus?.("quoting");
  const config = requireTestnetFactoryProfile(input.chain, input.factory),
    rpc = rpcFor(input.chain, options.fetcher, options.signal);
  const protectedCurve = config.profileId === "protected-v1";
  const slippageBps = options.slippageBps ?? 50;
  if (
    protectedCurve &&
    (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps > 5000)
  )
    return fail("invalid-slippage", "Review the slippage tolerance.");
  const [rpcChain, head] = await Promise.all([
    rpc("eth_chainId"),
    protectedCurve
      ? rpc("eth_getBlockByNumber", ["latest", false])
      : rpc("eth_blockNumber"),
  ]);
  if (quantity(rpcChain) !== BigInt(input.chainId))
    return fail("wrong-chain", "The quote service returned another network.");
  const header = object(head);
  const height = quantity(protectedCurve ? header.number : head);
  const block = `0x${height.toString(16)}`;
  const blockTime = protectedCurve ? quantity(header.timestamp) : BigInt(0);
  if (
    protectedCurve &&
    (!hash(header.hash) ||
      blockTime <= BigInt(0) ||
      blockTime >
        BigInt(Number.MAX_SAFE_INTEGER - protectedQuoteLifetimeSeconds))
  )
    return fail("invalid-data", "The network returned an invalid block.");
  const call = (to: string, data: string) =>
    rpc("eth_call", [{ to, data }, block]);
  const metadata = (to: string, data: string) =>
    protectedCurve
      ? call(to, data)
      : cachedTestnetTradeMetadata(
          options.fetcher ?? fetch,
          `${config.rpc}:${input.chainId}:${to.toLowerCase()}:${data}`,
          () => call(to, data),
        );
  const code = (to: string) =>
    protectedCurve
      ? rpc("eth_getCode", [to, block])
      : cachedTestnetTradeMetadata(
          options.fetcher ?? fetch,
          `${config.rpc}:${input.chainId}:${to.toLowerCase()}:code`,
          () => rpc("eth_getCode", [to, block]),
        );
  const [
    factoryCode,
    clone,
    implementation,
    factoryPayment,
    token,
    payment,
    active,
    tokenCode,
    paymentCode,
    tokenDecimals,
    paymentDecimals,
    tokenSymbol,
    paymentSymbol,
  ] = await Promise.all([
    code(config.factory),
    code(input.exchange),
    call(config.factory, LEGACY_TRADE_SELECTORS.implementation),
    call(
      config.factory,
      input.chain === "bnb"
        ? `${LEGACY_TRADE_SELECTORS.supportedPayment}${addressWord(input.paymentToken)}`
        : LEGACY_TRADE_SELECTORS.payment,
    ),
    call(input.exchange, LEGACY_TRADE_SELECTORS.token),
    call(input.exchange, LEGACY_TRADE_SELECTORS.payment),
    call(input.exchange, LEGACY_TRADE_SELECTORS.saleActive),
    code(input.token),
    code(input.paymentToken),
    metadata(input.token, LEGACY_TRADE_SELECTORS.decimals),
    metadata(input.paymentToken, LEGACY_TRADE_SELECTORS.decimals),
    metadata(input.token, LEGACY_TRADE_SELECTORS.symbol),
    metadata(input.paymentToken, LEGACY_TRADE_SELECTORS.symbol),
  ]);
  if (
    [factoryCode, tokenCode, paymentCode].some(
      (code) => typeof code !== "string" || !/^0x(?:[\da-f]{2})+$/i.test(code),
    ) ||
    !matchingClone(clone, config.implementation) ||
    decodedAddress(implementation) !== config.implementation.toLowerCase() ||
    (input.chain === "bnb"
      ? uint(factoryPayment) !== BigInt(1)
      : decodedAddress(factoryPayment) !== input.paymentToken) ||
    decodedAddress(token) !== input.token ||
    decodedAddress(payment) !== input.paymentToken
  )
    return fail(
      "identity-mismatch",
      "The exchange, token or payment asset changed. Review again.",
    );
  if (uint(active) !== BigInt(1))
    return fail("inactive", "The bonding exchange is no longer active.");
  const tokenScale = uint(tokenDecimals),
    paymentScale = uint(paymentDecimals);
  if (tokenScale > BigInt(36) || paymentScale > BigInt(36))
    return fail(
      "invalid-decimals",
      "The token decimals could not be verified.",
    );
  const buy = input.direction === "buy",
    spendDecimals = Number(buy ? paymentScale : tokenScale),
    receiveDecimals = Number(buy ? tokenScale : paymentScale);
  const spendRaw = bridgeAmountToUnits(input.amount, spendDecimals);
  if (spendRaw === undefined || spendRaw <= BigInt(0) || spendRaw > maxUint)
    return fail("invalid-amount", "Enter a valid amount greater than zero.");
  const spendToken = buy ? input.paymentToken : input.token;
  const impactRpc =
    tokenScale === BigInt(18)
      ? rpcFor(
          input.chain,
          options.fetcher,
          AbortSignal.any([
            AbortSignal.timeout(3_000),
            ...(options.signal ? [options.signal] : []),
          ]),
        )
      : undefined;
  const [balance, allowance, quoted, reserve, ammReserve, bscFunding, prices] =
    await Promise.all([
      call(
        spendToken,
        `${LEGACY_TRADE_SELECTORS.balance}${addressWord(input.account)}`,
      ),
      call(
        spendToken,
        `${LEGACY_TRADE_SELECTORS.allowance}${addressWord(input.account)}${addressWord(input.exchange)}`,
      ),
      call(
        input.exchange,
        `${buy ? LEGACY_TRADE_SELECTORS.buyQuote : LEGACY_TRADE_SELECTORS.sellQuote}${word(spendRaw)}`,
      ),
      buy
        ? call(input.exchange, LEGACY_TRADE_SELECTORS.tokenBalance)
        : call(
            input.paymentToken,
            `${LEGACY_TRADE_SELECTORS.balance}${addressWord(input.exchange)}`,
          ),
      buy ? call(input.exchange, LEGACY_TRADE_SELECTORS.ammReserve) : undefined,
      buy && input.chain === "bnb"
        ? Promise.all([
            call(input.exchange, LEGACY_TRADE_SELECTORS.paymentTokenBalance),
            call(input.exchange, LEGACY_TRADE_SELECTORS.paymentPriceUsd),
            call(input.exchange, LEGACY_TRADE_SELECTORS.raiseTarget),
          ])
        : undefined,
      impactRpc
        ? Promise.all(
            [
              LEGACY_TRADE_SELECTORS.curveInitialPrice,
              LEGACY_TRADE_SELECTORS.curveCurrentPrice,
              LEGACY_TRADE_SELECTORS.curveCoefficient,
              LEGACY_TRADE_SELECTORS.totalTokensSold,
            ].map((data) =>
              impactRpc("eth_call", [{ to: input.exchange, data }, block]),
            ),
          )
            .then((values) => values.map(uint))
            .catch(() => undefined)
        : undefined,
    ]);
  const available = uint(balance),
    permitted = uint(allowance);
  if (available < spendRaw)
    return fail(
      "insufficient-balance",
      "Amount exceeds your available balance.",
    );
  if (typeof quoted !== "string" || !/^0x[\da-f]{128}$/i.test(quoted))
    return fail("invalid-quote", "The exchange could not quote this amount.");
  const receiveRaw = BigInt(`0x${quoted.slice(2, 66)}`),
    fee = BigInt(`0x${quoted.slice(66, 130)}`);
  if (receiveRaw <= BigInt(0))
    return fail("invalid-quote", "The exchange could not quote this amount.");
  if (buy) {
    const sellable = uint(reserve) - uint(ammReserve);
    if (sellable < BigInt(0) || fee > spendRaw)
      return fail("invalid-quote", "The exchange could not quote this amount.");
    // The view is uncapped. The buy entry point would instead change both the fill and spend.
    if (receiveRaw > sellable)
      return fail(
        "insufficient-curve-inventory",
        "This buy exceeds the tokens available on the bonding curve. Enter a smaller amount.",
      );
    if (bscFunding) {
      const [paymentBalance, paymentPriceUsd, raiseTarget] =
        bscFunding.map(uint);
      if (paymentPriceUsd <= BigInt(0))
        return fail(
          "invalid-quote",
          "The exchange could not quote this amount.",
        );
      // The deployed BSC curve graduates on sellout or when net funding reaches its USD target.
      const nextFundingUsd =
        ((paymentBalance + spendRaw - fee) * paymentPriceUsd) / usd18;
      if (receiveRaw === sellable || nextFundingUsd >= raiseTarget) {
        const manager = decodedAddress(
          await call(input.exchange, LEGACY_TRADE_SELECTORS.positionManager),
        );
        if (manager === bscTestnetV3Migrator)
          return fail(
            "graduation-unavailable",
            "This buy would trigger graduation, which currently fails for this curve on BNB Testnet. Enter a smaller amount.",
          );
      }
    }
  } else if (receiveRaw + fee > uint(reserve)) {
    return fail("insufficient-curve-funds", insufficientCurveFunds);
  }
  if (protectedCurve) {
    const canonical = object(await rpc("eth_getBlockByNumber", [block, false]));
    if (
      canonical.hash !== header.hash ||
      quantity(canonical.number) !== height ||
      quantity(canonical.timestamp) !== blockTime
    )
      return fail(
        "quote-changed",
        "The quote block changed. Request a new quote.",
      );
  }
  await validateLegacyTradeWallet(input, options);
  const actualTokenSymbol = symbol(tokenSymbol),
    actualPaymentSymbol = symbol(paymentSymbol);
  const quote: CurveTradeQuote = {
    input,
    intentKey: legacyTradeIntentKey(input) as string,
    amount: bridgeAmountFromUnits(spendRaw, spendDecimals),
    receiveAmount: bridgeAmountFromUnits(receiveRaw, receiveDecimals),
    spendRaw: spendRaw.toString(),
    receiveRaw: receiveRaw.toString(),
    spendDecimals,
    receiveDecimals,
    spendSymbol: buy ? actualPaymentSymbol : actualTokenSymbol,
    receiveSymbol: buy ? actualTokenSymbol : actualPaymentSymbol,
    spendBalance: bridgeAmountFromUnits(available, spendDecimals),
    allowanceRaw: permitted.toString(),
    approvalRequired: permitted < spendRaw,
    createdAt: Date.now(),
    feeAmount: bridgeAmountFromUnits(fee, Number(paymentScale)),
    feeSymbol: actualPaymentSymbol,
    paymentDecimals: Number(paymentScale),
    blockNumber: height.toString(),
    factory: config.factory.toLowerCase(),
    priceImpactPct: curveTradePriceImpact(
      prices,
      buy ? receiveRaw : spendRaw,
      buy,
    ),
  };
  if (!protectedCurve) return Object.freeze(quote);
  const minimum = (receiveRaw * BigInt(10_000 - slippageBps)) / BigInt(10_000);
  if (minimum <= BigInt(0))
    return fail(
      "invalid-quote",
      "This amount is too small to protect. Enter a larger amount.",
    );
  const protectedQuote = Object.freeze({
    ...quote,
    route: "protected-curve" as const,
    slippageBps,
    minReceiveRaw: minimum.toString(),
    minReceiveAmount: bridgeAmountFromUnits(minimum, receiveDecimals),
    blockTimestamp: Number(blockTime),
    deadline: Number(blockTime) + protectedQuoteLifetimeSeconds,
  });
  protectedQuotes.add(protectedQuote);
  return protectedQuote;
}

export function legacyTradeQuoteChanged(
  previous: LegacyTradeQuote,
  fresh: LegacyTradeQuote,
): boolean {
  if (
    previous.intentKey !== fresh.intentKey ||
    previous.factory !== fresh.factory ||
    previous.route !== fresh.route ||
    previous.spendRaw !== fresh.spendRaw ||
    previous.spendDecimals !== fresh.spendDecimals ||
    previous.spendSymbol !== fresh.spendSymbol ||
    previous.receiveDecimals !== fresh.receiveDecimals ||
    previous.receiveSymbol !== fresh.receiveSymbol ||
    previous.feeAmount !== fresh.feeAmount ||
    previous.feeSymbol !== fresh.feeSymbol ||
    previous.paymentDecimals !== fresh.paymentDecimals ||
    ((fresh.priceImpactPct ?? 0) >= testnetTradePriceImpactWarningPct &&
      (previous.priceImpactPct ?? 0) < testnetTradePriceImpactWarningPct)
  )
    return true;
  if (previous.route === "protected-curve" && fresh.route === "protected-curve")
    return (
      previous.slippageBps !== fresh.slippageBps ||
      fresh.blockTimestamp >= previous.deadline ||
      BigInt(fresh.receiveRaw) < BigInt(previous.minReceiveRaw)
    );
  return previous.receiveRaw !== fresh.receiveRaw;
}

/** Recovery is pinned to the submitted network/context, independent of the current wallet or mode. */
export async function inspectLegacyTradeSubmission(
  submission: LegacyTradeSubmission,
  options: {
    fetcher?: typeof fetch;
    signal?: AbortSignal;
    confirmations?: number;
  } = {},
): Promise<LegacyTradeInspection> {
  const unknown = (reason: string): LegacyTradeInspection => ({
    status: "unknown",
    submission,
    reason,
  });
  try {
    const context = inputOf({
      ...submission.context,
      factory: submission.context.factory ?? submission.factory,
    });
    const config = requireTestnetFactoryProfile(
      context.chain,
      submission.factory,
    );
    const protectedCurve = config.profileId === "protected-v1";
    if (
      submission.mode !== "testnet" ||
      !hash(submission.hash) ||
      !address(submission.to) ||
      !/^0x(?:[\da-f]{2})+$/i.test(submission.data) ||
      !["approve", "buy", "sell"].includes(submission.action) ||
      submission.route !== (protectedCurve ? "protected-curve" : undefined)
    )
      return unknown("invalid-submission");
    if (context.factory !== config.factory.toLowerCase())
      return unknown("factory-profile-mismatch");
    const approval = submission.action === "approve";
    const protectedSwap = protectedCurve && !approval;
    const calldata = submission.data.toLowerCase();
    const expectedTo = approval
      ? context.direction === "buy"
        ? context.paymentToken
        : context.token
      : context.exchange;
    const expectedSelector = approval
      ? LEGACY_TRADE_SELECTORS.approve
      : (protectedCurve ? protectedTradeSelectors : LEGACY_TRADE_SELECTORS)[
          context.direction
        ];
    if (
      submission.to.toLowerCase() !== expectedTo ||
      !calldata.startsWith(expectedSelector) ||
      (!approval && submission.action !== context.direction) ||
      (protectedSwap && calldata.length !== 10 + 64 * 3)
    )
      return unknown("invalid-submission");
    const minimum = protectedSwap
      ? BigInt(`0x${calldata.slice(74, 138)}`)
      : BigInt(0);
    const deadline = protectedSwap
      ? BigInt(`0x${calldata.slice(138)}`)
      : BigInt(0);
    if (protectedSwap && (minimum <= BigInt(0) || deadline <= BigInt(0)))
      return unknown("invalid-submission");
    const rpc = rpcFor(context.chain, options.fetcher, options.signal);
    const [rpcChain, receipt] = await Promise.all([
      rpc("eth_chainId"),
      rpc("eth_getTransactionReceipt", [submission.hash]),
    ]);
    if (quantity(rpcChain) !== BigInt(context.chainId))
      return unknown("wrong-chain");
    if (receipt === null)
      return { status: "pending", submission, reason: "not-mined" };
    const result = object(receipt);
    if (
      String(result.transactionHash).toLowerCase() !==
        submission.hash.toLowerCase() ||
      String(result.from).toLowerCase() !== context.account ||
      String(result.to).toLowerCase() !== expectedTo ||
      !hash(result.blockHash) ||
      (result.status !== "0x0" && result.status !== "0x1")
    )
      return unknown("receipt-mismatch");
    const height = quantity(result.blockNumber);
    const [transaction, block, latest] = await Promise.all([
      rpc("eth_getTransactionByHash", [submission.hash]),
      rpc("eth_getBlockByNumber", [result.blockNumber, false]),
      rpc("eth_blockNumber"),
    ]);
    const tx = object(transaction),
      canonical = object(block);
    if (
      String(tx.hash).toLowerCase() !== submission.hash.toLowerCase() ||
      String(tx.from).toLowerCase() !== context.account ||
      String(tx.to).toLowerCase() !== expectedTo ||
      String(tx.input).toLowerCase() !== submission.data.toLowerCase() ||
      quantity(tx.value) !== BigInt(0) ||
      (protectedCurve &&
        (tx.blockHash !== result.blockHash ||
          quantity(tx.blockNumber) !== height)) ||
      (tx.chainId !== undefined &&
        quantity(tx.chainId) !== BigInt(context.chainId)) ||
      canonical.hash !== result.blockHash ||
      quantity(canonical.number) !== height ||
      quantity(latest) < height
    )
      return unknown("transaction-mismatch");
    const txChain =
      tx.chainId !== undefined
        ? quantity(tx.chainId)
        : tx.v !== undefined && quantity(tx.v) >= BigInt(35)
          ? (quantity(tx.v) - BigInt(35)) / BigInt(2)
          : undefined;
    if (txChain !== BigInt(context.chainId))
      return unknown("transaction-chain-unavailable");
    const [
      tokenDecimalsWord,
      paymentDecimalsWord,
      finalChain,
      protectedIdentity,
    ] = await Promise.all([
      rpc("eth_call", [
        { to: context.token, data: LEGACY_TRADE_SELECTORS.decimals },
        result.blockNumber,
      ]),
      rpc("eth_call", [
        { to: context.paymentToken, data: LEGACY_TRADE_SELECTORS.decimals },
        result.blockNumber,
      ]),
      rpc("eth_chainId"),
      protectedCurve
        ? Promise.all([
            rpc("eth_getCode", [context.exchange, result.blockNumber]),
            rpc("eth_call", [
              { to: context.exchange, data: LEGACY_TRADE_SELECTORS.token },
              result.blockNumber,
            ]),
            rpc("eth_call", [
              { to: context.exchange, data: LEGACY_TRADE_SELECTORS.payment },
              result.blockNumber,
            ]),
          ])
        : undefined,
    ]);
    if (protectedIdentity) {
      const [clone, token, payment] = protectedIdentity;
      if (
        !matchingClone(clone, config.implementation) ||
        decodedAddress(token) !== context.token ||
        decodedAddress(payment) !== context.paymentToken
      )
        return unknown("factory-profile-mismatch");
    }
    const tokenDecimals = uint(tokenDecimalsWord),
      paymentDecimals = uint(paymentDecimalsWord);
    if (tokenDecimals > BigInt(36) || paymentDecimals > BigInt(36))
      return unknown("invalid-decimals");
    const spendDecimals = Number(
        context.direction === "buy" ? paymentDecimals : tokenDecimals,
      ),
      receiveDecimals = Number(
        context.direction === "buy" ? tokenDecimals : paymentDecimals,
      );
    const expectedAmount = bridgeAmountToUnits(context.amount, spendDecimals);
    if (
      expectedAmount === undefined ||
      expectedAmount <= BigInt(0) ||
      expectedAmount > maxUint ||
      (protectedSwap ? calldata.slice(0, 74) : calldata) !==
        `${expectedSelector}${approval ? addressWord(context.exchange) : ""}${word(expectedAmount)}`
    )
      return unknown("transaction-amount-mismatch");
    if (quantity(finalChain) !== BigInt(context.chainId))
      return unknown("wrong-chain");
    const confirmations = options.confirmations ?? 1;
    if (
      !Number.isSafeInteger(confirmations) ||
      confirmations < 1 ||
      confirmations > 100
    )
      return unknown("invalid-confirmations");
    if (quantity(latest) - height + BigInt(1) < BigInt(confirmations))
      return {
        status: "pending",
        submission,
        reason: "awaiting-confirmations",
      };
    if (result.status === "0x0")
      return {
        status: "reverted",
        submission,
        receipt: result,
        reason: "reverted-receipt",
      };
    if (approval) return { status: "confirmed", submission, receipt: result };
    if (protectedSwap && quantity(canonical.timestamp) > deadline)
      return unknown("trade-deadline-mismatch");
    const matching = Array.isArray(result.logs)
      ? result.logs
          .map(object)
          .filter(
            (log) =>
              String(log.address).toLowerCase() === context.exchange &&
              String(log.transactionHash).toLowerCase() ===
                submission.hash.toLowerCase() &&
              log.removed !== true &&
              Array.isArray(log.topics) &&
              log.topics.length === 1 &&
              log.topics[0] === topics[context.direction] &&
              typeof log.data === "string" &&
              /^0x[\da-f]{256}$/i.test(log.data),
          )
      : [];
    if (matching.length !== 1) return unknown("trade-event-unavailable");
    const data = matching[0].data as string,
      words = [0, 1, 2, 3].map(
        (index) => `0x${data.slice(2 + index * 64, 66 + index * 64)}`,
      );
    if (decodedAddress(words[3]) !== context.account)
      return unknown("trade-event-mismatch");
    const actualSpent = BigInt(words[0]);
    if (
      (context.direction === "sell"
        ? actualSpent !== expectedAmount
        : actualSpent <= BigInt(0) || actualSpent > expectedAmount) ||
      BigInt(words[1]) <= BigInt(0)
    )
      return unknown("trade-amount-mismatch");
    if (protectedSwap && BigInt(words[1]) < minimum)
      return unknown("trade-minimum-mismatch");
    // The deployed _buy caps the last purchase at remaining curve supply and charges only its actual cost.
    if (context.direction === "buy" && actualSpent !== expectedAmount) {
      const transfers = Array.isArray(result.logs)
        ? result.logs.map(object)
        : [];
      const transferred = (
        asset: string,
        from: string,
        to: string,
        amount: bigint,
      ) =>
        transfers.some(
          (log) =>
            String(log.address).toLowerCase() === asset &&
            log.removed !== true &&
            String(log.transactionHash).toLowerCase() ===
              submission.hash.toLowerCase() &&
            Array.isArray(log.topics) &&
            log.topics.length === 3 &&
            log.topics[0] ===
              "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" &&
            String(log.topics[1]).toLowerCase() === `0x${addressWord(from)}` &&
            String(log.topics[2]).toLowerCase() === `0x${addressWord(to)}` &&
            log.data === `0x${word(amount)}`,
        );
      if (
        BigInt(words[2]) > actualSpent ||
        !transferred(
          context.paymentToken,
          context.account,
          context.exchange,
          actualSpent,
        ) ||
        !transferred(
          context.token,
          context.exchange,
          context.account,
          BigInt(words[1]),
        )
      )
        return unknown("capped-transfer-unavailable");
    }
    return {
      status: "confirmed",
      submission,
      receipt: result,
      blockCreatedAt: tradeReceiptTime(canonical.timestamp),
      receivedRaw: BigInt(words[1]).toString(),
      spentRaw: BigInt(words[0]).toString(),
      feeRaw: BigInt(words[2]).toString(),
      receivedAmount: bridgeAmountFromUnits(BigInt(words[1]), receiveDecimals),
      spentAmount: bridgeAmountFromUnits(BigInt(words[0]), spendDecimals),
      feeAmount: bridgeAmountFromUnits(
        BigInt(words[2]),
        Number(paymentDecimals),
      ),
    };
  } catch (error) {
    if (error instanceof TestnetFactoryProfileMismatchError)
      return unknown("factory-profile-mismatch");
    return unknown(options.signal?.aborted ? "aborted" : "rpc-unavailable");
  }
}
export function tradeReceiptTime(timestamp: unknown) {
  if (typeof timestamp !== "string" || !/^0x[\da-f]{1,12}$/i.test(timestamp))
    return;
  const time = Number(BigInt(timestamp)) * 1000;
  return Number.isSafeInteger(time) && time > 0 && time <= Date.now() + 60_000
    ? time
    : undefined;
}
export const recoverLegacyTradeSubmission = inspectLegacyTradeSubmission;
const submitted = new WeakMap<LegacyTradeQuote, LegacyTradeSubmission[]>();
const submitting = new WeakSet<LegacyTradeQuote>();
async function finish(
  submission: LegacyTradeSubmission,
  quote: LegacyTradeQuote,
  options: LegacyTradeOptions,
): Promise<LegacyTradeResult> {
  const attempts = Math.max(0, Math.min(80, options.receiptAttempts ?? 40));
  let inspection: LegacyTradeInspection = { status: "pending", submission };
  for (let index = 0; index < attempts; index++) {
    inspection = await inspectLegacyTradeSubmission(submission, {
      fetcher: options.fetcher,
    });
    if (inspection.status !== "pending") break;
    if (index + 1 < attempts)
      await (
        options.wait ??
        ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
      )(Math.max(0, Math.min(5_000, options.pollIntervalMs ?? 1_500)));
  }
  const values = {
    ...inspection,
    action: submission.action,
    quote,
    submissions: submitted.get(quote) ?? [submission],
    hash: submission.hash,
  };
  if (inspection.status === "confirmed" && submission.action !== "approve") {
    if (
      !inspection.spentRaw ||
      (quote.input.direction === "sell"
        ? inspection.spentRaw !== quote.spendRaw
        : BigInt(inspection.spentRaw) <= BigInt(0) ||
          BigInt(inspection.spentRaw) > BigInt(quote.spendRaw)) ||
      !inspection.receivedRaw ||
      BigInt(inspection.receivedRaw) <= BigInt(0)
    )
      return { ...values, status: "unknown", reason: "trade-amount-mismatch" };
    return values;
  }
  return values;
}
async function submit(
  quote: LegacyTradeQuote,
  options: LegacyTradeOptions,
  approval: boolean,
): Promise<LegacyTradeResult> {
  const prior = submitted.get(quote) ?? [];
  if (quote.route === "protected-curve" && !protectedQuotes.has(quote))
    return fail("invalid-quote", "Request a new trade quote before trading.");
  if (submitting.has(quote))
    throw new LegacyTradeError(
      "request-pending",
      "This request is already pending in your wallet.",
      prior,
    );
  submitting.add(quote);
  try {
    if (
      prior.some(
        (record) =>
          record.action === (approval ? "approve" : quote.input.direction),
      )
    )
      throw new LegacyTradeError(
        "already-submitted",
        "This request already has a transaction hash. Check its status.",
        prior,
      );
    const fresh = await quoteLegacyTrade(quote.input, {
      ...options,
      slippageBps:
        options.slippageBps ??
        (quote.route === "protected-curve" ? quote.slippageBps : undefined),
    });
    if (fresh.intentKey !== quote.intentKey)
      return fail("stale-context", "Your trade changed. Review again.");
    if (legacyTradeQuoteChanged(quote, fresh)) {
      if (prior.length) submitted.set(fresh, prior);
      const expired =
        quote.route === "protected-curve" &&
        fresh.route === "protected-curve" &&
        fresh.blockTimestamp >= quote.deadline;
      throw new LegacyTradeError(
        expired ? "quote-expired" : "quote-changed",
        expired
          ? "The trade quote expired. Review again."
          : "The trade quote changed. Review the updated amounts.",
        prior,
        fresh,
      );
    }
    const resultQuote = quote.route === "protected-curve" ? quote : fresh;
    if (approval && !fresh.approvalRequired)
      return {
        status: "not-required",
        action: "approve",
        quote: resultQuote,
        submissions: [],
      };
    if (!approval && fresh.approvalRequired)
      return fail("approval-required", "Approve this amount before trading.");
    const input = fresh.input,
      to = approval
        ? input.direction === "buy"
          ? input.paymentToken
          : input.token
        : input.exchange;
    const amountWord = word(BigInt(fresh.spendRaw));
    const data = approval
      ? `${LEGACY_TRADE_SELECTORS.approve}${addressWord(input.exchange)}${amountWord}`
      : quote.route === "protected-curve"
        ? `${protectedTradeSelectors[input.direction]}${amountWord}${word(BigInt(quote.minReceiveRaw))}${word(BigInt(quote.deadline))}`
        : `${LEGACY_TRADE_SELECTORS[input.direction]}${amountWord}`;
    const rpc = rpcFor(input.chain, options.fetcher, options.signal);
    const transaction = { from: input.account, to, data, value: "0x0" };
    const [simulated, estimatedGas] = await Promise.all([
      rpc("eth_call", [transaction, "latest"]),
      rpc("eth_estimateGas", [transaction]),
    ]);
    if (approval && simulated !== "0x" && uint(simulated) !== BigInt(1))
      return fail(
        "approval-failed",
        "The token could not approve this amount.",
      );
    quantity(estimatedGas);
    await validateLegacyTradeWallet(input, options);
    options.onStatus?.(approval ? "approving" : "submitting");
    current(input, options);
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
      throw tradeWalletSubmissionError(error, prior);
    }
    if (!hash(returned))
      return fail(
        "invalid-hash",
        "The wallet did not return a valid transaction hash.",
      );
    // No current-wallet guard after submission: the original hash always survives a UI/context change.
    const record = Object.freeze({
      mode: "testnet" as const,
      ...(quote.route === "protected-curve" ? { route: quote.route } : {}),
      action: approval ? ("approve" as const) : input.direction,
      hash: returned.toLowerCase(),
      factory: fresh.factory,
      context: input,
      to,
      data,
      submittedAt: Date.now(),
    });
    const records = [...prior, record];
    submitted.set(quote, records);
    try {
      options.onSubmitted?.(record);
    } catch {
      /* The returned record remains recoverable even if UI persistence fails. */
    }
    try {
      options.onStatus?.(approval ? "approval-confirming" : "confirming");
    } catch {
      /* Receipt recovery is independent of UI callbacks. */
    }
    const result = await finish(record, quote, options);
    if (approval && result.status === "confirmed") {
      const check = rpcFor(input.chain, options.fetcher);
      const actual = uint(
        await check("eth_call", [
          {
            to,
            data: `${LEGACY_TRADE_SELECTORS.allowance}${addressWord(input.account)}${addressWord(input.exchange)}`,
          },
          "latest",
        ]),
      );
      if (actual < BigInt(fresh.spendRaw))
        return {
          ...result,
          status: "unknown",
          reason: "allowance-not-confirmed",
        };
    }
    return { ...result, quote: resultQuote };
  } catch (error) {
    if (error instanceof LegacyTradeError) {
      if (!error.submissions.length)
        error.submissions = submitted.get(quote) ?? prior;
      throw error;
    }
    throw new LegacyTradeError(
      "trade-unavailable",
      "The trade could not be completed. Review its transaction status before trying again.",
      submitted.get(quote) ?? prior,
    );
  } finally {
    submitting.delete(quote);
  }
}
export const approveLegacyTrade = (
  quote: LegacyTradeQuote,
  options: LegacyTradeOptions,
) => submit(quote, options, true);
export const executeLegacyTrade = (
  quote: LegacyTradeQuote,
  options: LegacyTradeOptions,
) => submit(quote, options, false);
