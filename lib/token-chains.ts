import type { Token, TokenChain } from "../constants/types.ts";
import { BRIDGE_NETWORKS } from "./bridge-networks.ts";

export type { TokenChain } from "../constants/types.ts";
export type TokenChainFilter = "all" | TokenChain;
export type TokenPaymentSymbol = "xRWA" | "USDT";

export const TOKEN_CHAIN_IDS = ["assetchain", "bnb"] as const;

/** Missing/unsupported URL values preserve the shared discovery selection. */
export function tokenChainSelectionFromQuery(
  value: string | null,
): TokenChainFilter | undefined {
  return value === "all"
    ? "all"
    : TOKEN_CHAIN_IDS.find((chain) => chain === value);
}

/** A token route keeps its deployment chain even when discovery used another filter. */
export function resolveHeaderChainSelection(
  selected: TokenChainFilter,
  query: string | null,
  tokenChain?: TokenChain,
  supportedOnly = false,
): TokenChainFilter {
  const chain = tokenChain ?? tokenChainSelectionFromQuery(query) ?? selected;
  return supportedOnly && chain === "all" ? "assetchain" : chain;
}

function chainMetadata(
  id: TokenChain,
  paymentSymbol: TokenPaymentSymbol,
  paymentIcon: string,
  icon?: string,
) {
  const network = BRIDGE_NETWORKS.find((item) => item.id === id);
  if (!network) throw new Error(`Missing shared network metadata: ${id}`);
  return Object.freeze({
    id,
    name: network.name,
    icon: icon ?? network.icon,
    paymentSymbol,
    paymentIcon,
  });
}

export const TOKEN_CHAINS = Object.freeze({
  assetchain: chainMetadata("assetchain", "xRWA", "/assets/icons/xRwa.png"),
  bnb: chainMetadata(
    "bnb",
    "USDT",
    "/assets/bridge/tokens/usdt.svg",
    "/assets/chains/bnb-symbol-black.svg",
  ),
});

const assetChainFixtureIds = new Set([
  "1",
  "2",
  "3",
  "4",
  "5",
  "6",
  "7",
  "8",
  "9",
  "10",
  "11",
  "12",
]);

type TokenChainIdentity = Pick<Token, "id" | "chain">;

/** Legacy preview fixtures predate explicit chain metadata. */
export function getTokenChain(
  token: TokenChainIdentity,
): TokenChain | undefined {
  if (token.chain !== undefined)
    return TOKEN_CHAIN_IDS.includes(token.chain) ? token.chain : undefined;
  return assetChainFixtureIds.has(token.id) ? "assetchain" : undefined;
}

/** Chain and source ID identify a token; its ticker never does. */
export function tokenChainKey(token: TokenChainIdentity): string {
  return `${getTokenChain(token) ?? "unknown"}:${token.id}`;
}

export function filterTokensByChain<T extends TokenChainIdentity>(
  tokens: readonly T[],
  selection: TokenChainFilter,
): T[] {
  return selection === "all"
    ? [...tokens]
    : tokens.filter((token) => getTokenChain(token) === selection);
}
