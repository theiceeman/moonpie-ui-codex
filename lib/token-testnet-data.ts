import type { Token } from "../constants/types.ts";
import {
  type IndexedTokenChartObservation,
  tokenSupplyValuation,
} from "./token-chart-observations.ts";
import type { TokenDetailLink } from "./token-detail-data.ts";

export type TokenReadResource<T> =
  | { status: "ready"; data: T }
  | { status: "unavailable" };
export type TestnetTokenDetailData = {
  backendId?: string;
  factory?: string;
  chainId: 42421 | 97;
  tokenAddress: string;
  exchangeAddress: string;
  decimals: number;
  paymentDecimals: number;
  paymentSymbol: string;
  totalSupply: string;
  image?: string;
  socials: readonly TokenDetailLink[];
  priceUsd?: number;
  marketCapUsd?: number;
  fdvUsd?: number;
  circulatingSupply?: string;
  curveTokenBalance?: string;
  liquidityUsd?: number;
  curveTargetUsd?: number;
  curveFundingUsd?: number;
  bonded?: boolean;
  indexed?: {
    observedAt: number;
    priceChange24hPercent?: number;
    volume24hUsd?: number;
    allTimePriceHigh?: { priceUsd: number; createdAt: number };
    allTimeValuationHigh?: number;
    transactionCount?: number;
    holderCount?: number;
  };
  history: TokenReadResource<readonly IndexedTokenChartObservation[]>;
  holders: TokenReadResource<
    readonly {
      address: string;
      quantity: string;
      percentage: number;
      creator?: true;
      role: "wallet" | "curve" | "pool";
    }[]
  >;
  trades: TokenReadResource<
    readonly {
      id: string;
      hash: string;
      logIndex?: string;
      blockNumber?: string;
      side: "buy" | "sell";
      tokenAmount: string;
      paymentRaw: string;
      paymentUsdExact?: string;
      actorAddress: string;
      createdAt: number;
    }[]
  >;
  comments: TokenReadResource<
    readonly {
      id: string;
      author: string;
      message: string;
      createdAt: number;
    }[]
  >;
};

const address = (v: unknown): v is string =>
  typeof v === "string" && /^0x[\da-f]{40}$/i.test(v);
const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
const time = (v: unknown) => {
  const n = typeof v === "string" ? Date.parse(v) : NaN;
  return Number.isSafeInteger(n) && n > 0 && n <= Date.now() ? n : undefined;
};
/** Scope every MoonTalk row to the requested indexed backend identity. */
export function parseTestnetTokenComments(
  value: unknown,
  id: string,
): TestnetTokenDetailData["comments"] {
  const envelope = object(value);
  if (
    envelope.error !== false ||
    !Array.isArray(envelope.result) ||
    envelope.result.length > 2_000
  )
    return { status: "unavailable" };
  try {
    const data = envelope.result.map((value: unknown) => {
      const row = object(value);
      const createdAt = time(row.created_at),
        author = object(row.user).wallet_address;
      if (
        row.token_id !== id ||
        typeof row.unique_id !== "string" ||
        !address(author) ||
        typeof row.message !== "string" ||
        !row.message.trim() ||
        row.message.length > 5_000 ||
        !createdAt
      )
        throw Error();
      return { id: row.unique_id, author, message: row.message, createdAt };
    });
    return { status: "ready", data };
  } catch {
    return { status: "unavailable" };
  }
}

export function matchesTestnetTokenDetail(
  token: Token,
  data: TestnetTokenDetailData,
) {
  return Boolean(
    token.testnet &&
      data.factory?.toLowerCase() === token.testnet.factory?.toLowerCase() &&
      data.chainId === token.testnet.chainId &&
      data.exchangeAddress.toLowerCase() ===
        token.testnet.exchangeAddress.toLowerCase() &&
      data.tokenAddress.toLowerCase() === token.contractAddress?.toLowerCase(),
  );
}

/** A peak of retained observations is not proof of lifetime coverage or historical market cap. */
export function observedTestnetPriceHigh(
  history: readonly { createdAt: number; priceUsd: number }[] | undefined,
  now = Date.now(),
) {
  let highest: { priceUsd: number; createdAt: number } | undefined;
  for (const point of history ?? []) {
    if (
      !Number.isSafeInteger(point.createdAt) ||
      point.createdAt <= 0 ||
      point.createdAt > now ||
      !Number.isFinite(point.priceUsd) ||
      point.priceUsd <= 0
    )
      continue;
    if (!highest || point.priceUsd > highest.priceUsd)
      highest = { priceUsd: point.priceUsd, createdAt: point.createdAt };
  }
  return highest;
}

