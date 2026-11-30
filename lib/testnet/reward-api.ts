import type { LeaderboardRow, RewardSettings } from "../creator-reward.ts";
import { fetchTestnetBackend } from "./backend-fetch.ts";
import { requireTestnetApiOrigin } from "./config.ts";

export type TestnetPublicRewards = Readonly<{
  environment: "testnet";
  scope: "programme";
  /** Public metrics do not identify their reward/payment token contract. */
  denomination: "unknown";
  observedAt: string;
  settings?: RewardSettings;
  settingsState: "ready" | "error";
  leaderboard: readonly LeaderboardRow[];
  leaderboardState: "ready" | "error";
  complete: boolean;
  omitted: number;
}>;
const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const integer = (value: unknown, minimum = 0) => {
  if (
    typeof value !== "number" &&
    (typeof value !== "string" || !/^\d+$/.test(value))
  )
    return;
  const result = Number(value);
  return Number.isSafeInteger(result) &&
    result >= minimum &&
    result <= 1_000_000_000
    ? result
    : undefined;
};
/** The service already normalizes these values. Never divide its human amounts by 1e18 again. */
export function parseRewardDecimal(value: unknown): string | undefined {
  if (typeof value === "number") {
    if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER)
      return;
    let text = String(value);
    if (text.includes("e")) {
      const [coefficient, exponent] = text.split("e");
      const [whole, fraction = ""] = coefficient.split(".");
      const digits = whole + fraction;
      const point = whole.length + Number(exponent);
      text =
        point <= 0
          ? `0.${"0".repeat(-point)}${digits}`
          : point >= digits.length
            ? digits + "0".repeat(point - digits.length)
            : `${digits.slice(0, point)}.${digits.slice(point)}`;
    }
    value = text;
  }
  return typeof value === "string" &&
    /^(?:0|[1-9]\d{0,77})(?:\.\d{1,18})?$/.test(value)
    ? value
    : undefined;
}
export function parseTestnetRewardSettings(payload: unknown): RewardSettings {
  const response = record(payload),
    settings = record(response.result);
  if (response.error !== false || response.code !== 200)
    throw Error("Reward settings are unavailable.");
  const referrals = integer(
    settings.min_valid_referrals_no_for_claiming_rewards,
  );
  const volume = parseRewardDecimal(settings.min_volume_for_valid_referral);
  const revenue = parseRewardDecimal(
    settings.min_revenue_earned_before_claiming_rewards,
  );
  if (referrals === undefined || volume === undefined || revenue === undefined)
    throw Error("Reward settings are unavailable.");
  return {
    source: "testnet",
    asset: "Reward units",
    decimals: 18,
    min_valid_referrals_no_for_claiming_rewards: referrals,
    min_volume_for_valid_referral: volume,
    min_revenue_earned_before_claiming_rewards: revenue,
  };
}
export function parseTestnetLeaderboardRow(
  value: unknown,
): LeaderboardRow | undefined {
  const entry = record(value),
    user = record(entry.user);
  const rank = integer(entry.rank, 1),
    count = integer(entry.totalValidReferrals);
  const volume = parseRewardDecimal(entry.referralsTradingVolume),
    referral = parseRewardDecimal(entry.allTimeReferralRevenue),
    trading = parseRewardDecimal(entry.allTimeTradingRevenue);
  if (
    rank === undefined ||
    count === undefined ||
    volume === undefined ||
    referral === undefined ||
    trading === undefined ||
    typeof entry.userId !== "string" ||
    !/^[a-z\d-]{1,100}$/i.test(entry.userId) ||
    typeof user.wallet !== "string" ||
    !/^0x[\da-f]{40}$/i.test(user.wallet) ||
    /^0x0{40}$/i.test(user.wallet)
  )
    return;
  const name =
    typeof user.name === "string" &&
    user.name.trim() &&
    user.name.trim().length <= 80 &&
    !Array.from(user.name).some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
      ? user.name.trim()
      : `${user.wallet.slice(0, 6)}…${user.wallet.slice(-4)}`;
  return {
    rank,
    userId: entry.userId,
    wallet: user.wallet,
    name,
    profileHref: `/profile/${user.wallet}`,
    totalValidReferrals: count,
    referralsTradingVolume: volume,
    allTimeReferralRevenue: referral,
    allTimeTradingRevenue: trading,
  };
}
export function parseTestnetLeaderboardPage(payload: unknown) {
  const response = record(payload);
  if (
    response.error !== false ||
    !Array.isArray(response.data) ||
    response.data.length > 100
  )
    throw Error("Community rankings are currently unavailable.");
  const rows = response.data
    .map(parseTestnetLeaderboardRow)
    .filter((row): row is LeaderboardRow => Boolean(row));
  return {
    rows,
    received: response.data.length,
    omitted: response.data.length - rows.length,
  };
}

