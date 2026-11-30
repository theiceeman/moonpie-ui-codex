const marketCapFormat = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

/** Market caps are USD amounts, including projected demo and local launch values. */
export function tokenPageTitle(
  token?: Readonly<{
    symbol: string;
    marketCap?: number;
  }>,
) {
  if (!token) return "Token not found | MoonPie";
  const symbol = token.symbol.trim() || "Token";
  const cap = token.marketCap;
  const marketCap =
    typeof cap === "number" && Number.isFinite(cap) && cap > 0
      ? cap < 0.01
        ? "<$0.01"
        : marketCapFormat.format(cap)
      : undefined;
  return `${symbol}${marketCap ? ` ${marketCap}` : ""} | MoonPie`;
}
