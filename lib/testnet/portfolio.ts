import type { Token, TokenChain } from "../../constants/types.ts";
import type { AccountPortfolioSnapshot } from "../account-portfolio.ts";
import {
  bridgeAmountFromUnits,
  bridgeAmountToUnits,
} from "../bridge-amount.ts";
import { tokenChainKey } from "../token-chains.ts";
import { fetchTestnetBackend } from "./backend-fetch.ts";
import { requireTestnetIndexerOrigin, TESTNET_MARKETS } from "./config.ts";
import { parseIndexedMarketRecord, projectMarketToken } from "./market-api.ts";
import { isAddress, object } from "./market-deployment.ts";

export type TestnetPortfolioHolding = Readonly<{
  token: Token;
  key: string;
  chain: TokenChain;
  quantity: string;
  valueUsd?: string;
}>;
type NetworkPage = {
  chain: TokenChain;
  observedAt: string | undefined;
  holdingsComplete: boolean;
  holdings: readonly TestnetPortfolioHolding[];
  valueUsdExact: string | undefined;
};
export type TestnetPortfolioSnapshot = Readonly<{
  account: string;
  scope: TokenChain | "all";
  complete: boolean;
  holdingsComplete: boolean;
  observedAt: string;
  holdings: readonly TestnetPortfolioHolding[];
  portfolio?: AccountPortfolioSnapshot;
  observedValueUsd?: string;
}>;

const scale = BigInt(10) ** BigInt(18);
function roundedUsd(value: bigint) {
  const cents = (value * BigInt(100) + scale / BigInt(2)) / scale;
  return `${cents / BigInt(100)}.${(cents % BigInt(100)).toString().padStart(2, "0")}`;
}
function pricedValue(balance: bigint, decimals: number, price?: number) {
  if (price === undefined || !Number.isFinite(price) || price <= 0) return;
  const priceUnits = bridgeAmountToUnits(
    price.toLocaleString("en-US", {
      useGrouping: false,
      maximumFractionDigits: 18,
    }),
    18,
  );
  if (priceUnits && priceUnits > BigInt(0))
    return (priceUnits * balance) / BigInt(10) ** BigInt(decimals);
}

/** The account lookup is indexed by account on the backend; it never enumerates the catalogue. */
export async function readIndexedPortfolioPage(
  chain: TokenChain,
  account: string,
  page: number,
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
) {
  if (
    !isAddress(account) ||
    !Number.isSafeInteger(page) ||
    page < 1 ||
    page > 50
  )
    throw Error("Invalid portfolio request.");
  const address = account.toLowerCase();
  const origin = requireTestnetIndexerOrigin();
  const response = await fetchTestnetBackend(
    fetcher,
    `${origin}/api/launchpad/accounts/${address}?chain=${TESTNET_MARKETS[chain].apiChain}&page=${page}&perPage=50`,
    {
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.any([
        AbortSignal.timeout(8_000),
        ...(signal ? [signal] : []),
      ]),
    },
  );
  if (!response.ok) throw Error("Indexed holdings are unavailable.");
  const result = object(object(await response.json()).result);
  const meta = object(result.meta);
  const index = object(result.index);
  const streams = Array.isArray(index.streams) ? index.streams.map(object) : [];
  const lastPage = meta.lastPage;
  if (
    result.account !== address ||
    !Array.isArray(result.data) ||
    result.data.length > 50 ||
    meta.currentPage !== page ||
    typeof lastPage !== "number" ||
    !Number.isSafeInteger(lastPage) ||
    lastPage < page
  )
    throw Error("Indexed portfolio identity mismatch.");
  const times = streams.map(({ observedAt }) =>
    typeof observedAt === "string" ? Date.parse(observedAt) : NaN,
  );
  const observedAt =
    times.length > 0 && times.every(Number.isFinite)
      ? new Date(Math.min(...times)).toISOString()
      : undefined;
  const holdingsComplete =
    index.status === "ready" &&
    streams.length === 2 &&
    streams.every((stream) => stream.holderCoverage === "complete");
  const holdings: TestnetPortfolioHolding[] = [];
  let total = BigInt(0);
  let priced = 0;
  for (const item of result.data) {
    const row = object(item);
    if (typeof row.balance !== "string" || !/^\d{1,78}$/.test(row.balance))
      throw Error("Invalid indexed balance.");
    const balance = BigInt(row.balance);
    if (balance === BigInt(0)) continue;
    const market = parseIndexedMarketRecord(row, chain);
    const token = projectMarketToken(market);
    const value = pricedValue(balance, market.decimals, market.priceUsd);
    if (value !== undefined) {
      total += value;
      priced++;
    }
    holdings.push({
      token,
      key: tokenChainKey(token),
      chain,
      quantity: bridgeAmountFromUnits(balance, market.decimals),
      valueUsd: value === undefined ? undefined : roundedUsd(value),
    });
  }
  return {
    chain,
    page,
    lastPage,
    holdings,
    holdingsComplete,
    observedAt,
    priced,
    valueUsdExact: total.toString(),
  };
}

