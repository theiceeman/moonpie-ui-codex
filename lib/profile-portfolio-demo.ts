import type { Token, TokenChain } from "../constants/types.ts";
import { bridgeAmountToUnits } from "./bridge-amount.ts";
import {
  DEMO_WALLET_ACCOUNTS,
  isDemoWalletAccount,
} from "./demo-wallet-identities.ts";
import {
  type ProfileHolding,
  type ProfilePerformance,
  type ProfilePeriod,
  type ProfilePeriodPerformance,
  type ProfilePortfolio,
  profilePeriods,
  profilePortfolioHistory,
} from "./profile-portfolio.ts";
import {
  type TokenChainFilter,
  tokenChainKey,
  tokenChainSelectionFromQuery,
} from "./token-chains.ts";

/** Synthetic identity only; it never grants wallet access or verified balances. */
export const DEMO_LAUNCHPAD_ACCOUNT = DEMO_WALLET_ACCOUNTS.okx;

type SamplePosition = Readonly<{
  tokenId: string;
  chain: TokenChain;
  quantity: string;
  valueUsd: string;
  previous24hUsd: string;
  historyUsd: readonly string[];
  history7dUsd: readonly string[];
  history30dUsd: readonly string[];
  history1yUsd: readonly string[];
}>;

// Explicit wallet-value illustrations, independent from market caps, pair-token
// cash and route-local trade inventory. The comparison assumes no external flows;
// the fixed graph samples illustrate that comparison, not observed wallet
// performance or a generated market-price/transaction-history feed.
const positions = [
  {
    tokenId: "1",
    chain: "assetchain",
    quantity: "500000",
    valueUsd: "5000.00",
    previous24hUsd: "4800.00",
    historyUsd: [
      "4800.00",
      "4865.00",
      "4780.00",
      "4920.00",
      "4895.00",
      "4970.00",
      "5000.00",
    ],

    history7dUsd: [
      "4500.00",
      "4630.00",
      "4580.00",
      "4700.00",
      "4810.00",
      "4780.00",
      "4800.00",
      "5000.00",
    ],

    history30dUsd: [
      "5500.00",
      "5350.00",
      "5150.00",
      "4900.00",
      "4750.00",
      "4500.00",
      "4700.00",
      "4800.00",
      "5000.00",
    ],

    history1yUsd: [
      "3500.00",
      "3660.00",
      "3585.00",
      "3920.00",
      "4150.00",
      "4080.00",
      "4475.00",
      "4680.00",
      "4890.00",
      "5210.00",
      "5630.00",
      "5500.00",
      "5000.00",
    ],
  },
  {
    tokenId: "2",
    chain: "assetchain",
    quantity: "12500.5",
    valueUsd: "2345.60",
    previous24hUsd: "2200.00",
    historyUsd: [
      "2200.00",
      "2250.50",
      "2220.00",
      "2301.20",
      "2275.40",
      "2322.10",
      "2345.60",
    ],

    history7dUsd: [
      "2100.00",
      "2150.00",
      "2125.00",
      "2170.00",
      "2210.00",
      "2185.00",
      "2200.00",
      "2345.60",
    ],

    history30dUsd: [
      "2500.00",
      "2450.00",
      "2325.00",
      "2250.00",
      "2175.00",
      "2100.00",
      "2160.00",
      "2200.00",
      "2345.60",
    ],

    history1yUsd: [
      "1800.00",
      "1875.00",
      "1810.00",
      "1950.00",
      "2040.00",
      "1980.00",
      "2180.00",
      "2260.00",
      "2390.00",
      "2510.00",
      "2605.00",
      "2500.00",
      "2345.60",
    ],
  },
  {
    tokenId: "7",
    chain: "assetchain",
    quantity: "250000",
    valueUsd: "2000.00",
    previous24hUsd: "2000.00",
    historyUsd: [
      "2000.00",
      "2030.00",
      "2010.00",
      "1985.00",
      "2020.00",
      "1990.00",
      "2000.00",
    ],

    history7dUsd: [
      "1900.00",
      "1950.00",
      "1925.00",
      "1980.00",
      "2010.00",
      "1970.00",
      "2000.00",
      "2000.00",
    ],

    history30dUsd: [
      "2000.00",
      "2050.00",
      "2025.00",
      "1950.00",
      "1875.00",
      "1900.00",
      "1980.00",
      "2000.00",
      "2000.00",
    ],

    history1yUsd: [
      "1700.00",
      "1760.00",
      "1725.00",
      "1820.00",
      "1885.00",
      "1840.00",
      "1930.00",
      "2070.00",
      "2120.00",
      "2050.00",
      "2140.00",
      "2000.00",
      "2000.00",
    ],
  },
  {
    tokenId: "bnb-honey-rover",
    chain: "bnb",
    quantity: "3500",
    valueUsd: "2250.00",
    previous24hUsd: "2250.00",
    historyUsd: [
      "2250.00",
      "2215.00",
      "2260.00",
      "2230.00",
      "2280.00",
      "2268.00",
      "2250.00",
    ],

    history7dUsd: [
      "2100.00",
      "2160.00",
      "2130.00",
      "2200.00",
      "2240.00",
      "2185.00",
      "2250.00",
      "2250.00",
    ],

    history30dUsd: [
      "2600.00",
      "2510.00",
      "2400.00",
      "2280.00",
      "2150.00",
      "2100.00",
      "2190.00",
      "2250.00",
      "2250.00",
    ],

    history1yUsd: [
      "1800.00",
      "1870.00",
      "1830.00",
      "1940.00",
      "2100.00",
      "2070.00",
      "2200.00",
      "2350.00",
      "2400.00",
      "2510.00",
      "2675.00",
      "2600.00",
      "2250.00",
    ],
  },
  {
    tokenId: "bnb-biscuit-byte",
    chain: "bnb",
    quantity: "10000.125",
    valueUsd: "1250.00",
    previous24hUsd: "1250.00",
    historyUsd: [
      "1250.00",
      "1265.00",
      "1240.00",
      "1270.00",
      "1230.00",
      "1245.00",
      "1250.00",
    ],

    history7dUsd: [
      "1200.00",
      "1230.00",
      "1215.00",
      "1240.00",
      "1270.00",
      "1225.00",
      "1250.00",
      "1250.00",
    ],

    history30dUsd: [
      "1400.00",
      "1365.00",
      "1320.00",
      "1250.00",
      "1190.00",
      "1200.00",
      "1230.00",
      "1250.00",
      "1250.00",
    ],

    history1yUsd: [
      "1000.00",
      "1050.00",
      "1030.00",
      "1080.00",
      "1175.00",
      "1120.00",
      "1200.00",
      "1265.00",
      "1310.00",
      "1395.00",
      "1440.00",
      "1400.00",
      "1250.00",
    ],
  },
] as const satisfies readonly SamplePosition[];

