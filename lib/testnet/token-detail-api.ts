import type { TokenChain } from "../../constants/types.ts";
import { bridgeAmountFromUnits } from "../bridge-amount.ts";
import {
  parseTestnetTokenComments,
  type TestnetTokenDetailData,
  type TokenReadResource,
} from "../token-testnet-data.ts";
import { fetchTestnetBackend } from "./backend-fetch.ts";
import {
  requireTestnetApiOrigin,
  requireTestnetIndexerOrigin,
  TESTNET_MARKETS,
} from "./config.ts";
import { type MarketRecord, parseIndexedMarketRecord } from "./market-api.ts";
import { isAddress, object } from "./market-deployment.ts";

export class IndexedTokenNotFound extends Error {}
type Result = TestnetTokenDetailData & { market: MarketRecord };
const unavailable = { status: "unavailable" } as const;
const ready = <T>(data: T): TokenReadResource<T> => ({ status: "ready", data });
const uint = (value: unknown) =>
  typeof value === "string" && /^\d{1,78}$/.test(value) ? value : undefined;
const decimal = (value: unknown) =>
  typeof value === "string" && /^\d{1,80}(?:\.\d{1,72})?$/.test(value)
    ? value
    : undefined;
const decimalQuantity = (value: unknown) =>
  decimal(value) ??
  (typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value.toLocaleString("en-US", {
        useGrouping: false,
        maximumFractionDigits: 20,
      })
    : undefined);
const numeric = (value: unknown, signed = false) => {
  if (typeof value !== "number" && !decimal(value)) return;
  const result = Number(value);
  if (Number.isFinite(result) && (signed || result >= 0)) return result;
};
const count = (value: unknown) => {
  const parsed = numeric(value);
  if (Number.isSafeInteger(parsed)) return parsed;
};
const time = (value: unknown) => {
  const parsed =
    typeof value === "string" ? Date.parse(value) : Number(value) * 1000;
  if (Number.isSafeInteger(parsed) && parsed > 0) return parsed;
};
function rows<T>(raw: unknown, max: number, project: (item: unknown) => T) {
  if (!Array.isArray(raw) || raw.length > max) return unavailable;
  try {
    return ready(raw.map(project));
  } catch {
    return unavailable;
  }
}

function projectDetail(
  raw: unknown,
  chain: TokenChain,
  address: string,
  factory?: string,
): Result {
  const row = object(raw);
  const market = parseIndexedMarketRecord(row, chain);
  const supply = decimal(row.totalSupply);
  if (
    market.tokenAddress !== address ||
    (factory && row.factory !== factory) ||
    !supply ||
    market.paymentDecimals === undefined
  ) {
    throw Error("Indexed token identity mismatch.");
  }
  const coverage = object(row.indexed);
  const observedAt = time(coverage.observedAt);
  const high = numeric(coverage.allTimePriceHighUsd);
  const highAt = time(coverage.allTimePriceHighAt);
  const history = rows(row.history, 10_000, (value) => {
    const point = object(value);
    const createdAt = time(point.time);
    const priceUsd = numeric(point.priceUsd);
    if (!createdAt || !priceUsd) throw Error();
    return {
      id: typeof point.id === "string" ? point.id : `indexed:${createdAt}`,
      createdAt,
      priceUsd,
      paymentPrice: numeric(point.paymentPrice),
      fdvUsd: numeric(point.fdvUsd),
    };
  });
  const trades = rows(row.trades, 2_000, (value) => {
    const trade = object(value);
    const logIndex = count(trade.logIndex);
    const blockNumber = count(trade.blockNumber);
    const createdAt = time(trade.time);
    const hash = trade.hash;
    const buy = trade.side === "buy";
    const tokenRaw = uint(buy ? trade.amountOut : trade.amountIn);
    const paymentRaw = uint(buy ? trade.amountIn : trade.amountOut);
    if (
      typeof hash !== "string" ||
      !/^0x[\da-f]{64}$/i.test(hash) ||
      !isAddress(trade.account) ||
      (trade.side !== "buy" && trade.side !== "sell") ||
      logIndex === undefined ||
      blockNumber === undefined ||
      !createdAt ||
      !tokenRaw ||
      !paymentRaw
    )
      throw Error();
    return {
      id: `${hash}:${logIndex}`,
      hash,
      logIndex: String(logIndex),
      blockNumber: String(blockNumber),
      side: buy ? ("buy" as const) : ("sell" as const),
      tokenAmount: bridgeAmountFromUnits(BigInt(tokenRaw), market.decimals),
      paymentRaw,
      paymentUsdExact: decimalQuantity(trade.paymentUsd),
      actorAddress: trade.account.toLowerCase(),
      createdAt,
    };
  });
  const holders =
    object(coverage.coverage).holders === "complete"
      ? rows(row.holders, 2_000, (value) => {
          const holder = object(value);
          const rawBalance = uint(holder.balance);
          const quantity = rawBalance
            ? bridgeAmountFromUnits(BigInt(rawBalance), market.decimals)
            : undefined;
          const percentage =
            quantity && Number(supply) > 0
              ? (100 * Number(quantity)) / Number(supply)
              : undefined;
          if (
            !isAddress(holder.address) ||
            !quantity ||
            percentage === undefined ||
            percentage > 100
          )
            throw Error();
          const holderAddress = holder.address.toLowerCase();
          return {
            address: holderAddress,
            quantity,
            percentage,
            creator:
              holderAddress === market.owner ? (true as const) : undefined,
            role:
              holderAddress === market.exchangeAddress
                ? ("curve" as const)
                : ("wallet" as const),
          };
        })
      : unavailable;
  let links = row.socialLinks;
  if (typeof links === "string") {
    try {
      links = JSON.parse(links);
    } catch {
      links = {};
    }
  }
  const socials: TestnetTokenDetailData["socials"][number][] = [];
  for (const [kind, label] of [
    ["website", "Website"],
    ["x", "X"],
    ["telegram", "Telegram"],
    ["discord", "Discord"],
  ] as const) {
    const values = object(links);
    const candidate =
      kind === "x" ? (values.twitter ?? values.x) : values[kind];
    if (typeof candidate !== "string") continue;
    try {
      const url = new URL(candidate);
      if (url.protocol === "https:" && !url.username && !url.password)
        socials.push({ kind, label, href: url.href });
    } catch {
      // Ignore malformed links supplied as token metadata.
    }
  }
  return {
    market,
    backendId: market.backendId,
    factory: market.factory,
    chainId: market.chainId,
    tokenAddress: market.tokenAddress,
    exchangeAddress: market.exchangeAddress,
    decimals: market.decimals,
    paymentDecimals: market.paymentDecimals,
    paymentSymbol: market.paymentSymbol ?? "TKN",
    totalSupply: supply,
    image: market.image || undefined,
    socials,
    priceUsd: numeric(row.priceUsd),
    marketCapUsd: numeric(row.marketCapUsd),
    fdvUsd: numeric(row.fdvUsd),
    circulatingSupply: decimalQuantity(row.circulatingSupply),
    curveTokenBalance: decimalQuantity(row.curveTokenBalance),
    liquidityUsd: numeric(row.liquidityUsd),
    curveTargetUsd: numeric(row.curveTargetUsd),
    curveFundingUsd: numeric(row.curveFundingUsd),
    bonded: typeof row.bonded === "boolean" ? row.bonded : undefined,
    indexed:
      observedAt === undefined
        ? undefined
        : {
            observedAt,
            priceChange24hPercent: numeric(
              coverage.priceChange24hPercent,
              true,
            ),
            volume24hUsd: numeric(coverage.volume24hUsd),
            allTimePriceHigh:
              high !== undefined && highAt !== undefined
                ? { priceUsd: high, createdAt: highAt }
                : undefined,
            allTimeValuationHigh: numeric(coverage.allTimeFdvHighUsd),
            transactionCount: count(coverage.transactionCount),
            holderCount: count(coverage.holderCount),
          },
    history,
    trades,
    holders,
    comments: unavailable,
  };
}

