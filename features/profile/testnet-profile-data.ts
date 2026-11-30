import type { TokenChain } from "@/lib/token-chains";
import type { Token } from "../../constants/types.ts";
import type { ExecutionMode } from "../../lib/execution-context.ts";
import {
  formatTestnetAssetUnits,
  knownTestnetAssets,
  testnetAssetNetwork,
} from "../../lib/testnet/wallet-assets.ts";
import {
  filterTokensByChain,
  type TokenChainFilter,
  tokenChainKey,
} from "../../lib/token-chains.ts";
import type { TestnetAssetsState } from "./testnet-assets-provider";

export type TestnetProfileHolding = {
  key: string;
  chain: TokenChain;
  name: string;
  symbol?: string;
  image?: string;
  quantity?: string;
  positive?: boolean;
  loading: boolean;
  explorerHref: string;
  explorerTitle: string;
};

/** Keep exact observed units separate from the portfolio's USD valuation model. */
export function testnetProfileHoldings(
  state?: TestnetAssetsState,
): TestnetProfileHolding[] {
  if (state?.mode !== "testnet" || !state.account) return [];
  return state.chainIds.flatMap((chainId) => {
    const candidate = state.networks.find(
      (entry) => entry.chainId === chainId,
    )?.snapshot;
    const snapshot =
      candidate?.chainId === chainId &&
      candidate.account.toLowerCase() === state.account?.toLowerCase()
        ? candidate
        : undefined;
    const network = testnetAssetNetwork(chainId);
    return knownTestnetAssets(chainId).map((asset) => {
      const value = snapshot?.assets.find(
        (entry) => entry.id === asset.id && entry.chainId === chainId,
      );
      const ready =
        value?.status === "ready" &&
        value.balanceRaw !== undefined &&
        value.decimals !== undefined;
      return {
        key: asset.id,
        chain: chainId === 97 ? ("bnb" as const) : ("assetchain" as const),
        name: value?.name ?? asset.nativeName ?? "Token",
        symbol: value?.symbol ?? asset.nativeSymbol,
        image:
          asset.kind === "native" || value?.symbol === "xRWA"
            ? asset.icon
            : undefined,
        quantity: ready
          ? formatTestnetAssetUnits(value.balanceRaw, value.decimals)
          : undefined,
        positive: ready ? value.balanceRaw > BigInt(0) : undefined,
        loading:
          (state.status === "loading" || state.status === "idle") && !value,
        explorerHref: `${network.blockExplorerUrls[0]}/address/${asset.address ?? state.account}`,
        explorerTitle: `${network.chainName} · ${asset.address ?? state.account}`,
      };
    });
  });
}

/** Missing creator identity or a partial feed is unknown, never a verified empty collection. */
export function testnetProfileCollections({
  mode,
  tokens,
  feeds,
  chain,
  address,
  favoriteKeys,
}: {
  mode: ExecutionMode;
  tokens: readonly Token[];
  feeds: Readonly<
    Record<
      TokenChain,
      { status: "idle" | "loading" | "ready" | "error"; omitted: number }
    >
  >;
  chain: TokenChainFilter;
  address: string;
  favoriteKeys: readonly string[];
}) {
  const scoped = mode === "testnet" ? filterTokensByChain(tokens, chain) : [];
  const selected =
    chain === "all" ? [feeds.assetchain, feeds.bnb] : [feeds[chain]];
  const pending =
    mode === "testnet" &&
    selected.some(
      (feed) => feed.status === "idle" || feed.status === "loading",
    );
  const unavailable =
    mode !== "testnet" ||
    selected.some((feed) => feed.status === "error" || feed.omitted > 0);
  return {
    createdTokens: scoped.filter(
      (token) => token.owner.toLowerCase() === address.toLowerCase(),
    ),
    favoriteTokens: scoped.filter((token) =>
      favoriteKeys.includes(tokenChainKey(token)),
    ),
    pending,
    unavailable,
    createdUnknown:
      pending || unavailable || scoped.some((token) => !token.owner),
  };
}
