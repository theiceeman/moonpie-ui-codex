import type { Token } from "../../constants/types.ts";
import { tokenChainKey } from "../../lib/token-chains.ts";
import { tokenDemoMetrics } from "./token-metrics-demo.ts";

/** Rank an already chain-filtered collection by known positive illustrative 24h USD volume. */
export function rankHotTokens(tokens: readonly Token[], limit = 10): Token[] {
  if (!Number.isSafeInteger(limit) || limit < 1) return [];
  return tokens
    .flatMap((token) => {
      const volume = tokenDemoMetrics(token).volume24h;
      return volume !== undefined && Number.isFinite(volume) && volume > 0
        ? [{ token, volume, key: tokenChainKey(token) }]
        : [];
    })
    .sort(
      (a, b) =>
        b.volume - a.volume || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    )
    .slice(0, limit)
    .map(({ token }) => token);
}
