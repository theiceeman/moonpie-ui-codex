import type { Token, TokenChain } from "../../constants/types.ts";
import {
  bridgeAmountFromUnits,
  bridgeAmountToUnits,
} from "../bridge-amount.ts";
import { fetchTestnetBackend } from "./backend-fetch.ts";
import {
  requireTestnetIndexerOrigin,
  requireTestnetNetwork,
  TESTNET_MARKETS,
} from "./config.ts";
import { isAddress, isTestnetLaunchHash, object } from "./market-deployment.ts";
import {
  mergeTestnetTradeEvents,
  parseTestnetTradeLocation,
} from "./trade-event-identity.ts";

export type TestnetActivityRecord = Readonly<{
  id: string;
  chain: TokenChain;
  backendTokenId: string;
  hash: string;
  logIndex?: string;
  blockNumber?: string;
  side: "buy" | "sell";
  amountInRaw: string;
  amountOutRaw: string;
  actorAddress: string;
  createdAt: number;
  tokenName: string;
  tokenSymbol: string;
  exchangeAddress?: string;
  indexedToken?: Token;
}>;
export type TestnetActivityPage = Readonly<{
  chain: TokenChain;
  records: readonly TestnetActivityRecord[];
  omitted: number;
  observedAt: string;
  indexStatus?: "pending" | "syncing" | "ready";
}>;
export type TestnetTradeActivity = Readonly<{
  key: string;
  token: Token;
  kind: "trade";
  side: "buy" | "sell";
  payment: string;
  paymentSymbol: string;
  amount: string;
  actorAddress: string;
  createdAt: number;
  transactionHash: string;
  logIndex?: string;
  blockNumber?: string;
}>;
const uuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value) &&
  !/^0{8}-0{4}-0{4}-0{4}-0{12}$/.test(value);
const rawAmount = (value: unknown): value is string =>
  typeof value === "string" &&
  /^(?:0|[1-9]\d{0,77})$/.test(value) &&
  BigInt(value) > BigInt(0) &&
  BigInt(value) < BigInt(2) ** BigInt(256);
const boundedText = (value: unknown, max: number): value is string =>
  typeof value === "string" &&
  value.trim().length > 0 &&
  value.length <= max &&
  !Array.from(value).some(
    (character) =>
      character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
  );

/** A bounded page of actual records, not a ranking, volume estimate or complete trading ledger. */
export function parseTestnetActivityPage(
  value: unknown,
  chain: TokenChain,
  now = Date.now(),
): TestnetActivityPage {
  if (chain !== "assetchain" && chain !== "bnb")
    throw Error("Unsupported activity chain.");
  const envelope = object(value),
    result = object(envelope.result),
    meta = object(result.meta);
  if (
    envelope.error !== false ||
    !Array.isArray(result.data) ||
    result.data.length > 20 ||
    meta.current_page !== 1 ||
    meta.per_page !== 20 ||
    !Number.isSafeInteger(meta.total) ||
    Number(meta.total) < result.data.length ||
    !Number.isSafeInteger(meta.last_page) ||
    Number(meta.last_page) < 1
  )
    throw Error("Activity data is unavailable.");
  const records: TestnetActivityRecord[] = [];
  const seen = new Set<string>();
  let omitted = 0;
  for (const item of result.data) {
    const row = object(item),
      token = object(row.token),
      actor = object(row.user).wallet_address;
    const createdAt =
      typeof row.created_at === "string" ? Date.parse(row.created_at) : NaN;
    const exchange = token.contract_address ?? row.exchange_address;
    const location = parseTestnetTradeLocation(row.log_index, row.block_number);
    if (
      row.chain !== TESTNET_MARKETS[chain].apiChain ||
      !uuid(row.unique_id) ||
      seen.has(row.unique_id) ||
      !uuid(row.token_id) ||
      token.unique_id !== row.token_id ||
      !boundedText(token.name, 100) ||
      !boundedText(token.symbol, 32) ||
      typeof row.transaction_hash !== "string" ||
      !/^0x[\da-f]{64}$/i.test(row.transaction_hash) ||
      /^0x0{64}$/i.test(row.transaction_hash) ||
      !isAddress(actor) ||
      (row.type !== "BUY" && row.type !== "SELL") ||
      !rawAmount(row.amount_in) ||
      !rawAmount(row.amount_out) ||
      !location ||
      !Number.isSafeInteger(createdAt) ||
      createdAt <= 0 ||
      createdAt > now ||
      (exchange !== undefined && !isAddress(exchange))
    ) {
      omitted++;
      continue;
    }
    seen.add(row.unique_id);
    records.push({
      id: row.unique_id,
      chain,
      backendTokenId: row.token_id,
      hash: row.transaction_hash,
      ...location,
      side: row.type === "BUY" ? "buy" : "sell",
      amountInRaw: row.amount_in,
      amountOutRaw: row.amount_out,
      actorAddress: actor.toLowerCase(),
      createdAt,
      tokenName: token.name,
      tokenSymbol: token.symbol,
      exchangeAddress:
        typeof exchange === "string" ? exchange.toLowerCase() : undefined,
    });
  }
  if (result.data.length > 0 && !records.length)
    throw Error("Activity records could not be verified.");
  return {
    chain,
    records: records.sort((a, b) => b.createdAt - a.createdAt),
    omitted,
    observedAt: new Date(now).toISOString(),
  };
}

