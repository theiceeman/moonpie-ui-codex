import {
  bridgeAmountFromUnits,
  bridgeAmountToUnits,
} from "../bridge-amount.ts";
import {
  requireTestnetFactoryProfile,
  requireTestnetNetwork,
  TestnetFactoryProfileMismatchError,
} from "./config.ts";
import {
  LegacyTradeError,
  type LegacyTradeInput,
  type LegacyTradeOptions,
  type LegacyTradeQuote,
  type LegacyTradeSubmission,
  legacyTradeIntentKey,
  tradeReceiptTime,
  tradeWalletSubmissionError,
  validateLegacyTradeWallet,
} from "./legacy-trade.ts";
import {
  classifyTestnetTradeRpcError,
  fetchTestnetTradeRpc,
  testnetTradePriceImpactWarningPct,
} from "./trade-rpc.ts";

/** Existing V3 deployments, not the separate MoonPie Swap application's adapter. */
export type GraduatedTradeQuote = Omit<
  LegacyTradeQuote,
  "feeAmount" | "feeSymbol" | "route"
> &
  Readonly<{
    route: "graduated";
    router: string;
    quoter: string;
    pool: string;
    token0: string;
    feeTier: number;
    slippageBps: number;
    minReceiveRaw: string;
    minReceiveAmount: string;
    deadline: number;
    feeAmount?: undefined;
    feeSymbol?: undefined;
  }>;
export type GraduatedTradeSubmission = Omit<LegacyTradeSubmission, "route"> &
  Readonly<{
    route: "graduated";
    router: string;
    pool: string;
    token0: string;
    spendRaw: string;
    minReceiveRaw: string;
    spendDecimals: number;
    receiveDecimals: number;
  }>;
export type GraduatedTradeInspection = Readonly<{
  status: "pending" | "confirmed" | "reverted" | "unknown";
  submission: GraduatedTradeSubmission;
  receipt?: Record<string, unknown>;
  blockCreatedAt?: number;
  reason?: string;
  receivedAmount?: string;
  spentAmount?: string;
}>;
export type GraduatedTradeResult = Omit<
  GraduatedTradeInspection,
  "submission" | "status"
> &
  Readonly<{
    status: GraduatedTradeInspection["status"] | "not-required";
    action: LegacyTradeSubmission["action"];
    quote: GraduatedTradeQuote;
    submission?: GraduatedTradeSubmission;
    submissions: readonly GraduatedTradeSubmission[];
    hash?: string;
  }>;
export type GraduatedTradeOptions = Omit<LegacyTradeOptions, "onSubmitted"> &
  Readonly<{ onSubmitted?: (submission: GraduatedTradeSubmission) => void }>;
const issuedQuotes = new WeakSet<GraduatedTradeQuote>();
const maxUint = (BigInt(1) << BigInt(256)) - BigInt(1);
const quoteLifetimeSeconds = 1200;
const feeDenominator = BigInt(1_000_000);
const q192 = BigInt(1) << BigInt(192);
// V3 TickMath limits. An exact-input quote can stop early at either limit.
const minSqrtRatio = BigInt(4_295_128_739);
const maxSqrtRatio = BigInt(
  "1461446703485210103287273052203988822378723970342",
);
const address = (v: unknown): v is string =>
  typeof v === "string" && /^0x[\da-f]{40}$/i.test(v) && !/^0x0{40}$/i.test(v);
const hash = (v: unknown): v is string =>
  typeof v === "string" && /^0x[\da-f]{64}$/i.test(v) && !/^0x0{64}$/i.test(v);
