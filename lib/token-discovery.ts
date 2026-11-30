import type { Token } from "@/constants/types";

export const tokenFilters = [
  "all",
  "new",
  "featured",
  "bonded",
  "verified",
] as const;
export const tokenSorts = [
  "default",
  "market-cap-desc",
  "market-cap-asc",
] as const;
export type TokenFilter = (typeof tokenFilters)[number];
export type TokenSort = (typeof tokenSorts)[number];

export function discoverTokens(
  tokens: readonly Token[],
  query: string,
  filter: TokenFilter,
  sort: TokenSort,
): Token[] {
  const search = query.trim().toLowerCase();
  const results = tokens.filter((token) => {
    const matchesSearch = [
      token.name,
      token.symbol,
      token.description,
      token.owner,
    ].some((value) => value.toLowerCase().includes(search));
    const matchesFilter =
      filter === "featured"
        ? typeof token.featured !== "boolean" || token.featured
        : filter === "bonded"
          ? token.bonded >= 100
          : filter === "verified"
            ? token.verified
            : true;
    return matchesSearch && matchesFilter;
  });
  if (sort !== "default")
    return results.sort((a, b) =>
      sort === "market-cap-desc"
        ? b.marketCap - a.marketCap
        : a.marketCap - b.marketCap,
    );
  if (filter === "new")
    return results.sort(
      (a, b) =>
        (b.createdAt ? Date.parse(b.createdAt) : 0) -
        (a.createdAt ? Date.parse(a.createdAt) : 0),
    );
  return results;
}