export async function readTestnetActivityPage(
  chain: TokenChain,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<TestnetActivityPage> {
  if (chain !== "assetchain" && chain !== "bnb")
    throw Error("Unsupported activity chain.");
  const config = requireTestnetNetwork(chain),
    origin = requireTestnetIndexerOrigin();
  const response = await fetchTestnetBackend(
    fetcher,
    `${origin}/api/launchpad/activity?chain=${config.apiChain}&perPage=20`,
    {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([
        AbortSignal.timeout(20_000),
        ...(signal ? [signal] : []),
      ]),
    },
  );
  if (
    !response.ok ||
    Number(response.headers.get("content-length") ?? 0) > 1_048_576
  )
    throw Error("Activity data is unavailable.");
  const body = await response.text();
  if (body.length > 1_048_576) throw Error("Activity response is too large.");
  return parseIndexedActivityPage(JSON.parse(body), chain);
}

function parseIndexedActivityPage(
  value: unknown,
  chain: TokenChain,
): TestnetActivityPage {
  const result = object(object(value).result);
  const index = object(result.index);
  const status = index.status;
  if (
    !Array.isArray(result.data) ||
    result.data.length > 20 ||
    (status !== "pending" && status !== "syncing" && status !== "ready")
  )
    throw Error("Indexed activity is unavailable.");
  const records: TestnetActivityRecord[] = [];
  for (const item of result.data) {
    const row = object(item);
    const location = parseTestnetTradeLocation(row.logIndex, row.blockNumber);
    const createdAt = typeof row.time === "number" ? row.time * 1000 : NaN;
    const precision = (value: unknown): value is number =>
      typeof value === "number" &&
      Number.isSafeInteger(value) &&
      value >= 0 &&
      value <= 36;
    const profile = requireTestnetNetwork(chain);
    if (
      row.chain !== profile.apiChain ||
      row.chainId !== profile.chainId ||
      !uuid(row.backendId) ||
      !isAddress(row.factory) ||
      !isAddress(row.exchangeAddress) ||
      !isAddress(row.tokenAddress) ||
      row.exchangeAddress.toLowerCase() === row.tokenAddress.toLowerCase() ||
      !isAddress(row.paymentToken) ||
      row.paymentToken.toLowerCase() !== profile.payment.toLowerCase() ||
      !isAddress(row.account) ||
      !isTestnetLaunchHash(row.hash) ||
      !boundedText(row.name, 100) ||
      !boundedText(row.symbol, 32) ||
      !precision(row.decimals) ||
      !precision(row.paymentDecimals) ||
      !rawAmount(row.amountIn) ||
      !rawAmount(row.amountOut) ||
      (row.side !== "buy" && row.side !== "sell") ||
      !Number.isSafeInteger(createdAt) ||
      createdAt <= 0 ||
      !location ||
      location.logIndex === undefined
    )
      continue;
    const token: Token = {
      id: `testnet-${row.tokenAddress.toLowerCase()}`,
      chain,
      name: row.name,
      symbol: row.symbol,
      description: "",
      image:
        typeof row.logoUrl === "string" && /^https:\/\//i.test(row.logoUrl)
          ? row.logoUrl
          : "",
      owner: "",
      marketCap: NaN,
      bonded: NaN,
      verified: false,
      contractAddress: row.tokenAddress.toLowerCase(),
      testnet: {
        chainId: profile.chainId,
        backendId: row.backendId,
        factory: row.factory.toLowerCase(),
        exchangeAddress: row.exchangeAddress.toLowerCase(),
        paymentToken: row.paymentToken.toLowerCase(),
        paymentDecimals: row.paymentDecimals,
        decimals: row.decimals,
        paymentSymbol: boundedText(row.paymentSymbol, 64)
          ? row.paymentSymbol
          : "TKN",
        blockNumber: location.blockNumber ?? "0",
      },
    };
    records.push({
      id: `${row.hash}:${location.logIndex}`,
      chain,
      backendTokenId: row.backendId,
      hash: row.hash,
      ...location,
      side: row.side,
      amountInRaw: row.amountIn,
      amountOutRaw: row.amountOut,
      actorAddress: row.account.toLowerCase(),
      createdAt,
      tokenName: row.name,
      tokenSymbol: row.symbol,
      exchangeAddress: token.testnet?.exchangeAddress,
      indexedToken: token,
    });
  }
  return {
    chain,
    records,
    omitted: result.data.length - records.length,
    indexStatus: status,
    observedAt: new Date().toISOString(),
  };
}

/** The catalog binds UUID + chain to an independently verified exchange/ERC20 identity. */
export function projectTestnetActivity(
  records: readonly TestnetActivityRecord[],
  tokens: readonly Token[],
) {
  const verified = new Map(
    tokens.flatMap((token) =>
      token.testnet?.backendId && token.chain
        ? [[`${token.chain}:${token.testnet.backendId}`, token] as const]
        : [],
    ),
  );
  const projected: TestnetTradeActivity[] = [];
  let omitted = 0;
  for (const record of records) {
    const location = parseTestnetTradeLocation(
      record?.logIndex,
      record?.blockNumber,
    );
    if (
      !record ||
      !location ||
      (record.chain !== "assetchain" && record.chain !== "bnb") ||
      (!record.indexedToken && !uuid(record.id)) ||
      !uuid(record.backendTokenId) ||
      !rawAmount(record.amountInRaw) ||
      !rawAmount(record.amountOutRaw) ||
      !isAddress(record.actorAddress) ||
      (record.side !== "buy" && record.side !== "sell") ||
      !Number.isSafeInteger(record.createdAt) ||
      record.createdAt <= 0 ||
      typeof record.hash !== "string" ||
      !/^0x[\da-f]{64}$/i.test(record.hash)
    ) {
      omitted++;
      continue;
    }
    const token =
        record.indexedToken ??
        verified.get(`${record.chain}:${record.backendTokenId}`),
      real = token?.testnet;
    if (
      !token ||
      !real ||
      !token.chain ||
      token.chain !== record.chain ||
      real.chainId !== TESTNET_MARKETS[record.chain].chainId ||
      !isAddress(token.contractAddress) ||
      !isAddress(real.exchangeAddress) ||
      real.paymentToken.toLowerCase() !==
        TESTNET_MARKETS[record.chain].payment.toLowerCase() ||
      (record.exchangeAddress &&
        record.exchangeAddress !== real.exchangeAddress.toLowerCase()) ||
      token.name !== record.tokenName ||
      token.symbol !== record.tokenSymbol ||
      !boundedText(real.paymentSymbol, 64) ||
      !Number.isInteger(real.decimals) ||
      (real.decimals as number) < 0 ||
      (real.decimals as number) > 36 ||
      !Number.isInteger(real.paymentDecimals) ||
      (real.paymentDecimals as number) < 0 ||
      (real.paymentDecimals as number) > 36
    ) {
      omitted++;
      continue;
    }
    const buy = record.side === "buy";
    projected.push({
      key: `${record.chain}:${record.id}`,
      token,
      kind: "trade",
      side: record.side,
      payment: bridgeAmountFromUnits(
        BigInt(buy ? record.amountInRaw : record.amountOutRaw),
        real.paymentDecimals as number,
      ),
      paymentSymbol: real.paymentSymbol,
      amount: bridgeAmountFromUnits(
        BigInt(buy ? record.amountOutRaw : record.amountInRaw),
        real.decimals as number,
      ),
      actorAddress: record.actorAddress,
      createdAt: record.createdAt,
      transactionHash: record.hash,
      ...location,
    });
  }
  return {
    records: projected.sort((a, b) => b.createdAt - a.createdAt),
    omitted,
  };
}

/** A legacy index row must not suppress receipt reads for the protected deployment. */
export function testnetTickerFallbackTokens(
  tokens: readonly Token[],
  indexed: readonly TestnetTradeActivity[],
) {
  const factoryKey = (token: Token) =>
    token.chain && token.testnet
      ? `${token.chain}:${(token.testnet.factory ?? TESTNET_MARKETS[token.chain].factory).toLowerCase()}`
      : undefined;
  const indexedFactories = new Set(
    indexed.map(({ token }) => factoryKey(token)),
  );
  const newest = new Map<string, { token: Token; time: number }>();
  for (const token of tokens) {
    const key = factoryKey(token);
    if (!key || indexedFactories.has(key)) continue;
    const time = Date.parse(token.createdAt ?? "") || 0;
    const prior = newest.get(key);
    if (!prior || time > prior.time) newest.set(key, { token, time });
  }
  return [...newest.values()].map(({ token }) => token);
}

/** Join already verified receipts to the same catalogue identity as the indexed feed. */
export function projectConfirmedTickerActivity(
  token: Token,
  trades: readonly {
    id: string;
    hash: string;
    logIndex?: string;
    blockNumber?: string;
    side: "buy" | "sell";
    paymentRaw: string;
    tokenAmount: string;
    actorAddress: string;
    createdAt: number;
  }[],
  now = Date.now(),
): TestnetTradeActivity[] {
  const chain = token.chain;
  const real = token.testnet;
  if (
    !chain ||
    !real ||
    real.chainId !== TESTNET_MARKETS[chain].chainId ||
    real.paymentToken.toLowerCase() !==
      TESTNET_MARKETS[chain].payment.toLowerCase() ||
    !isAddress(token.contractAddress) ||
    !isAddress(real.exchangeAddress) ||
    !boundedText(real.paymentSymbol, 64) ||
    real.paymentDecimals === undefined ||
    !Number.isInteger(real.paymentDecimals) ||
    real.paymentDecimals < 0 ||
    real.paymentDecimals > 36
  )
    return [];
  const decimals = real.decimals;
  if (
    decimals === undefined ||
    !Number.isInteger(decimals) ||
    decimals < 0 ||
    decimals > 36
  )
    return [];
  const paymentSymbol = real.paymentSymbol;
  const paymentDecimals = real.paymentDecimals;
  return trades.flatMap((trade) => {
    const location = parseTestnetTradeLocation(
      trade.logIndex,
      trade.blockNumber,
    );
    if (
      !/^0x[\da-f]{64}$/i.test(trade.hash) ||
      !location ||
      /^0x0{64}$/i.test(trade.hash) ||
      (trade.side !== "buy" && trade.side !== "sell") ||
      !rawAmount(trade.paymentRaw) ||
      !isAddress(trade.actorAddress) ||
      !Number.isSafeInteger(trade.createdAt) ||
      trade.createdAt <= now - 86_400_000 ||
      trade.createdAt > now
    )
      return [];
    const tokenRaw = bridgeAmountToUnits(trade.tokenAmount, decimals);
    if (tokenRaw === undefined || tokenRaw <= BigInt(0)) return [];
    return [
      {
        key: trade.id,
        token,
        kind: "trade" as const,
        side: trade.side,
        payment: bridgeAmountFromUnits(
          BigInt(trade.paymentRaw),
          paymentDecimals,
        ),
        paymentSymbol,
        amount: bridgeAmountFromUnits(tokenRaw, decimals),
        actorAddress: trade.actorAddress.toLowerCase(),
        createdAt: trade.createdAt,
        transactionHash: trade.hash.toLowerCase(),
        ...location,
      },
    ];
  });
}

/** Prefer a verified receipt over its indexed copy without collapsing other fills. */
export function mergeTestnetTickerActivity(
  indexed: readonly TestnetTradeActivity[],
  confirmed: readonly TestnetTradeActivity[],
) {
  return mergeTestnetTradeEvents(
    [...indexed, ...confirmed],
    (row) => `${row.token.chain}:${row.transactionHash.toLowerCase()}`,
    (row) =>
      `${row.token.chain}:${row.token.contractAddress?.toLowerCase()}:${row.transactionHash.toLowerCase()}`,
  )
    .map(([key, row]) => ({ ...row, key }))
    .sort((a, b) => b.createdAt - a.createdAt || a.key.localeCompare(b.key))
    .slice(0, 20);
}