const object = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
function fail(code: string, message: string): never {
  throw new LegacyTradeError(code, message);
}
function quantity(v: unknown) {
  if (typeof v !== "string" || !/^0x(?:0|[1-9a-f][\da-f]{0,63})$/i.test(v))
    return fail("invalid-data", "The network returned invalid data.");
  return BigInt(v);
}
function words(v: unknown, count: number): bigint[] {
  if (
    typeof v !== "string" ||
    !new RegExp(`^0x[\\da-f]{${count * 64}}$`, "i").test(v)
  )
    return fail("invalid-data", "The contract returned invalid data.");
  return Array.from({ length: count }, (_, i) =>
    BigInt(`0x${v.slice(2 + i * 64, 66 + i * 64)}`),
  );
}
const word = (v: bigint) => v.toString(16).padStart(64, "0");
const addressWord = (v: string) => v.slice(2).toLowerCase().padStart(64, "0");
function decodedAddress(v: unknown) {
  if (typeof v !== "string" || !/^0x0{24}[\da-f]{40}$/i.test(v))
    return fail(
      "identity-mismatch",
      "The pool identity could not be verified.",
    );
  const result = `0x${v.slice(-40).toLowerCase()}`;
  if (!address(result))
    return fail("missing-pool", "This pair has no pool yet.");
  return result;
}
function symbol(v: unknown) {
  if (
    typeof v !== "string" ||
    !/^0x[\da-f]+$/i.test(v) ||
    v.length < 130 ||
    v.length > 4098 ||
    BigInt(`0x${v.slice(2, 66)}`) !== BigInt(32)
  )
    return fail("invalid-data", "The token symbol could not be verified.");
  const length = Number(BigInt(`0x${v.slice(66, 130)}`));
  if (length < 1 || length > 64 || v.length < 130 + length * 2)
    return fail("invalid-data", "The token symbol could not be verified.");
  return new TextDecoder("utf-8", { fatal: true }).decode(
    Uint8Array.from(v.slice(130, 130 + length * 2).match(/.{2}/g) ?? [], (x) =>
      Number.parseInt(x, 16),
    ),
  );
}
function current(input: LegacyTradeInput, options: GraduatedTradeOptions) {
  if (
    options.mode() !== "testnet" ||
    options.signal?.aborted ||
    !options.isCurrent() ||
    options.currentIntent() !== legacyTradeIntentKey(input)
  )
    return fail("stale-context", "Your wallet or trade changed. Review again.");
}
function rpcFor(
  chain: LegacyTradeInput["chain"],
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
  swapPreflight = false,
) {
  const config = requireTestnetNetwork(chain);
  let serial = 0;
  return async (method: string, params: readonly unknown[] = []) => {
    const id = ++serial;
    const response = await fetchTestnetTradeRpc(
      fetcher,
      config.rpc,
      JSON.stringify({ jsonrpc: "2.0", id, method, params }),
      signal,
      20_000,
    ).catch(() =>
      fail("rpc-unavailable", "The pool could not complete this request."),
    );
    if (!response.ok)
      return fail(
        "rpc-unavailable",
        "The pool could not complete this request.",
      );
    const data = object(
      await response
        .json()
        .catch(() =>
          fail("rpc-unavailable", "The pool could not complete this request."),
        ),
    );
    if (data.id !== id || data.jsonrpc !== "2.0")
      return fail("invalid-data", "The network returned invalid data.");
    if (data.error) {
      const message = object(data.error).message;
      if (swapPreflight && typeof message === "string") {
        if (message.includes("Too little received"))
          return fail("quote-changed", "The pool price changed. Review again.");
        if (message.includes("Transaction too old"))
          return fail("quote-expired", "The pool quote expired. Review again.");
      }
      const kind = classifyTestnetTradeRpcError(object(data.error));
      if (kind === "unavailable")
        return fail(
          "rpc-unavailable",
          "The pool could not complete this request.",
        );
      if (kind === "rejected")
        return fail(
          "rpc-rejected",
          "The contract could not complete this request.",
        );
      return fail("invalid-data", "The network returned invalid data.");
    }
    if (!("result" in data))
      return fail("invalid-data", "The network returned invalid data.");
    return data.result;
  };
}
function dexConfiguration(input: LegacyTradeInput, expectedFactory?: string) {
  const config = requireTestnetFactoryProfile(
    input.chain,
    expectedFactory ?? input.factory,
  );
  if (
    input.factory &&
    input.factory.toLowerCase() !== config.factory.toLowerCase()
  )
    throw new TestnetFactoryProfileMismatchError();
  // Explicit Testnet deployment metadata; never infer a router from another chain.
  const dex = config;
  if (
    !address(dex.swapRouter) ||
    !address(dex.quoter) ||
    !address(config.dexFactory)
  )
    return fail(
      "missing-router",
      "The selected Testnet's DEX route is not configured.",
    );
  return { ...config, swapRouter: dex.swapRouter, quoter: dex.quoter };
}

function directPoolPriceImpact(
  spend: bigint,
  receive: bigint,
  fee: bigint,
  zeroForOne: boolean,
  start: bigint | undefined,
  end: bigint,
) {
  if (
    start === undefined ||
    start < minSqrtRatio ||
    start >= maxSqrtRatio ||
    (zeroForOne ? end > start : end < start)
  )
    return undefined;

  // slot0 gives sqrt(token1 raw / token0 raw) in Q64.96. Comparing raw
  // output units keeps token decimals consistent, including for the inverse.
  const squared = start * start;
  const priceNumerator = zeroForOne ? squared : q192;
  const priceDenominator = zeroForOne ? q192 : squared;
  // The spot benchmark includes the same pool fee as the executable output.
  const spot = spend * (feeDenominator - fee) * priceNumerator;
  const outputUnit = feeDenominator * priceDenominator;
  const difference = spot - receive * outputUnit;
  // V3 can quote an output without moving the encoded spot for a small trade.
  // Allow the output's integer rounding, while rejecting inconsistent quotes.
  if (start === end)
    return difference >= BigInt(0) && difference < outputUnit ? 0 : undefined;
  if (difference <= BigInt(0)) return undefined;
  return (Number(difference) / Number(spot)) * 100;
}

