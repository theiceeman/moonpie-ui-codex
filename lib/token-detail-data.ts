import { Tokens } from "../constants/index.ts";
import type { Token, TokenChain } from "../constants/types.ts";
import {
  MARKET_PAYMENT_USD,
  MARKET_TOKEN_SUPPLY,
  type MarketPool,
  marketPoolCap,
  marketSeed,
} from "../features/demo/market-economics-demo.ts";
import { sampleTokenMovement } from "../features/explore/token-history-demo.ts";
import { bridgeAmountFromUnits, bridgeAmountToUnits } from "./bridge-amount.ts";
import { profileWalletExplorerHref } from "./profile-wallet-explorer.ts";
import { getTokenChain, tokenChainKey } from "./token-chains.ts";
import { tokenContractIdentity } from "./token-contract-identity.ts";
import { formatTokenPrice } from "./token-price-format.ts";

export type TokenDetailLink = Readonly<{
  kind:
    | "website"
    | "x"
    | "telegram"
    | "discord"
    | "dexscreener"
    | "geckoterminal";
  label: string;
  href: string;
}>;
export type DemoTokenDetails = Readonly<{
  source: "demo";
  chain: TokenChain;
  contractAddress: string;
  explorerHref: string;
  checkpointId?: string;
  totalSupply: string;
  marketCapUsd: number;
  priceUsd?: number;
  priceUsdExact?: string;
  paymentUsdExact: string;
  socials: readonly TokenDetailLink[];
  listings: readonly TokenDetailLink[];
  launch: Readonly<{
    mode: "quick" | "structured";
    creatorAllocationPercent: number;
    creatorAllocationQuantity: string;
    creationFee: "0";
  }>;
  liquidityUsd?: number;
  liquiditySource?: "fixture" | "market-pool";
}>;

const approvedFixtures = new Set(Tokens.map(tokenChainKey));
const supply = BigInt(MARKET_TOKEN_SUPPLY);
const priceScale = BigInt(10) ** BigInt(18);

function safeLink(href: string | undefined): string | undefined {
  if (!href) return;
  try {
    const url = new URL(href);
    if (
      (url.protocol === "https:" || url.protocol === "http:") &&
      !url.username &&
      !url.password
    )
      return url.href;
  } catch {
    return;
  }
}

const communityLinks: readonly TokenDetailLink[] = Object.freeze([
  Object.freeze({
    kind: "website",
    label: "MoonPie website",
    href: "https://moonpie.fun/",
  }),
  // MoonPie V1 pinned src/config/site.ts, not a token-owner social claim.
  Object.freeze({
    kind: "x",
    label: "MoonPie on X",
    href: "https://x.com/MoonPieFun",
  }),
  Object.freeze({
    kind: "telegram",
    label: "MoonPie community",
    href: "https://t.me/moonpie_fun",
  }),
]);

/**
 * Display fixtures only. All public market samples explicitly share the model's
 * one-billion supply. The paused catalog has illustrative liquidity at 5% of cap;
 * once projected, a matching synthetic pool supplies two-sided USD liquidity.
 * Accepted local launches retain their metadata but gain no invented price/history.
 */
