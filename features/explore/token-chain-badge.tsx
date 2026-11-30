import type { Token } from "@/constants/types";
import {
  getTokenChain,
  TOKEN_CHAINS,
  type TokenChain,
} from "@/lib/token-chains";
import { cn } from "@/lib/utils";
import styles from "./token-chain-badge.module.css";

/** Presentation only. This is not a supported token/filter or wallet network. */
export const COMING_SOON_CHAIN_BRAND = {
  id: "robinhood",
  name: "Robinhood Chain",
  icon: "/assets/chains/robinhood-chain.svg",
} as const;

export function TokenChainIcon({
  chain,
  className,
  size = 24,
}: {
  chain: TokenChain | typeof COMING_SOON_CHAIN_BRAND.id;
  className?: string;
  size?: number;
}) {
  const metadata =
    chain === "robinhood" ? COMING_SOON_CHAIN_BRAND : TOKEN_CHAINS[chain];
  const artworkSize = size - (chain === "robinhood" ? 8 : 6);
  return (
    <span
      aria-label={metadata.name}
      className={cn(styles.badge, className)}
      data-chain={chain}
      role="img"
      style={{ width: size, height: size }}
    >
      {chain === "assetchain" ? (
        <svg
          aria-hidden="true"
          className={styles.mark}
          height={artworkSize}
          overflow="hidden"
          style={{ width: artworkSize, height: artworkSize }}
          viewBox="28 20 44 33"
          width={artworkSize}
        >
          <image height={70} href={metadata.icon} width={251} />
        </svg>
      ) : (
        <img
          alt=""
          className={styles.mark}
          height={artworkSize}
          src={metadata.icon}
          style={{ width: artworkSize, height: artworkSize }}
          width={artworkSize}
        />
      )}
    </span>
  );
}

export function TokenChainBadge({
  token,
  className,
  size,
}: {
  token: Pick<Token, "id" | "chain">;
  className?: string;
  size?: number;
}) {
  const chain = getTokenChain(token);
  return chain ? (
    <TokenChainIcon chain={chain} className={className} size={size} />
  ) : null;
}
