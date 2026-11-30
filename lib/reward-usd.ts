/** Existing V1 referral settings; this is a reference rate, not a swap quote. */
export const REWARD_USD_SETTINGS_URL = "https://api.moonpie.fun/api/settings";
export const REWARD_USD_CACHE_MS = 60_000;

export type RewardUsdRate = Readonly<{
  usdPerXrwa: number;
  fetchedAt: number;
}>;

export function parseRewardUsdRate(
  response: unknown,
  fetchedAt: number,
): RewardUsdRate | undefined {
  if (!Number.isSafeInteger(fetchedAt) || fetchedAt < 1) return;
  if (typeof response !== "object" || response === null) return;
  const envelope = response as Record<string, unknown>;
  if (envelope.error !== false || envelope.code !== 200) return;
  if (typeof envelope.result !== "object" || envelope.result === null) return;
  const price = (envelope.result as Record<string, unknown>).rwa_to_usd_price;
  if (typeof price !== "number" || !Number.isFinite(price) || price <= 0)
    return;
  return Object.freeze({ usdPerXrwa: price, fetchedAt });
}

export function isRewardUsdRateFresh(rate: RewardUsdRate, now = Date.now()) {
  return now >= rate.fetchedAt && now - rate.fetchedAt < REWARD_USD_CACHE_MS;
}

/** A later subscriber shares the original expiry instead of extending the cache. */
export function rewardUsdRefreshDelay(
  rate: RewardUsdRate | undefined,
  now = Date.now(),
): number {
  if (!rate) return REWARD_USD_CACHE_MS;
  return isRewardUsdRateFresh(rate, now)
    ? rate.fetchedAt + REWARD_USD_CACHE_MS - now
    : 0;
}

function decimal(value: number | string) {
  const [mantissa, exponent = "0"] = value.toString().split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  return {
    coefficient: BigInt(whole + fraction),
    scale: fraction.length - Number(exponent),
  };
}

/** Decimal multiplication and cent rounding; never invent a value for invalid data. */
export function estimateRewardUsd(
  xrwaAmount: number | string,
  usdPerXrwa: number,
): { amount: number; belowCent: boolean } | undefined {
  if (
    (typeof xrwaAmount === "number"
      ? !Number.isFinite(xrwaAmount) || xrwaAmount < 0
      : xrwaAmount.length > 100 || !/^\d+(?:\.\d+)?$/.test(xrwaAmount)) ||
    !Number.isFinite(usdPerXrwa) ||
    usdPerXrwa <= 0
  )
    return;
  const a = decimal(xrwaAmount);
  const b = decimal(usdPerXrwa);
  const product = a.coefficient * b.coefficient;
  const shift = 2 - a.scale - b.scale;
  const divisor = shift < 0 ? BigInt(10) ** BigInt(-shift) : BigInt(1);
  const cents =
    shift >= 0
      ? product * BigInt(10) ** BigInt(shift)
      : (product + divisor / BigInt(2)) / divisor;
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) return;
  return {
    amount: Number(cents) / 100,
    belowCent: product > BigInt(0) && cents === BigInt(0),
  };
}