// Keep graph identities stable when the caller's public token data updates.
const histories = new Map(
  positions.map((position) => [
    `${position.chain}:${position.tokenId}`,
    Object.freeze(
      position.historyUsd.map((valueUsd, step) =>
        Object.freeze({ step, valueUsd }),
      ),
    ),
  ]),
);

const longerHistoryFields = {
  "7d": "history7dUsd",
  "30d": "history30dUsd",
  "1y": "history1yUsd",
} as const;

function performanceFor(selected: readonly SamplePosition[]) {
  const totalUsd = sumUsd(selected, "valueUsd");
  const performance: Partial<Record<ProfilePeriod, ProfilePerformance>> = {};
  for (const period of profilePeriods) {
    const valuationHistory = profilePortfolioHistory(
      selected.map((position) => ({
        valuationHistory:
          period === "24h"
            ? (histories.get(`${position.chain}:${position.tokenId}`) ?? [])
            : position[longerHistoryFields[period]].map((valueUsd, step) => ({
                step,
                valueUsd,
              })),
      })),
    );
    if (!valuationHistory || valuationHistory.at(-1)?.valueUsd !== totalUsd)
      throw new Error("Invalid profile sample performance history.");
    performance[period] = Object.freeze({
      totalUsd,
      previousUsd: valuationHistory[0].valueUsd,
      valuationHistory: Object.freeze(
        valuationHistory.map((point) => Object.freeze(point)),
      ),
    });
  }
  return Object.freeze(performance);
}

// Stable, explicitly scoped sample histories never follow public market ticks.
const performanceByChain: Readonly<
  Record<TokenChainFilter, ProfilePeriodPerformance>
> = Object.freeze({
  all: performanceFor(positions),
  assetchain: performanceFor(
    positions.filter((position) => position.chain === "assetchain"),
  ),
  bnb: performanceFor(positions.filter((position) => position.chain === "bnb")),
});

function sumUsd(
  selected: readonly SamplePosition[],
  field: "valueUsd" | "previous24hUsd",
) {
  let cents = BigInt(0);
  for (const position of selected) {
    const units = bridgeAmountToUnits(position[field], 2);
    if (units === undefined)
      throw new Error("Invalid profile sample valuation.");
    cents += units;
  }
  return `${cents / BigInt(100)}.${(cents % BigInt(100)).toString().padStart(2, "0")}`;
}

/**
 * Only the connected sample account may receive this fixture. Public profiles
 * and real-wallet contexts remain unavailable, even for the synthetic address.
 * Missing/ambiguous token identities invalidate the selected scope rather than
 * silently displaying a partial wallet total or a verified zero balance.
 */
export function demoProfilePortfolio({
  account,
  source,
  chain,
  tokens,
}: {
  account?: string;
  source: "demo" | "wallet" | "public";
  chain: TokenChainFilter;
  tokens: readonly Token[];
}): ProfilePortfolio | undefined {
  if (
    source !== "demo" ||
    typeof account !== "string" ||
    !isDemoWalletAccount(account) ||
    tokenChainSelectionFromQuery(chain) === undefined
  )
    return undefined;

  const selected = positions.filter(
    (position) => chain === "all" || position.chain === chain,
  );
  const holdings: ProfileHolding[] = [];
  for (const position of selected) {
    const key = `${position.chain}:${position.tokenId}`;
    const matches = tokens.filter((token) => tokenChainKey(token) === key);
    const valuationHistory = histories.get(key);
    if (matches.length !== 1 || !valuationHistory) return undefined;
    holdings.push(
      Object.freeze({
        tokenId: position.tokenId,
        chain: position.chain,
        quantity: position.quantity,
        valueUsd: position.valueUsd,
        previous24hUsd: position.previous24hUsd,
        valuationHistory,
        token: matches[0],
      }),
    );
  }

  return Object.freeze({
    source: "demo",
    account,
    chain,
    snapshot: Object.freeze({
      source: "demo",
      totalUsd: sumUsd(selected, "valueUsd"),
      previous24hUsd: sumUsd(selected, "previous24hUsd"),
    }),
    holdings: Object.freeze(holdings),
    performance: performanceByChain[chain],
  });
}
