import type { Token } from "../../constants/types.ts";

export type ExploreRefinements = {
  verifiedOnly: boolean;
  bondedOnly: boolean;
  minimum: string;
  maximum: string;
};

export const defaultRefinements: ExploreRefinements = {
  verifiedOnly: false,
  bondedOnly: false,
  minimum: "",
  maximum: "",
};

function marketCapBound(value: string): number | undefined {
  if (!value.trim()) return undefined;
  if (!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value.trim())) return Number.NaN;
  return Number(value);
}

export function exploreRefinementError(
  filters: ExploreRefinements,
): string | undefined {
  const minimum = marketCapBound(filters.minimum);
  const maximum = marketCapBound(filters.maximum);
  if (
    [minimum, maximum].some(
      (value) => value !== undefined && !Number.isFinite(value),
    )
  )
    return "Use a non-negative number for market cap.";
  if (minimum !== undefined && maximum !== undefined && minimum > maximum)
    return "Minimum market cap must not exceed maximum market cap.";
  return undefined;
}

/** Refine the current category/search result using only available source fields. */
export function refineExploreTokens(
  tokens: readonly Token[],
  filters: ExploreRefinements,
): Token[] {
  if (exploreRefinementError(filters)) return [...tokens];
  const minimum = marketCapBound(filters.minimum);
  const maximum = marketCapBound(filters.maximum);
  return tokens.filter(
    (token) =>
      (!filters.verifiedOnly || token.verified) &&
      (!filters.bondedOnly || token.bonded >= 100) &&
      (minimum === undefined || token.marketCap >= minimum) &&
      (maximum === undefined || token.marketCap <= maximum),
  );
}
