import type { IconName } from "@/public/icons";

export interface NavigationItem {
  icon: IconName;
  path: string;
  title: string;
  isActive: boolean;
  isDisabled?: boolean;
  opensNewTab?: boolean;
  badge?: string;
}

export type SecondaryNavigationItem = Omit<NavigationItem, "icon">;

export type TokenChain = "assetchain" | "bnb";

export type TokenMarketPreview = Readonly<{
  /** New projections bind to their source chain; absent means legacy Asset preview only. */
  chain?: TokenChain;
  movement: readonly Readonly<{ step: number; movement: number }>[];
  athMarketCap: number;
  ageSeconds: number;
  transactions: number;
  volume24h: number;
}>;

export interface Token {
  id: string;
  chain?: TokenChain;
  name: string;
  symbol: string;
  image: string;
  marketCap: number;
  bonded: number;
  verified: boolean;
  description: string;
  owner: string;
  /** Full token contract supplied by an adapter, never the creator's wallet. */
  contractAddress?: string;
  featured?: boolean;
  createdAt?: string;
  /** Verified read-only testnet identity; never a Demo settlement authority. */
  testnet?: Readonly<{
    chainId: 42421 | 97;
    backendId?: string;
    factory?: string;
    launchHash?: string;
    /** Canonical first buy within the deployment receipt, before the full history read. */
    launchBuy?: Readonly<{
      id: string;
      hash: string;
      blockHash: string;
      blockNumber: string;
      logIndex?: string;
      side: "buy";
      tokenAmount: string;
      paymentRaw: string;
      actorAddress: string;
      createdAt: number;
      paymentUsdExact?: string;
      openingPriceUsd?: number;
    }>;
    exchangeAddress: string;
    paymentToken: string;
    paymentSymbol?: string;
    paymentDecimals?: number;
    decimals?: number;
    blockNumber: string;
    priceUsd?: number;
    valuationUsd?: number;
    circulatingMarketCapUsd?: number;
    liquidityUsd?: number;
    curveTargetUsd?: number;
    curveFundingUsd?: number;
    history?: Readonly<{
      status: "loading" | "ready" | "unavailable";
      data?: readonly Readonly<{
        id: string;
        createdAt: number;
        priceUsd: number;
      }>[];
    }>;
    volume24hUsd?: number;
    priceChange24hPercent?: number;
    allTimeValuationHighUsd?: number;
    transactionCount?: number;
    creatorName?: string;
    creatorImage?: string;
  }>;
  marketPreview?: TokenMarketPreview;
  /** Accepted local demo metadata; checkpoint identity is never an onchain CA. */
  demoDetails?: Readonly<{
    source: "demo-launch";
    checkpointId: string;
    mode: "quick" | "structured";
    creatorAllocationPercent: number;
    socialLinks: Readonly<{
      website?: string;
      twitter?: string;
      telegram?: string;
      discord?: string;
    }>;
  }>;
}