export function demoTokenDetails(
  token: Token,
  pool?: MarketPool,
): DemoTokenDetails | undefined {
  const chain = getTokenChain(token);
  const key = tokenChainKey(token);
  if (!chain || !Number.isFinite(token.marketCap) || token.marketCap < 0)
    return;
  const local =
    token.id.startsWith("demo-launch-") &&
    token.demoDetails?.source === "demo-launch" &&
    token.demoDetails.checkpointId === token.id
      ? token.demoDetails
      : undefined;
  const publicSample =
    approvedFixtures.has(key) ||
    (/^demo-market-[1-9]\d*$/.test(token.id) &&
      Boolean(sampleTokenMovement(token)));
  if (!local && !publicSample) return;
  if (publicSample && token.marketPreview !== undefined) {
    const latest = sampleTokenMovement(token)?.at(-1)?.movement;
    if (latest === undefined || Math.abs(latest - token.marketCap) > 0.01)
      return;
  }
  const cents = Math.round(token.marketCap * 100);
  if (!Number.isSafeInteger(cents)) return;
  const priceUnits =
    cents > 0 && publicSample
      ? ((bridgeAmountToUnits(token.marketCap.toFixed(9), 9) as bigint) *
          priceScale) /
        (BigInt(1_000_000_000) * supply)
      : undefined;
  const priceUsdExact =
    priceUnits && priceUnits > BigInt(0)
      ? bridgeAmountFromUnits(priceUnits, 18)
      : undefined;
  const address = tokenContractIdentity(token)?.address;
  if (!address) return;
  const explorerHref = profileWalletExplorerHref({ address, chain });
  if (!explorerHref) return;
  const seed = marketSeed(key);
  const arrival = /^demo-market-[1-9]\d*$/.test(token.id);
  const mode =
    local?.mode ?? (arrival || seed % 2 === 0 ? "quick" : "structured");
  const allocation =
    local?.creatorAllocationPercent ??
    (mode === "quick" ? 0 : ((seed % 5) + 1) * 10);
  if (!Number.isInteger(allocation) || allocation < 0 || allocation > 50)
    return;
  const socials = local
    ? (
        [
          ["website", "Website", local.socialLinks.website],
          ["x", "X", local.socialLinks.twitter],
          ["telegram", "Telegram", local.socialLinks.telegram],
          ["discord", "Discord", local.socialLinks.discord],
        ] as const
      ).flatMap(([kind, label, value]) => {
        const href = safeLink(value);
        return href ? [Object.freeze({ kind, label, href })] : [];
      })
    : communityLinks;
  let liquidityUsd =
    publicSample && cents > 0
      ? Math.round(token.marketCap * 5) / 100
      : undefined;
  let liquiditySource: DemoTokenDetails["liquiditySource"] =
    liquidityUsd === undefined ? undefined : "fixture";
  if (pool && token.marketPreview) {
    try {
      const reserve = /^\d+$/.test(pool.usdReserveCents)
        ? Number(pool.usdReserveCents) / 100
        : Number.NaN;
      const cap = marketPoolCap(pool);
      if (
        Number.isFinite(reserve) &&
        reserve > 0 &&
        Math.abs(cap - token.marketCap) < 0.02
      ) {
        liquidityUsd = reserve * 2;
        liquiditySource = "market-pool";
      } else {
        liquidityUsd = undefined;
        liquiditySource = undefined;
      }
    } catch {
      liquidityUsd = undefined;
      liquiditySource = undefined;
    }
  }
  return Object.freeze({
    source: "demo",
    chain,
    contractAddress: address,
    explorerHref,
    checkpointId: local?.checkpointId,
    totalSupply: MARKET_TOKEN_SUPPLY,
    marketCapUsd: token.marketCap,
    priceUsd: priceUsdExact === undefined ? undefined : Number(priceUsdExact),
    priceUsdExact,
    paymentUsdExact: MARKET_PAYMENT_USD[chain],
    socials: Object.freeze(socials),
    listings: Object.freeze([
      Object.freeze({
        kind: "dexscreener",
        label: "Search on DEX Screener",
        href: `https://dexscreener.com/search?q=${address}`,
      }),
      Object.freeze({
        kind: "geckoterminal",
        label: "Search on GeckoTerminal",
        href: `https://www.geckoterminal.com/search?query=${address}`,
      }),
    ]),
    launch: Object.freeze({
      mode,
      creatorAllocationPercent: allocation,
      creatorAllocationQuantity: String(
        (supply * BigInt(allocation)) / BigInt(100),
      ),
      creationFee: "0",
    }),
    liquidityUsd,
    liquiditySource,
  });
}

/** Keep small positive token prices visible without rounding them to $0.00. */
export function formatTokenPriceUsd(value: number | undefined): string {
  if (value === undefined || !Number.isFinite(value) || value < 0) return "—";
  return formatTokenPrice(value).display;
}
