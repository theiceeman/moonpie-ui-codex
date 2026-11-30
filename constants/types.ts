import type { IconName } from "@/public/icons";

export interface NavigationItem {
  icon: IconName;
  path: string;
  title: string;
  isActive: boolean;
  isDisabled?: boolean;
  opensNewTab?: boolean;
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