/** QuoterV2 eth_call computes a full swap without spending or requiring allowance. */
export async function quoteGraduatedTrade(
  rawInput: LegacyTradeInput,
  options: GraduatedTradeOptions,
): Promise<GraduatedTradeQuote> {
  const input = await validateLegacyTradeWallet(rawInput, options);
  const config = dexConfiguration(input);
  const slippageBps = options.slippageBps ?? 50;
  if (!Number.isInteger(slippageBps) || slippageBps < 0 || slippageBps > 5000)
    return fail("invalid-slippage", "Review the slippage tolerance.");
  options.onStatus?.("quoting");
  const rpc = rpcFor(input.chain, options.fetcher, options.signal);
  const [chain, head] = await Promise.all([
    rpc("eth_chainId"),
    rpc("eth_getBlockByNumber", ["latest", false]),
  ]);
  if (quantity(chain) !== BigInt(input.chainId))
    return fail("wrong-chain", "The data source is on another network.");
  const { number: block, hash: blockHash, timestamp: blockTime } = object(head);
  const blockNumber = quantity(block);
  const timestamp = quantity(blockTime);
  if (
    !hash(blockHash) ||
    timestamp > BigInt(Number.MAX_SAFE_INTEGER - quoteLifetimeSeconds)
  )
    return fail("invalid-data", "The network returned an invalid block.");
  const call = (to: string, data: string) =>
    rpc("eth_call", [{ to, data }, block]);
  const code = (to: string) => rpc("eth_getCode", [to, block]);
  const [
    clone,
    token,
    payment,
    active,
    implementation,
    factoryPayment,
    routerCode,
    quoterCode,
    routerFactory,
    quoterFactory,
    exchangeFactory,
    feeResult,
    tokenDecimals,
    paymentDecimals,
    tokenSymbol,
    paymentSymbol,
    deployers,
  ] = await Promise.all([
    code(input.exchange),
    call(input.exchange, "0xfc0c546a"),
    call(input.exchange, "0x3013ce29"),
    call(input.exchange, "0x68428a1b"),
    call(config.factory, "0x57e08f1e"),
    // BSC's multi-payment factory is validated by the exchange's actual payment below.
    input.chain === "assetchain"
      ? call(config.factory, "0x3013ce29")
      : Promise.resolve(undefined),
    code(config.swapRouter),
    code(config.quoter),
    call(config.swapRouter, "0xc45a0155"),
    call(config.quoter, "0xc45a0155"),
    // pancakeV3Factory() on BSC; uniswapV3Factory() on Asset Chain.
    call(input.exchange, input.chain === "bnb" ? "0xa99dc554" : "0x5b549182"),
    call(input.exchange, "0xdd1b9c4a"),
    call(input.token, "0x313ce567"),
    call(input.paymentToken, "0x313ce567"),
    call(input.token, "0x95d89b41"),
    call(input.paymentToken, "0x95d89b41"),
    // Pancake V3 periphery derives its pool address from the pool deployer.
    input.chain === "bnb"
      ? Promise.all([
          call(config.dexFactory, "0x3119049a"),
          call(config.swapRouter, "0xd5f39488"),
          call(config.quoter, "0xd5f39488"),
        ])
      : Promise.resolve([]),
  ]);
  current(input, options);
  if (
    clone !==
      `0x363d3d373d3d3d363d73${config.implementation.slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3` ||
    decodedAddress(token) !== input.token ||
    decodedAddress(payment) !== input.paymentToken ||
    decodedAddress(implementation) !== config.implementation.toLowerCase() ||
    (factoryPayment !== undefined &&
      decodedAddress(factoryPayment) !== input.paymentToken) ||
    [routerFactory, quoterFactory, exchangeFactory].some(
      (x) => decodedAddress(x) !== config.dexFactory.toLowerCase(),
    ) ||
    new Set(deployers.map(decodedAddress)).size > 1 ||
    [routerCode, quoterCode].some(
      (x) => typeof x !== "string" || !/^0x(?:[\da-f]{2})+$/i.test(x),
    )
  )
    return fail(
      "identity-mismatch",
      "The graduated pool's deployment changed. Review again.",
    );
  if (words(active, 1)[0] !== BigInt(0))
    return fail(
      "curve-active",
      "This token is still trading on its bonding curve.",
    );
  const fee = words(feeResult, 1)[0];
  if (fee <= BigInt(0) || fee >= feeDenominator)
    return fail("invalid-pool", "The pool fee is invalid.");
  const pool = decodedAddress(
    await call(
      config.dexFactory,
      `0x1698ee82${addressWord(input.token)}${addressWord(input.paymentToken)}${word(fee)}`,
    ),
  );
  const [
    poolCode,
    poolFactory,
    token0Data,
    token1Data,
    poolFee,
    slot0,
    liquidity,
  ] = await Promise.all([
    code(pool),
    call(pool, "0xc45a0155"),
    call(pool, "0x0dfe1681"),
    call(pool, "0xd21220a7"),
    call(pool, "0xddca3f43"),
    call(pool, "0x3850c7bd")
      .then((result) => words(result, 7))
      .catch(() => undefined),
    call(pool, "0x1a686502"),
  ]);
  const token0 = decodedAddress(token0Data),
    token1 = decodedAddress(token1Data);
  if (
    typeof poolCode !== "string" ||
    !/^0x(?:[\da-f]{2})+$/i.test(poolCode) ||
    decodedAddress(poolFactory) !== config.dexFactory.toLowerCase() ||
    [token0, token1].sort().join() !==
      [input.token, input.paymentToken].sort().join() ||
    token0 >= token1 ||
    words(poolFee, 1)[0] !== fee
  )
    return fail(
      "identity-mismatch",
      "The selected pool does not match this pair.",
    );
  const [sqrtPrice, , , , , , unlocked] = slot0 ?? [];
  if (
    sqrtPrice === BigInt(0) ||
    unlocked === BigInt(0) ||
    words(liquidity, 1)[0] === BigInt(0)
  )
    return fail("pool-not-ready", "This pool has no active liquidity yet.");
  const td = words(tokenDecimals, 1)[0],
    pd = words(paymentDecimals, 1)[0];
  if (td > BigInt(36) || pd > BigInt(36))
    return fail(
      "invalid-decimals",
      "The token decimals could not be verified.",
    );
  const buy = input.direction === "buy",
    spendDecimals = Number(buy ? pd : td),
    receiveDecimals = Number(buy ? td : pd);
  const spendRaw = bridgeAmountToUnits(input.amount, spendDecimals);
  if (spendRaw === undefined || spendRaw <= BigInt(0) || spendRaw > maxUint)
    return fail("invalid-amount", "Enter a valid amount greater than zero.");
  const spendToken = buy ? input.paymentToken : input.token,
    receiveToken = buy ? input.token : input.paymentToken;
  const [balance, allowance, result] = await Promise.all([
    call(spendToken, `0x70a08231${addressWord(input.account)}`),
    call(
      spendToken,
      `0xdd62ed3e${addressWord(input.account)}${addressWord(config.swapRouter)}`,
    ),
    call(
      config.quoter,
      `0xc6a5026a${addressWord(spendToken)}${addressWord(receiveToken)}${word(spendRaw)}${word(fee)}${word(BigInt(0))}`,
    ),
  ]);
  const [receiveRaw, sqrtPriceAfter] = words(result, 4);
  const available = words(balance, 1)[0],
    permitted = words(allowance, 1)[0];
  if (available < spendRaw)
    return fail(
      "insufficient-balance",
      "Amount exceeds your available balance.",
    );
  if (
    receiveRaw <= BigInt(0) ||
    sqrtPriceAfter <= minSqrtRatio + BigInt(1) ||
    sqrtPriceAfter >= maxSqrtRatio - BigInt(1)
  )
    return fail("invalid-quote", "The pool could not quote this amount.");
  const minimum = (receiveRaw * BigInt(10_000 - slippageBps)) / BigInt(10_000);
  if (minimum <= BigInt(0))
    return fail("invalid-quote", "This amount is too small to trade.");
  const [canonical] = await Promise.all([
    rpc("eth_getBlockByNumber", [block, false]),
    validateLegacyTradeWallet(input, options),
  ]);
  if (
    object(canonical).hash !== blockHash ||
    object(canonical).number !== block
  )
    return fail(
      "invalid-quote",
      "The pool quote block changed. Request a new quote.",
    );
  current(input, options);
  const quote: GraduatedTradeQuote = Object.freeze({
    route: "graduated",
    input,
    intentKey: legacyTradeIntentKey(input) as string,
    router: config.swapRouter.toLowerCase(),
    quoter: config.quoter.toLowerCase(),
    pool,
    token0,
    feeTier: Number(fee),
    slippageBps,
    minReceiveRaw: minimum.toString(),
    minReceiveAmount: bridgeAmountFromUnits(minimum, receiveDecimals),
    deadline: Number(timestamp) + quoteLifetimeSeconds,
    priceImpactPct: directPoolPriceImpact(
      spendRaw,
      receiveRaw,
      fee,
      spendToken === token0,
      unlocked === BigInt(1) ? sqrtPrice : undefined,
      sqrtPriceAfter,
    ),
    amount: bridgeAmountFromUnits(spendRaw, spendDecimals),
    receiveAmount: bridgeAmountFromUnits(receiveRaw, receiveDecimals),
    spendRaw: spendRaw.toString(),
    receiveRaw: receiveRaw.toString(),
    spendDecimals,
    receiveDecimals,
    spendSymbol: symbol(buy ? paymentSymbol : tokenSymbol),
    receiveSymbol: symbol(buy ? tokenSymbol : paymentSymbol),
    spendBalance: bridgeAmountFromUnits(available, spendDecimals),
    allowanceRaw: permitted.toString(),
    approvalRequired: permitted < spendRaw,
    createdAt: Date.now(),
    paymentDecimals: Number(pd),
    blockNumber: blockNumber.toString(),
    factory: config.factory.toLowerCase(),
  });
  issuedQuotes.add(quote);
  return quote;
}

