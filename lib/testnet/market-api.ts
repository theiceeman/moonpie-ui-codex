import type { Token, TokenChain } from "../../constants/types.ts";
import { fetchTestnetBackend } from "./backend-fetch.ts";
import {
  LEGACY_TESTNET_CONTRACT_VERSION,
  requireTestnetFactoryProfile,
  requireTestnetIndexerOrigin,
  TESTNET_MARKETS,
} from "./config.ts";
import { isAddress, isTestnetLaunchHash, object } from "./market-deployment.ts";

export {
  requireTestnetApiOrigin,
  requireTestnetNetwork,
  TESTNET_API_ORIGIN,
  TESTNET_MARKETS,
} from "./config.ts";
export { isAddress, object } from "./market-deployment.ts";

type LaunchBuy = NonNullable<NonNullable<Token["testnet"]>["launchBuy"]>;
export type MarketRecord = {
  backendId?: string;
  factory?: string;
  launchHash?: string;
  launchBuy?: LaunchBuy;
  chain: TokenChain;
  chainId: 42421 | 97;
  name: string;
  symbol: string;
  image: string;
  description: string;
  owner: string;
  tokenAddress: string;
  exchangeAddress: string;
  paymentToken: string;
  paymentSymbol?: string;
  paymentDecimals?: number;
  decimals: number;
  blockNumber: string;
  marketCap: number | null;
  valuationUsd?: number;
  bonded: number | null;
  verified: boolean;
  createdAt?: string;
  priceUsd?: number;
  liquidityUsd?: number;
  curveTargetUsd?: number;
  curveFundingUsd?: number;
  history?: NonNullable<Token["testnet"]>["history"];
  volume24hUsd?: number;
  priceChange24hPercent?: number;
  allTimeValuationHighUsd?: number;
  transactionCount?: number;
  creatorName?: string;
  creatorImage?: string;
};
export type MarketPage = {
  chain: TokenChain;
  indexStatus: "pending" | "syncing" | "ready";
  page: number;
  lastPage: number;
  /** Total rows reported by the indexer. */
  total: number;
  records: MarketRecord[];
  omitted: number;
  observedAt: string;
};
function amount(value: unknown) {
  if (
    typeof value !== "number" &&
    (typeof value !== "string" || !/^\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(value))
  )
    return;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined;
}
function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
export function parseBackendToken(
  value: unknown,
  chain: TokenChain,
  allowUnmappedVersion = false,
) {
  const row = object(value),
    config = TESTNET_MARKETS[chain];
  if (
    row.chain !== config.apiChain ||
    (!allowUnmappedVersion &&
      row.contract_version !== LEGACY_TESTNET_CONTRACT_VERSION) ||
    !isAddress(row.contract_address)
  )
    throw Error("The token does not match the selected testnet.");
  const backendId = text(row.unique_id, 100);
  if (!/^[a-zA-Z0-9-]{1,100}$/.test(backendId))
    throw Error("Invalid token identity.");
  const stats = object(object(row.stats).marketStats),
    curve = object(object(row.stats).curveStats);
  const target = amount(curve.targetLiquidity),
    current = amount(curve.currentLiquidity);
  const image = text(row.logo_url, 2048);
  const creatorAddress =
    object(row.creator).wallet_address ?? row.wallet_address;
  const created =
    typeof row.created_at === "string" ? Date.parse(row.created_at) : NaN;
  return {
    backendId,
    chain,
    chainId: config.chainId,
    exchangeAddress: row.contract_address.toLowerCase(),
    name: text(row.name, 100),
    symbol: text(row.symbol, 32),
    description: text(row.description, 5000),
    image: /^https:\/\//i.test(image) ? image : "",
    owner: isAddress(creatorAddress) ? creatorAddress.toLowerCase() : "",
    marketCap:
      amount(stats.marketcapInUsd) ?? amount(row.marketcap_in_usd) ?? null,
    bonded:
      row.is_bonded === true
        ? 100
        : target && current !== undefined
          ? Math.min(100, (current / target) * 100)
          : null,
    verified: row.is_verified === true,
    createdAt: Number.isFinite(created)
      ? new Date(created).toISOString()
      : undefined,
    priceUsd: amount(stats.priceInUsd),
    liquidityUsd: amount(stats.liquidityInUsd),
    curveTargetUsd: target,
    curveFundingUsd: current,
  };
}
export function projectMarketToken(row: MarketRecord): Token {
  return {
    id: `testnet-${row.factory ? row.tokenAddress : (row.backendId ?? row.tokenAddress)}`,
    chain: row.chain,
    name: row.name,
    symbol: row.symbol,
    image: row.image,
    description: row.description,
    owner: row.owner,
    contractAddress: row.tokenAddress,
    marketCap: row.valuationUsd ?? NaN,
    bonded: row.bonded ?? NaN,
    verified: row.verified,
    createdAt: row.createdAt,
    testnet: {
      chainId: row.chainId,
      backendId: row.backendId,
      factory: row.factory,
      launchHash: row.launchHash,
      launchBuy: row.launchBuy,
      exchangeAddress: row.exchangeAddress,
      paymentToken: row.paymentToken,
      paymentSymbol: row.paymentSymbol,
      paymentDecimals: row.paymentDecimals,
      decimals: row.decimals,
      blockNumber: row.blockNumber,
      priceUsd: row.priceUsd,
      valuationUsd: row.valuationUsd,
      circulatingMarketCapUsd: row.marketCap ?? undefined,
      liquidityUsd: row.liquidityUsd,
      curveTargetUsd: row.curveTargetUsd,
      curveFundingUsd: row.curveFundingUsd,
      history: row.history,
      volume24hUsd: row.volume24hUsd,
      priceChange24hPercent: row.priceChange24hPercent,
      allTimeValuationHighUsd: row.allTimeValuationHighUsd,
      transactionCount: row.transactionCount,
      creatorName: row.creatorName,
      creatorImage: row.creatorImage,
    },
  };
}

