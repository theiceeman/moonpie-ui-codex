import type { Token } from "../constants/types.ts";
import type { MarketPool } from "../features/demo/market-economics-demo.ts";
import { TESTNET_MARKETS } from "./testnet/config.ts";
import {
  type DemoTokenDetails,
  demoTokenDetails,
} from "./token-detail-data.ts";

/** Display metadata only. This adapter is deliberately not a quote or settlement input. */
export type TokenDetailPresentation = Omit<
  DemoTokenDetails,
  "source" | "totalSupply" | "paymentUsdExact" | "launch"
> & {
  source: "demo" | "testnet";
  totalSupply?: string;
  paymentUsdExact?: string;
  launch?: DemoTokenDetails["launch"];
};
export function testnetTokenExplorer(token: Token) {
  const chain = token.chain;
  if (
    !chain ||
    !token.testnet ||
    TESTNET_MARKETS[chain].chainId !== token.testnet.chainId
  )
    return;
  const origin = TESTNET_MARKETS[chain].explorer;
  return /^https:\/\//.test(origin) ? origin : undefined;
}
export function tokenDetailPresentation(
  token: Token,
  pool?: MarketPool,
): TokenDetailPresentation | undefined {
  if (!token.testnet) return demoTokenDetails(token, pool);
  const explorer = testnetTokenExplorer(token);
  if (!explorer || !token.chain || !token.contractAddress) return;
  const price = token.testnet.priceUsd;
  return {
    source: "testnet",
    chain: token.chain,
    contractAddress: token.contractAddress,
    explorerHref: `${explorer}/address/${token.contractAddress}`,
    marketCapUsd: token.marketCap,
    priceUsd: price,
    priceUsdExact: price === undefined ? undefined : String(price),
    liquidityUsd: token.testnet.liquidityUsd,
    socials: [],
    listings: [],
  };
}