/** Fixed eight-word ISwapRouter tuple: its deadline/minimum are enforced by the router. */
export function encodeGraduatedSwap(quote: GraduatedTradeQuote) {
  const buy = quote.input.direction === "buy";
  return `0x414bf389${addressWord(buy ? quote.input.paymentToken : quote.input.token)}${addressWord(buy ? quote.input.token : quote.input.paymentToken)}${word(BigInt(quote.feeTier))}${addressWord(quote.input.account)}${word(BigInt(quote.deadline))}${word(BigInt(quote.spendRaw))}${word(BigInt(quote.minReceiveRaw))}${word(BigInt(0))}`;
}

function graduatedReceiveChanged(previous: GraduatedTradeQuote, next: bigint) {
  const reviewed = BigInt(previous.receiveRaw);
  const difference = next < reviewed ? reviewed - next : next - reviewed;
  // Re-review moves of one basis point or more in either direction. Even
  // a smaller decrease requires review if it crosses the approved minimum.
  return (
    next < BigInt(previous.minReceiveRaw) ||
    difference * BigInt(10_000) >= reviewed
  );
}

export function graduatedTradeQuoteChanged(
  previous: GraduatedTradeQuote,
  fresh: GraduatedTradeQuote,
) {
  const hadImpactWarning =
    previous.priceImpactPct !== undefined &&
    previous.priceImpactPct >= testnetTradePriceImpactWarningPct;
  const hasImpactWarning =
    fresh.priceImpactPct !== undefined &&
    fresh.priceImpactPct >= testnetTradePriceImpactWarningPct;
  return (
    fresh.intentKey !== previous.intentKey ||
    fresh.factory !== previous.factory ||
    fresh.pool !== previous.pool ||
    fresh.router !== previous.router ||
    fresh.quoter !== previous.quoter ||
    fresh.token0 !== previous.token0 ||
    fresh.feeTier !== previous.feeTier ||
    fresh.slippageBps !== previous.slippageBps ||
    fresh.spendRaw !== previous.spendRaw ||
    fresh.spendDecimals !== previous.spendDecimals ||
    fresh.spendSymbol !== previous.spendSymbol ||
    fresh.receiveDecimals !== previous.receiveDecimals ||
    fresh.receiveSymbol !== previous.receiveSymbol ||
    hasImpactWarning !== hadImpactWarning ||
    graduatedReceiveChanged(previous, BigInt(fresh.receiveRaw))
  );
}

