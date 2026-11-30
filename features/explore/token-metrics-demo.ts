import { BNB_TOKEN_FIXTURES } from "../../constants/bnb-token-fixtures.ts";
import type { Token } from "../../constants/types.ts";
import { getTokenChain, tokenChainKey } from "../../lib/token-chains.ts";
import { observedTestnetPriceHigh } from "../../lib/token-testnet-data.ts";

export type TokenDemoMetrics = Readonly<{
  /** Illustrative all-time high market cap in USD, never a per-token price. */
  athMarketCap?: number;
  observedHighPriceUsd?: number;
  observedHighAt?: number;
  /** Static illustrative launch age for fixtures; actual elapsed age for local launches. */
  ageSeconds?: number;
  transactions?: number;
  volume24h?: number;
}>;

function fixture(
  athMarketCap: number,
  ageSeconds: number,
  transactions: number,
  volume24h: number,
): TokenDemoMetrics {
  return Object.freeze({ athMarketCap, ageSeconds, transactions, volume24h });
}

/** Frontend examples only. Ages are not derived from invented launch dates. */
const assetFixtureMetrics: ReadonlyMap<string, TokenDemoMetrics> = new Map([
  ["1", fixture(247_800_000, 1_209_600, 18_524, 21_450_000)],
  ["2", fixture(38.7, 432_000, 286, 12.46)],
  ["3", fixture(42.2, 259_200, 194, 8.3)],
  ["4", fixture(31.8, 172_800, 152, 6.75)],
  ["5", fixture(36.5, 86_400, 341, 18.2)],
  ["6", fixture(29.9, 64_800, 98, 5.14)],
  ["7", fixture(4_700_000, 43_200, 2_406, 840_000)],
  ["8", fixture(27.4, 21_600, 124, 7.6)],
  ["9", fixture(1_240_000, 10_800, 1_187, 157_000)],
  ["10", fixture(18.6, 5_400, 64, 3.84)],
  ["11", fixture(41.5, 2_700, 212, 13.9)],
  ["12", fixture(14.8, 600, 38, 2.15)],
]);

const bnbMetrics = [
  fixture(12_400_000, 864_000, 12_480, 1_240_000),
  fixture(690_000, 345_600, 1_742, 58_000),
  fixture(245, 259_200, 214, 4.8),
  fixture(138, 172_800, 188, 4.1),
  fixture(104, 129_600, 137, 3.6),
  fixture(75, 86_400, 102, 3.1),
  fixture(310, 64_800, 264, 2.6),
  fixture(47, 43_200, 76, 2.1),
  fixture(158, 21_600, 193, 1.7),
  fixture(92, 10_800, 84, 1.3),
  fixture(38, 3_600, 42, 0.9),
  fixture(25, 900, 19, 0.5),
];

const fixtureMetrics: ReadonlyMap<string, TokenDemoMetrics> = new Map([
  ...Array.from(
    assetFixtureMetrics,
    ([id, metrics]) => [tokenChainKey({ id }), metrics] as const,
  ),
  ...BNB_TOKEN_FIXTURES.map(
    (token, index) => [tokenChainKey(token), bnbMetrics[index]] as const,
  ),
]);

const unavailable: TokenDemoMetrics = Object.freeze({});

/** Approved chain-specific fixtures have illustrative trading metrics. */
export function tokenDemoMetrics(
  token: Pick<
    Token,
    "id" | "chain" | "createdAt" | "marketPreview" | "testnet"
  >,
  now = Date.now(),
): TokenDemoMetrics {
  const chain = getTokenChain(token);
  if (!chain) return unavailable;
  if (token.testnet) {
    const created = token.createdAt ? Date.parse(token.createdAt) : NaN;
    const high = observedTestnetPriceHigh(
      token.testnet.history?.status === "ready"
        ? token.testnet.history.data
        : undefined,
      now,
    );
    return {
      observedHighPriceUsd: high?.priceUsd,
      observedHighAt: high?.createdAt,
      ageSeconds:
        Number.isFinite(created) && created <= now
          ? Math.floor((now - created) / 1000)
          : undefined,
      volume24h: token.testnet.volume24hUsd,
    };
  }
  if (
    !token.id.startsWith("demo-launch-") &&
    token.marketPreview !== undefined
  ) {
    const preview = token.marketPreview;
    if ((preview?.chain ?? "assetchain") !== chain) return unavailable;
    const metrics: {
      -readonly [Field in keyof TokenDemoMetrics]: TokenDemoMetrics[Field];
    } = {};
    if (
      preview &&
      Number.isFinite(preview.athMarketCap) &&
      preview.athMarketCap >= 0
    )
      metrics.athMarketCap = preview.athMarketCap;
    if (
      preview &&
      Number.isSafeInteger(preview.ageSeconds) &&
      preview.ageSeconds >= 0
    )
      metrics.ageSeconds = preview.ageSeconds;
    if (
      preview &&
      Number.isSafeInteger(preview.transactions) &&
      preview.transactions >= 0
    )
      metrics.transactions = preview.transactions;
    if (preview && Number.isFinite(preview.volume24h) && preview.volume24h >= 0)
      metrics.volume24h = preview.volume24h;
    return Object.freeze(metrics);
  }
  const sample = fixtureMetrics.get(tokenChainKey(token));
  if (sample) return sample;
  if (
    chain !== "assetchain" ||
    !token.id.startsWith("demo-launch-") ||
    !token.createdAt
  )
    return unavailable;
  const created = Date.parse(token.createdAt);
  if (
    !Number.isFinite(created) ||
    !Number.isFinite(now) ||
    created > now ||
    new Date(created).toISOString() !== token.createdAt
  )
    return unavailable;
  return Object.freeze({ ageSeconds: Math.floor((now - created) / 1000) });
}