/** Public metrics come from the same indexed token and its recorded observations. */
export function testnetIndexedTokenStatistics(
  token: Token,
  detail?: TestnetTokenDetailData,
  now = Date.now(),
) {
  if (!token.testnet) return;
  const data =
    detail && matchesTestnetTokenDetail(token, detail) ? detail : undefined;
  const indexed = data?.indexed;
  const history =
    data?.history.status === "ready"
      ? data.history.data
      : token.testnet.history?.status === "ready"
        ? token.testnet.history.data
        : undefined;
  const priceUsd = data?.priceUsd ?? token.testnet.priceUsd;
  const totalSupply = data?.totalSupply;
  const allTimePriceHigh = indexed?.allTimePriceHigh;
  const knownPriceHigh = observedTestnetPriceHigh(history, now);
  const change =
    indexed?.priceChange24hPercent ?? token.testnet.priceChange24hPercent;
  const wallets =
    data?.holders.status === "ready"
      ? data.holders.data.filter((row) => row.role === "wallet")
      : undefined;
  const knownTop10WalletsPercent = wallets?.length
    ? wallets
        .slice()
        .sort((a, b) => b.percentage - a.percentage)
        .slice(0, 10)
        .reduce((sum, row) => sum + row.percentage, 0)
    : undefined;
  const tradeCount =
    data?.trades.status === "ready"
      ? new Set(data.trades.data.map((trade) => trade.hash.toLowerCase())).size
      : undefined;
  const targetUsd = data?.curveTargetUsd ?? token.testnet.curveTargetUsd;
  const fundingUsd = data?.curveFundingUsd ?? token.testnet.curveFundingUsd;
  const funded =
    targetUsd !== undefined && targetUsd > 0 && fundingUsd !== undefined;
  return {
    priceUsd,
    valuationUsd:
      data?.fdvUsd ??
      tokenSupplyValuation(priceUsd, totalSupply) ??
      token.testnet.valuationUsd,
    marketCapUsd: data?.marketCapUsd ?? token.testnet.circulatingMarketCapUsd,
    circulatingSupply: data?.circulatingSupply,
    curveTokenBalance: data?.curveTokenBalance,
    curve: {
      graduated: data?.bonded ?? (token.bonded === 100 ? true : undefined),
      targetUsd,
      fundingUsd,
      fundingProgress: funded ? (fundingUsd / targetUsd) * 100 : undefined,
      fundingTargetReached: funded ? fundingUsd >= targetUsd : undefined,
    },
    allTimePriceHigh,
    allTimeValuationHigh:
      indexed?.allTimeValuationHigh ??
      token.testnet.allTimeValuationHighUsd ??
      tokenSupplyValuation(allTimePriceHigh?.priceUsd, totalSupply),
    knownPriceHigh,
    knownValuationHigh: tokenSupplyValuation(
      knownPriceHigh?.priceUsd,
      totalSupply,
    ),
    movement:
      change !== undefined && Number.isFinite(change)
        ? { change, period: "24h" as const }
        : undefined,
    volume24hUsd: indexed?.volume24hUsd ?? token.testnet.volume24hUsd,
    transactionCount:
      indexed?.transactionCount ??
      token.testnet.transactionCount ??
      (tradeCount || undefined),
    transactionCountComplete:
      indexed?.transactionCount !== undefined ||
      token.testnet.transactionCount !== undefined,
    holderCount: indexed?.holderCount ?? (wallets?.length || undefined),
    knownTop10WalletsPercent:
      knownTop10WalletsPercent !== undefined &&
      knownTop10WalletsPercent <= 100.000001
        ? Math.min(100, knownTop10WalletsPercent)
        : undefined,
  };
}

/** Distribution coverage is limited to the backend response, not a full transfer index. */
export function testnetHolderSnapshot(
  data: TestnetTokenDetailData | undefined,
) {
  if (data?.holders.status !== "ready") return;
  const nodes = data.holders.data;
  const walletCount = nodes.filter((node) => node.role === "wallet").length;
  return {
    source: "testnet" as const,
    totalSupply: data.totalSupply,
    decimals: data.decimals,
    nodes,
    transfers: [],
    totalWalletCount: walletCount,
    coverage: {
      knownWalletCount: walletCount,
      totalWalletCount: walletCount,
      knownSupplyPercent: nodes.reduce((sum, node) => sum + node.percentage, 0),
      complete: false,
    },
    transferCoverage: {
      complete: false,
      retainedObservedCount: 0,
      observedCount: 0,
    },
  };
}