/** Query one bounded page per network in parallel; only accounts with many holdings need more pages. */
export async function loadIndexedPortfolio(
  account: string,
  scope: TokenChain | "all",
  signal?: AbortSignal,
  fetcher: typeof fetch = fetch,
): Promise<TestnetPortfolioSnapshot> {
  if (!isAddress(account)) throw Error("Invalid portfolio address.");
  const address = account.toLowerCase();
  const chains: TokenChain[] =
    scope === "all" ? ["assetchain", "bnb"] : [scope];
  const results = await Promise.allSettled(
    chains.map(async (chain) => {
      const read = async (page: number) => {
        const response = await fetcher(
          `/api/launchpad/testnet/portfolio/${address}?chain=${chain}&page=${page}`,
          { signal, cache: "no-store" },
        );
        if (!response.ok) throw Error("Indexed holdings are unavailable.");
        const data = (await response.json()) as NetworkPage & {
          page: number;
          lastPage: number;
          priced: number;
          valueUsdExact: string;
        };
        if (
          data.chain !== chain ||
          data.page !== page ||
          !Array.isArray(data.holdings) ||
          !/^\d{1,130}$/.test(data.valueUsdExact)
        )
          throw Error("Invalid indexed portfolio.");
        return data;
      };
      const first = await read(1);
      const pages = [first];
      // Keep automatic account refresh bounded even for unusually large portfolios.
      const maxPages = 4;
      for (let page = 2; page <= Math.min(first.lastPage, maxPages); page++)
        pages.push(await read(page));
      const holdings = pages.flatMap((page) => page.holdings);
      const unique =
        new Set(holdings.map((holding) => holding.key)).size ===
        holdings.length;
      return {
        holdings,
        holdingsComplete:
          unique &&
          first.lastPage <= maxPages &&
          pages.every(
            (page) =>
              page.holdingsComplete &&
              page.observedAt === first.observedAt &&
              page.lastPage === first.lastPage,
          ),
        priced: pages.reduce((total, page) => total + page.priced, 0),
        total: pages.reduce(
          (total, page) => total + BigInt(page.valueUsdExact),
          BigInt(0),
        ),
        observedAt: first.observedAt,
      };
    }),
  );
  signal?.throwIfAborted();
  const networks = results.flatMap((result) =>
    result.status === "fulfilled" ? [result.value] : [],
  );
  if (networks.length === 0) throw Error("Indexed holdings are unavailable.");
  const holdings = networks.flatMap((network) => network.holdings);
  const holdingsComplete =
    networks.length === chains.length &&
    networks.every((network) => network.holdingsComplete);
  const priced = networks.reduce((total, network) => total + network.priced, 0);
  const complete = holdingsComplete && priced === holdings.length;
  const total = roundedUsd(
    networks.reduce((sum, network) => sum + network.total, BigInt(0)),
  );
  return {
    account: address,
    scope,
    complete,
    holdingsComplete,
    holdings,
    observedAt:
      networks
        .flatMap((network) => (network.observedAt ? [network.observedAt] : []))
        .sort()[0] ?? "",
    observedValueUsd: priced > 0 || complete ? total : undefined,
    portfolio: complete ? { source: "live", totalUsd: total } : undefined,
  };
}