export function graduatedTradeQuoteExpired(
  previous: GraduatedTradeQuote,
  fresh: GraduatedTradeQuote,
) {
  return fresh.deadline - quoteLifetimeSeconds >= previous.deadline;
}

const records = new WeakMap<GraduatedTradeQuote, GraduatedTradeSubmission[]>();
const inFlight = new Set<string>();
const swapTopic =
  "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
const pancakeSwapTopic =
  "0x19b47279256b2a23a1665c810c8d55a1758940ee09377d4f8d26497a3577dc83";
const transferTopic =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

/** Read original receipt authority even after the user changes wallet, chain or mode. */
export async function inspectGraduatedTradeSubmission(
  submission: GraduatedTradeSubmission,
  options: {
    fetcher?: typeof fetch;
    signal?: AbortSignal;
    confirmations?: number;
  } = {},
): Promise<GraduatedTradeInspection> {
  const unknown = (reason: string): GraduatedTradeInspection => ({
    status: "unknown",
    submission,
    reason,
  });
  try {
    const input = submission.context,
      config = dexConfiguration(input, submission.factory);
    if (
      !legacyTradeIntentKey(input) ||
      submission.route !== "graduated" ||
      submission.mode !== "testnet" ||
      !hash(submission.hash) ||
      !address(submission.pool) ||
      !address(submission.token0) ||
      submission.router !== config.swapRouter.toLowerCase() ||
      !["approve", "buy", "sell"].includes(submission.action)
    )
      return unknown("invalid-submission");
    const spendToken =
      input.direction === "buy" ? input.paymentToken : input.token;
    const expectedTo =
      submission.action === "approve" ? spendToken : submission.router;
    if (
      submission.to !== expectedTo ||
      !/^0x[\da-f]+$/i.test(submission.data) ||
      !submission.data.startsWith(
        submission.action === "approve" ? "0x095ea7b3" : "0x414bf389",
      ) ||
      (submission.action !== "approve" && submission.action !== input.direction)
    )
      return unknown("invalid-submission");
    const rpc = rpcFor(input.chain, options.fetcher, options.signal);
    const [chain, receipt] = await Promise.all([
      rpc("eth_chainId"),
      rpc("eth_getTransactionReceipt", [submission.hash]),
    ]);
    if (quantity(chain) !== BigInt(input.chainId))
      return unknown("wrong-chain");
    if (receipt === null)
      return { status: "pending", submission, reason: "not-mined" };
    const r = object(receipt);
    if (
      String(r.transactionHash).toLowerCase() !== submission.hash ||
      String(r.from).toLowerCase() !== input.account ||
      String(r.to).toLowerCase() !== expectedTo ||
      !hash(r.blockHash) ||
      !["0x0", "0x1"].includes(String(r.status))
    )
      return unknown("receipt-mismatch");
    const block = quantity(r.blockNumber),
      confirmations = options.confirmations ?? 2;
    if (
      !Number.isInteger(confirmations) ||
      confirmations < 1 ||
      confirmations > 100
    )
      return unknown("invalid-confirmations");
    const [canonical, txValue, head] = await Promise.all([
      rpc("eth_getBlockByNumber", [r.blockNumber, false]),
      rpc("eth_getTransactionByHash", [submission.hash]),
      rpc("eth_blockNumber"),
    ]);
    const tx = object(txValue);
    let transactionChain: bigint | undefined;
    if (tx.chainId !== undefined) transactionChain = quantity(tx.chainId);
    else if (tx.v !== undefined && quantity(tx.v) >= BigInt(35))
      transactionChain = (quantity(tx.v) - BigInt(35)) / BigInt(2);
    if (
      object(canonical).hash !== r.blockHash ||
      tx.hash !== submission.hash ||
      String(tx.from).toLowerCase() !== input.account ||
      String(tx.to).toLowerCase() !== expectedTo ||
      tx.input !== submission.data ||
      quantity(tx.value) !== BigInt(0) ||
      tx.blockHash !== r.blockHash ||
      quantity(tx.blockNumber) !== block ||
      transactionChain !== BigInt(input.chainId)
    )
      return unknown("transaction-mismatch");
    if (quantity(head) - block + BigInt(1) < BigInt(confirmations))
      return {
        status: "pending",
        submission,
        reason: "awaiting-confirmations",
      };
    if (r.status === "0x0")
      return {
        status: "reverted",
        submission,
        receipt: r,
        reason: "reverted-receipt",
      };
    if (
      submission.action === "approve" &&
      submission.data !==
        `0x095ea7b3${addressWord(submission.router)}${word(BigInt(submission.spendRaw))}`
    )
      return unknown("calldata-mismatch");
    if (submission.action === "approve")
      return { status: "confirmed", submission, receipt: r };
    const tuple = words(`0x${submission.data.slice(10)}`, 8);
    const receiveToken =
      input.direction === "buy" ? input.token : input.paymentToken;
    if (
      decodedAddress(`0x${word(tuple[0])}`) !== spendToken ||
      decodedAddress(`0x${word(tuple[1])}`) !== receiveToken ||
      decodedAddress(`0x${word(tuple[3])}`) !== input.account ||
      tuple[5].toString() !== submission.spendRaw ||
      tuple[6].toString() !== submission.minReceiveRaw ||
      tuple[6] <= BigInt(0) ||
      tuple[7] !== BigInt(0)
    )
      return unknown("calldata-mismatch");
    const call = (to: string, data: string) =>
      rpc("eth_call", [{ to, data }, r.blockNumber]);
    const [
      canonicalPool,
      actualToken0,
      actualToken1,
      poolFactory,
      tokenDecimals,
      paymentDecimals,
    ] = await Promise.all([
      call(
        config.dexFactory,
        `0x1698ee82${addressWord(input.token)}${addressWord(input.paymentToken)}${word(tuple[2])}`,
      ),
      call(submission.pool, "0x0dfe1681"),
      call(submission.pool, "0xd21220a7"),
      call(submission.pool, "0xc45a0155"),
      call(input.token, "0x313ce567"),
      call(input.paymentToken, "0x313ce567"),
    ]);
    const td = words(tokenDecimals, 1)[0],
      pd = words(paymentDecimals, 1)[0];
    if (
      decodedAddress(canonicalPool) !== submission.pool ||
      decodedAddress(actualToken0) !== submission.token0 ||
      [decodedAddress(actualToken0), decodedAddress(actualToken1)]
        .sort()
        .join() !== [input.token, input.paymentToken].sort().join() ||
      decodedAddress(poolFactory) !== config.dexFactory.toLowerCase() ||
      td > BigInt(36) ||
      pd > BigInt(36) ||
      Number(input.direction === "buy" ? pd : td) !==
        submission.spendDecimals ||
      Number(input.direction === "buy" ? td : pd) !== submission.receiveDecimals
    )
      return unknown("pool-identity-mismatch");
    const logs = Array.isArray(r.logs)
      ? r.logs
          .map(object)
          .filter(
            (x) =>
              x.removed !== true &&
              String(x.transactionHash).toLowerCase() === submission.hash,
          )
      : [];
    const swaps = logs.filter(
      (x) =>
        String(x.address).toLowerCase() === submission.pool &&
        Array.isArray(x.topics) &&
        x.topics.length === 3 &&
        x.topics[0] ===
          (input.chain === "bnb" ? pancakeSwapTopic : swapTopic) &&
        String(x.topics[1]).toLowerCase() ===
          `0x${addressWord(submission.router)}` &&
        String(x.topics[2]).toLowerCase() === `0x${addressWord(input.account)}`,
    );
    if (swaps.length !== 1) return unknown("swap-event-unavailable");
    const delta = words(swaps[0].data, input.chain === "bnb" ? 7 : 5)
      .slice(0, 2)
      .map((x) => (x > maxUint >> BigInt(1) ? x - maxUint - BigInt(1) : x));
    const spendIndex = spendToken === submission.token0 ? 0 : 1;
    const spent = delta[spendIndex],
      received = -delta[1 - spendIndex];
    if (
      spent.toString() !== submission.spendRaw ||
      received <= BigInt(0) ||
      received < BigInt(submission.minReceiveRaw)
    )
      return unknown("swap-amount-mismatch");
    const transfers = logs.filter(
      (x) =>
        String(x.address).toLowerCase() === receiveToken &&
        Array.isArray(x.topics) &&
        x.topics.length === 3 &&
        x.topics[0] === transferTopic &&
        String(x.topics[1]).toLowerCase() ===
          `0x${addressWord(submission.pool)}` &&
        String(x.topics[2]).toLowerCase() === `0x${addressWord(input.account)}`,
    );
    if (transfers.length !== 1 || words(transfers[0].data, 1)[0] !== received)
      return unknown("received-transfer-unavailable");
    return {
      status: "confirmed",
      submission,
      receipt: r,
      blockCreatedAt: tradeReceiptTime(object(canonical).timestamp),
      spentAmount: bridgeAmountFromUnits(spent, submission.spendDecimals),
      receivedAmount: bridgeAmountFromUnits(
        received,
        submission.receiveDecimals,
      ),
    };
  } catch (error) {
    if (error instanceof TestnetFactoryProfileMismatchError)
      return unknown("factory-profile-mismatch");
    return unknown(options.signal?.aborted ? "aborted" : "rpc-unavailable");
  }
}