/** Only the configured, human-confirmed Testnet origin supplies public programme data. */
export async function readTestnetPublicRewards(
  signal?: AbortSignal,
  options: { fetcher?: typeof fetch; now?: () => string } = {},
): Promise<TestnetPublicRewards> {
  const origin = requireTestnetApiOrigin();
  const fetcher = options.fetcher ?? fetch;
  const bounded = AbortSignal.any([
    ...(signal ? [signal] : []),
    AbortSignal.timeout(12_000),
  ]);
  const read = async (path: string) => {
    const response = await fetchTestnetBackend(fetcher, `${origin}${path}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal: bounded,
    });
    if (!response.ok) throw Error("The reward service is unavailable.");
    const text = await response.text();
    if (text.length > 1_000_000)
      throw Error("The reward response is too large.");
    return JSON.parse(text) as unknown;
  };
  const settings = read("/api/settings/").then(parseTestnetRewardSettings);
  const leaderboard = (async () => {
    const seen = new Set<string>(),
      rows: LeaderboardRow[] = [];
    let omitted = 0,
      complete = false;
    for (let page = 1; page <= 20; page++) {
      let result: ReturnType<typeof parseTestnetLeaderboardPage>;
      try {
        result = parseTestnetLeaderboardPage(
          await read(
            `/api/user-referral/all-time-leaderboard?page=${page}&limit=100`,
          ),
        );
      } catch (error) {
        if (!rows.length) throw error;
        return { rows, omitted, complete: false, failed: true };
      }
      omitted += result.omitted;
      let added = 0;
      for (const row of result.rows) {
        if (seen.has(row.userId)) {
          omitted++;
          continue;
        }
        seen.add(row.userId);
        rows.push(row);
        added++;
      }
      if (result.received < 100) {
        complete = true;
        break;
      }
      if (!added) return { rows, omitted, complete: false, failed: true };
    }
    return { rows, omitted, complete, failed: false };
  })();
  const [settingsResult, leaderboardResult] = await Promise.allSettled([
    settings,
    leaderboard,
  ]);
  if (signal?.aborted) throw signal.reason ?? Error("Reward read cancelled.");
  return {
    environment: "testnet",
    scope: "programme",
    denomination: "unknown",
    observedAt: options.now?.() ?? new Date().toISOString(),
    settings:
      settingsResult.status === "fulfilled" ? settingsResult.value : undefined,
    settingsState: settingsResult.status === "fulfilled" ? "ready" : "error",
    leaderboard:
      leaderboardResult.status === "fulfilled"
        ? leaderboardResult.value.rows
        : [],
    leaderboardState:
      leaderboardResult.status === "fulfilled" &&
      !leaderboardResult.value.failed &&
      leaderboardResult.value.omitted === 0
        ? "ready"
        : "error",
    complete:
      leaderboardResult.status === "fulfilled" &&
      leaderboardResult.value.complete,
    omitted:
      leaderboardResult.status === "fulfilled"
        ? leaderboardResult.value.omitted
        : 0,
  };
}