const blockHeight = (value: unknown): string | undefined => {
  if (typeof value === "number" && !Number.isSafeInteger(value)) return;
  if (typeof value !== "string" && typeof value !== "number") return;
  const height = String(value);
  return /^\d{1,20}$/.test(height) ? BigInt(height).toString() : undefined;
};

const decimalPrecision = (value: unknown): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 36;

const httpsImage = (value: unknown) => {
  const url = text(value, 2048);
  return /^https:\/\//i.test(url) ? url : "";
};

function indexStatus(value: unknown): MarketPage["indexStatus"] {
  if (value === "pending" || value === "syncing" || value === "ready")
    return value;
  throw Error("The indexed market status is invalid.");
}

export function parseIndexedMarketRecord(
  value: unknown,
  chain: TokenChain,
): MarketRecord {
  const row = object(value);
  const config = TESTNET_MARKETS[chain];
  const backendId = text(row.backendId, 100);
  const name = text(row.name, 100);
  const symbol = text(row.symbol, 32);
  const paymentSymbol = text(row.paymentSymbol, 64);
  const launchBlock = blockHeight(row.launchBlockNumber);
  const created =
    typeof row.createdAt === "string" ? Date.parse(row.createdAt) : NaN;
  if (
    row.chain !== config.apiChain ||
    row.chainId !== config.chainId ||
    !/^[a-zA-Z0-9-]{1,100}$/.test(backendId) ||
    !name ||
    !symbol ||
    !isAddress(row.tokenAddress) ||
    !isAddress(row.exchangeAddress) ||
    row.tokenAddress.toLowerCase() === row.exchangeAddress.toLowerCase() ||
    !isAddress(row.factory) ||
    !isAddress(row.paymentToken) ||
    !decimalPrecision(row.decimals) ||
    !decimalPrecision(row.paymentDecimals) ||
    !isTestnetLaunchHash(row.launchTransactionHash) ||
    !launchBlock ||
    !Number.isFinite(created)
  )
    throw Error("The indexed market identity is invalid.");

  const factory = row.factory.toLowerCase();
  const profile = requireTestnetFactoryProfile(chain, factory);
  const paymentToken = row.paymentToken.toLowerCase();
  if (paymentToken !== profile.payment.toLowerCase())
    throw Error("The indexed payment asset does not match the factory.");

  const indexed = object(row.indexed);
  indexStatus(indexed.status);
  const throughBlock = blockHeight(indexed.throughBlock);
  // A launch can be saved before the indexer bookmark reaches its block.
  const blockNumber =
    throughBlock && BigInt(throughBlock) >= BigInt(launchBlock)
      ? throughBlock
      : launchBlock;
  const target = amount(row.curveTargetUsd);
  const funding = amount(row.curveFundingUsd);
  const circulatingCap = amount(row.marketCapUsd);
  const fdv = amount(row.fdvUsd);
  const points = new Map<number, number>();
  if (Array.isArray(row.sparkline) && row.sparkline.length <= 24) {
    for (const raw of row.sparkline) {
      const point = object(raw);
      const time = typeof point.time === "number" ? point.time * 1_000 : NaN;
      const price = amount(point.priceUsd);
      if (Number.isSafeInteger(time) && time >= created && price && price > 0)
        points.set(time, price);
    }
  }
  const history = [...points.entries()]
    .sort(([left], [right]) => left - right)
    .map(([createdAt, priceUsd]) => ({
      id: String(createdAt),
      createdAt,
      priceUsd,
    }));
  const change = indexed.priceChange24hPercent;
  const transactionCount = amount(indexed.transactionCount);
  return {
    backendId,
    factory,
    launchHash: row.launchTransactionHash.toLowerCase(),
    chain,
    chainId: config.chainId,
    tokenAddress: row.tokenAddress.toLowerCase(),
    exchangeAddress: row.exchangeAddress.toLowerCase(),
    paymentToken,
    paymentSymbol: paymentSymbol || undefined,
    paymentDecimals: row.paymentDecimals,
    decimals: row.decimals,
    name,
    symbol,
    image: httpsImage(row.logoUrl),
    description: text(row.description, 5000),
    owner: isAddress(row.creatorAddress)
      ? row.creatorAddress.toLowerCase()
      : "",
    creatorName: text(row.creatorName, 100) || undefined,
    creatorImage: httpsImage(row.creatorImage) || undefined,
    createdAt: new Date(created).toISOString(),
    blockNumber,
    priceUsd: amount(row.priceUsd),
    marketCap: circulatingCap ?? null,
    valuationUsd: fdv ?? circulatingCap,
    bonded:
      row.bonded === true
        ? 100
        : target && funding !== undefined
          ? Math.min(100, (funding / target) * 100)
          : null,
    verified: row.verified === true,
    liquidityUsd: amount(row.liquidityUsd),
    curveTargetUsd: target,
    curveFundingUsd: funding,
    history: history.length
      ? { status: "ready", data: history }
      : { status: "unavailable" },
    volume24hUsd: amount(indexed.volume24hUsd),
    priceChange24hPercent:
      typeof change === "number" && Number.isFinite(change)
        ? change
        : undefined,
    allTimeValuationHighUsd:
      fdv === undefined
        ? amount(indexed.allTimeMarketCapHighUsd)
        : amount(indexed.allTimeFdvHighUsd),
    transactionCount: Number.isSafeInteger(transactionCount)
      ? transactionCount
      : undefined,
  };
}