async function submit(
  quote: GraduatedTradeQuote,
  options: GraduatedTradeOptions,
  approval: boolean,
): Promise<GraduatedTradeResult> {
  if (!issuedQuotes.has(quote))
    return fail("invalid-quote", "Request a new pool quote before trading.");
  const key = `${quote.intentKey}:${approval ? "approve" : "swap"}`,
    prior = records.get(quote) ?? [];
  if (
    inFlight.has(key) ||
    prior.some(
      (x) => x.action === (approval ? "approve" : quote.input.direction),
    )
  )
    throw new LegacyTradeError(
      "already-submitted",
      "This request already has a transaction. Check its status.",
      prior,
    );
  inFlight.add(key);
  try {
    const fresh = await quoteGraduatedTrade(quote.input, {
      ...options,
      slippageBps: quote.slippageBps,
    });
    if (graduatedTradeQuoteExpired(quote, fresh))
      return fail("quote-expired", "The pool quote expired. Review again.");
    if (graduatedTradeQuoteChanged(quote, fresh))
      return fail("quote-changed", "The pool or trade changed. Review again.");
    if (approval && !fresh.approvalRequired)
      return {
        status: "not-required",
        action: "approve",
        quote: fresh,
        submissions: [],
      };
    if (!approval && fresh.approvalRequired)
      return fail("approval-required", "Approve this amount before trading.");
    const input = fresh.input,
      to = approval
        ? input.direction === "buy"
          ? input.paymentToken
          : input.token
        : fresh.router;
    const data = approval
      ? `0x095ea7b3${addressWord(fresh.router)}${word(BigInt(fresh.spendRaw))}`
      : encodeGraduatedSwap(quote);
    const rpc = rpcFor(input.chain, options.fetcher, options.signal, !approval);
    const transaction = { from: input.account, to, data, value: "0x0" };
    const [simulated, estimatedGas] = await Promise.all([
      rpc("eth_call", [transaction, "latest"]),
      rpc("eth_estimateGas", [transaction]),
    ]);
    if (approval && simulated !== "0x" && words(simulated, 1)[0] !== BigInt(1))
      return fail("approval-refused", "The token refused this approval.");
    if (!approval && graduatedReceiveChanged(quote, words(simulated, 1)[0]))
      return fail("quote-changed", "The pool price changed. Review again.");
    quantity(estimatedGas);
    await validateLegacyTradeWallet(input, options);
    options.onStatus?.(approval ? "approving" : "submitting");
    current(input, options);
    let result: unknown;
    try {
      result = await options.provider.request({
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
    if (!hash(result))
      return fail(
        "invalid-hash",
        "The wallet did not return a valid transaction hash.",
      );
    const submission: GraduatedTradeSubmission = Object.freeze({
      mode: "testnet",
      route: "graduated",
      action: approval ? "approve" : input.direction,
      hash: result.toLowerCase(),
      factory: fresh.factory,
      context: input,
      to,
      data,
      submittedAt: Date.now(),
      router: fresh.router,
      pool: fresh.pool,
      token0: fresh.token0,
      spendRaw: fresh.spendRaw,
      minReceiveRaw: quote.minReceiveRaw,
      spendDecimals: fresh.spendDecimals,
      receiveDecimals: fresh.receiveDecimals,
    });
    records.set(quote, [...prior, submission]);
    // Submitted authority survives account/chain/mode changes while the prompt was open.
    try {
      options.onSubmitted?.(submission);
    } catch {}
    try {
      options.onStatus?.(approval ? "approval-confirming" : "confirming");
    } catch {}
    let inspection: GraduatedTradeInspection = {
      status: "pending",
      submission,
    };
    const attempts = Math.max(0, Math.min(80, options.receiptAttempts ?? 40));
    for (let index = 0; index < attempts; index++) {
      inspection = await inspectGraduatedTradeSubmission(submission, {
        fetcher: options.fetcher,
      });
      if (inspection.status !== "pending") break;
      if (index + 1 < attempts)
        await (
          options.wait ??
          ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
        )(Math.max(0, Math.min(5_000, options.pollIntervalMs ?? 1500)));
    }
    if (approval && inspection.status === "confirmed") {
      const actual = words(
        await rpcFor(input.chain, options.fetcher)("eth_call", [
          {
            to,
            data: `0xdd62ed3e${addressWord(input.account)}${addressWord(fresh.router)}`,
          },
          "latest",
        ]),
        1,
      )[0];
      if (actual < BigInt(fresh.spendRaw))
        inspection = {
          ...inspection,
          status: "unknown",
          reason: "allowance-not-confirmed",
        };
    }
    return {
      ...inspection,
      action: submission.action,
      quote: fresh,
      submissions: records.get(quote) ?? [submission],
      hash: submission.hash,
    };
  } catch (error) {
    if (error instanceof LegacyTradeError) {
      if (!error.submissions.length)
        error.submissions = records.get(quote) ?? prior;
      throw error;
    }
    throw new LegacyTradeError(
      "trade-unavailable",
      "The pool could not complete the request. Check any submitted transaction before retrying.",
      records.get(quote) ?? prior,
    );
  } finally {
    inFlight.delete(key);
  }
}
export const approveGraduatedTrade = (
  quote: GraduatedTradeQuote,
  options: GraduatedTradeOptions,
) => submit(quote, options, true);
export const executeGraduatedTrade = (
  quote: GraduatedTradeQuote,
  options: GraduatedTradeOptions,
) => submit(quote, options, false);