/** Public market display has one authority: the persisted Launchpad index. */
export async function readTestnetTokenDetail(
  chain: TokenChain,
  address: string,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
  factory?: string,
): Promise<Result> {
  if (!isAddress(address) || (factory !== undefined && !isAddress(factory)))
    throw Error("Invalid token identity.");
  const normalizedAddress = address.toLowerCase();
  const origin = requireTestnetIndexerOrigin();
  const options: RequestInit = {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([
      AbortSignal.timeout(8_000),
      ...(signal ? [signal] : []),
    ]),
  };
  const query = `?chain=${TESTNET_MARKETS[chain].apiChain}`;
  const response = await fetchTestnetBackend(
    fetcher,
    `${origin}/api/launchpad/markets/${normalizedAddress}${query}`,
    options,
  );
  if (response.status === 404) {
    const body = object(await response.json().catch(() => undefined));
    if (body.error === "LAUNCHPAD_MARKET_NOT_INDEXED")
      throw new IndexedTokenNotFound();
  }
  if (!response.ok) throw Error("Indexed token details are unavailable.");
  const detail = projectDetail(
    object(await response.json()).result,
    chain,
    normalizedAddress,
    factory?.toLowerCase(),
  );
  // MoonTalk is application data and retains its own resource; it cannot block indexed stats.
  const id = detail.backendId;
  if (id && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) {
    try {
      const comments = await fetchTestnetBackend(
        fetcher,
        `${requireTestnetApiOrigin()}/api/token/comments/${id}${query}`,
        {
          ...options,
          signal: AbortSignal.any([
            options.signal as AbortSignal,
            AbortSignal.timeout(1_500),
          ]),
        },
      );
      if (comments.ok)
        detail.comments = parseTestnetTokenComments(await comments.json(), id);
    } catch {
      // An independent MoonTalk outage does not clear the market snapshot.
    }
  }
  return detail;
}

export async function readTestnetTokenHistory(
  chain: TokenChain,
  address: string,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
  factory?: string,
) {
  const {
    backendId,
    chainId,
    exchangeAddress,
    factory: sourceFactory,
    history,
  } = await readTestnetTokenDetail(chain, address, signal, fetcher, factory);
  return {
    backendId,
    chainId,
    exchangeAddress,
    factory: sourceFactory,
    history,
  };
}