type Fetcher = typeof fetch;
const cataloguePageSize = 50;

/** The indexer provides the market identity and all public statistics. */
export async function readTestnetMarketPage(
  chain: TokenChain,
  page: number,
  signal?: AbortSignal,
  fetcher: Fetcher = fetch,
): Promise<MarketPage> {
  if (
    !Object.hasOwn(TESTNET_MARKETS, chain) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 50
  )
    throw Error("Invalid token page.");
  const query = new URLSearchParams({
    chain: TESTNET_MARKETS[chain].apiChain,
    page: String(page),
    perPage: String(cataloguePageSize),
  });
  const response = await fetchTestnetBackend(
    fetcher,
    `${requireTestnetIndexerOrigin()}/api/launchpad/markets?${query}`,
    {
      signal: AbortSignal.any([
        ...(signal ? [signal] : []),
        AbortSignal.timeout(15_000),
      ]),
      cache: "no-store",
      redirect: "error",
    },
  );
  if (!response.ok) throw Error("The testnet indexer could not be reached.");
  const envelope = object(await response.json());
  const result = object(envelope.result);
  const meta = object(result.meta);
  if (
    (envelope.error !== undefined && envelope.error !== false) ||
    !Array.isArray(result.data) ||
    result.data.length > cataloguePageSize ||
    meta.currentPage !== page ||
    meta.perPage !== cataloguePageSize ||
    typeof meta.total !== "number" ||
    !Number.isSafeInteger(meta.total) ||
    meta.total < 0 ||
    typeof meta.lastPage !== "number" ||
    !Number.isSafeInteger(meta.lastPage) ||
    meta.lastPage < 1 ||
    meta.lastPage > 50 ||
    meta.lastPage < page
  )
    throw Error("The testnet indexer returned an invalid market page.");
  const records = new Map<string, MarketRecord>();
  for (const value of result.data) {
    try {
      const record = parseIndexedMarketRecord(value, chain);
      if (!records.has(record.tokenAddress))
        records.set(record.tokenAddress, record);
    } catch {
      // A malformed market should not hide other indexed tokens.
    }
  }
  if (result.data.length > 0 && records.size === 0)
    throw Error("No indexed markets matched the selected testnet.");
  return {
    chain,
    indexStatus: indexStatus(object(result.index).status),
    page,
    lastPage: meta.lastPage,
    total: meta.total,
    records: [...records.values()],
    omitted: result.data.length - records.size,
    observedAt: new Date().toISOString(),
  };
}
