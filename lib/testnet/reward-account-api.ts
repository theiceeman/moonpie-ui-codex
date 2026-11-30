import type {
  RewardClaimHistory,
  RewardReferralRow,
} from "../creator-reward.ts";
import { fetchTestnetBackend } from "./backend-fetch.ts";
import { requireTestnetApiOrigin } from "./config.ts";
import { parseRewardDecimal } from "./reward-api.ts";
import type {
  TestnetRewardAccountSnapshot,
  WalletRewardAccount,
} from "./reward-session.ts";

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
const address = (value: unknown): value is string =>
  typeof value === "string" &&
  /^0x[\da-f]{40}$/i.test(value) &&
  !/^0x0{40}$/i.test(value);
const count = (value: unknown) =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
const text = (value: unknown, maximum = 100) =>
  typeof value === "string" &&
  value.length > 0 &&
  value.length <= maximum &&
  !Array.from(value).some(
    (character) =>
      character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
  )
    ? value
    : undefined;
export class RewardApiError extends Error {
  readonly status: 400 | 401 | 503;
  constructor(status: 400 | 401 | 503 = 503) {
    super("The reward service could not complete this request.");
    this.status = status;
  }
}
function envelope(payload: unknown) {
  const value = object(payload);
  if (value.error !== false) throw new RewardApiError();
  return value;
}
export function parseRewardBearer(value: string | null) {
  if (!value || !/^Bearer [\x21-\x7e]{1,4096}$/.test(value))
    throw new RewardApiError(401);
  return value;
}
export function parseRewardIdentity(payload: unknown, expected: string) {
  const user = object(envelope(payload).result);
  const wallet = user.wallet_address ?? user.walletAddress;
  const userId = text(user.unique_id ?? user.uniqueId);
  if (
    !address(expected) ||
    !address(wallet) ||
    expected.toLowerCase() !== wallet.toLowerCase() ||
    !userId
  )
    throw new RewardApiError(401);
  return { account: wallet, userId };
}
export function parseRewardNonce(payload: unknown) {
  const nonce = envelope(payload).result;
  if (typeof nonce !== "string" || !/^[\da-z-]{8,128}$/i.test(nonce))
    throw new RewardApiError();
  return nonce;
}
export function parseRewardAuthentication(payload: unknown, now = Date.now()) {
  const result = object(envelope(payload).result);
  const token = result.token;
  const expires = result.expires_at ?? result.expiresAt;
  const expiresAt = typeof expires === "string" ? Date.parse(expires) : NaN;
  if (
    result.type !== "bearer" ||
    typeof token !== "string" ||
    !/^[\x21-\x7e]{1,4096}$/.test(token) ||
    !Number.isFinite(expiresAt) ||
    expiresAt <= now ||
    expiresAt > now + 3 * 86_400_000
  )
    throw new RewardApiError();
  return { token, expiresAt };
}
export function parseRewardStatus(
  payload: unknown,
  userId: string,
): string | undefined {
  const result = envelope(payload).result;
  if (!Array.isArray(result) || result.length > 1) throw new RewardApiError();
  if (!result.length) return;
  const row = object(result[0]);
  if ((row.user_id ?? row.userId) !== userId) throw new RewardApiError();
  const code = row.referral_code ?? row.referralCode;
  if (typeof code !== "string" || !/^[a-z\d]{3,24}$/i.test(code))
    throw new RewardApiError();
  return code;
}
export function parseRewardRevenue(payload: unknown) {
  const data = object(envelope(payload).data),
    allTime = object(data.allTime),
    current = object(data.current);
  const totalReferrals = count(data.totalReferrals),
    totalValidReferrals = count(data.totalValidReferrals);
  const referralsTradingVolume = parseRewardDecimal(
      data.referralsTradingVolume,
    ),
    totalRevenueClaimed = parseRewardDecimal(data.totalRevenueClaimed),
    currentClaimableRevenue = parseRewardDecimal(data.currentClaimableRevenue);
  const total = parseRewardDecimal(allTime.totalRevenue),
    trading = parseRewardDecimal(allTime.tradingRevenue),
    referral = parseRewardDecimal(allTime.referralRevenue);
  const currentTrading = parseRewardDecimal(current.tradingRevenue),
    currentReferral = parseRewardDecimal(current.referralRevenue);
  if (
    totalReferrals === undefined ||
    totalValidReferrals === undefined ||
    totalValidReferrals > totalReferrals ||
    ![
      referralsTradingVolume,
      totalRevenueClaimed,
      currentClaimableRevenue,
      total,
      trading,
      referral,
      currentTrading,
      currentReferral,
    ].every((value) => value !== undefined)
  )
    throw new RewardApiError();
  return {
    totalReferrals,
    totalValidReferrals,
    referralsTradingVolume,
    totalRevenueClaimed,
    currentClaimableRevenue,
    allTime: {
      totalRevenue: total,
      tradingRevenue: trading,
      referralRevenue: referral,
    },
    current: {
      tradingRevenue: currentTrading,
      referralRevenue: currentReferral,
    },
  };
}
export function parseRewardReferrals(
  payload: unknown,
): readonly RewardReferralRow[] {
  const data = envelope(payload).data;
  if (!Array.isArray(data) || data.length > 100) throw new RewardApiError();
  return data.map((value) => {
    const row = object(value),
      user = object(row.user),
      tier = object(row.tier);
    const userId = text(row.userId),
      wallet = user.wallet;
    const volume = parseRewardDecimal(row.allTimeTradingVolume),
      revenue = parseRewardDecimal(row.totalRevenueEarnedForReferrer);
    if (
      !userId ||
      !address(wallet) ||
      typeof row.isValid !== "boolean" ||
      volume === undefined ||
      revenue === undefined
    )
      throw new RewardApiError();
    const name =
      text(user.username, 80) ?? `${wallet.slice(0, 6)}…${wallet.slice(-4)}`;
    let parsedTier: RewardReferralRow["tier"];
    if (row.tier !== null && row.tier !== undefined) {
      const tierName = text(tier.name, 80),
        minimum = parseRewardDecimal(tier.min_trade_volume),
        maximum = parseRewardDecimal(tier.max_trade_volume),
        referrer = parseRewardDecimal(tier.percentage_for_referrer),
        trader = parseRewardDecimal(tier.percentage_for_trader);
      if (
        !tierName ||
        minimum === undefined ||
        maximum === undefined ||
        referrer === undefined ||
        trader === undefined ||
        Number(referrer) > 100 ||
        Number(trader) > 100
      )
        throw new RewardApiError();
      parsedTier = {
        name: tierName,
        min_trade_volume: minimum,
        max_trade_volume: maximum,
        percentage_for_referrer: referrer,
        percentage_for_trader: trader,
      };
    }
    return {
      userId,
      wallet,
      name,
      profileHref: `/profile/${wallet}`,
      isValid: row.isValid,
      allTimeTradingVolume: volume,
      totalRevenueEarnedForReferrer: revenue,
      tier: parsedTier,
    };
  });
}
export function parseRewardClaims(
  payload: unknown,
  account: string,
  now = Date.now(),
): readonly RewardClaimHistory[] {
  const rows = object(envelope(payload).result).claimsHistory;
  if (!Array.isArray(rows) || rows.length > 1000) throw new RewardApiError();
  return rows.map((value) => {
    const row = object(value),
      id = text(typeof row.id === "number" ? String(row.id) : row.id);
    const amount = parseRewardDecimal(row.amount_claimed),
      createdAt =
        typeof row.created_at === "string" ? Date.parse(row.created_at) : NaN;
    if (
      !id ||
      amount === undefined ||
      !Number.isFinite(createdAt) ||
      createdAt <= 0 ||
      createdAt > now ||
      !address(row.user_id) ||
      row.user_id.toLowerCase() !== account.toLowerCase()
    )
      throw new RewardApiError();
    // The service records a claim amount/date, but supplies neither a receipt nor its token contract.
    return {
      id,
      amount,
      createdAt,
      source: "wallet" as const,
      status: "recorded" as const,
    };
  });
}
type Fetcher = typeof fetch;
async function service(path: string, init: RequestInit, fetcher: Fetcher) {
  const response = await fetchTestnetBackend(
    fetcher,
    `${requireTestnetApiOrigin()}/api/${path}`,
    {
      ...init,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    },
  );
  if (!response.ok)
    throw new RewardApiError(
      response.status === 401 || response.status === 403 ? 401 : 503,
    );
  const value: unknown = await response.json();
  envelope(value);
  return value;
}
const boundedSignal = (signal: AbortSignal) =>
  AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
export async function createRewardNonce(
  account: string,
  signal: AbortSignal,
  fetcher: Fetcher = fetch,
) {
  if (!address(account)) throw new RewardApiError(400);
  return parseRewardNonce(
    await service(
      "auth/get-nonce",
      {
        method: "POST",
        signal: boundedSignal(signal),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walletAddress: account }),
      },
      fetcher,
    ),
  );
}
export async function authenticateRewardWallet(
  account: string,
  signature: string,
  signal: AbortSignal,
  fetcher: Fetcher = fetch,
  referredByCode?: string,
) {
  if (
    !address(account) ||
    !/^0x[\da-f]{130}$/i.test(signature) ||
    (referredByCode !== undefined &&
      (!/^[a-z\d]{3,24}$/i.test(referredByCode) ||
        referredByCode.toUpperCase() === "MOONPIEDEMO"))
  )
    throw new RewardApiError(400);
  const budget = boundedSignal(signal);
  const auth = parseRewardAuthentication(
    await service(
      "auth/verify-nonce",
      {
        method: "POST",
        signal: budget,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          walletAddress: account,
          signature,
          ...(referredByCode ? { referredByCode } : {}),
        }),
      },
      fetcher,
    ),
  );
  const identity = parseRewardIdentity(
    await service(
      "user/me",
      {
        method: "GET",
        signal: budget,
        headers: { Authorization: `Bearer ${auth.token}` },
      },
      fetcher,
    ),
    account,
  );
  return { ...auth, account: identity.account };
}
export async function readTestnetRewardAccount(
  account: string,
  authorization: string,
  signal: AbortSignal,
  fetcher: Fetcher = fetch,
): Promise<TestnetRewardAccountSnapshot> {
  const headers = { Authorization: parseRewardBearer(authorization) },
    budget = boundedSignal(signal);
  const identity = parseRewardIdentity(
    await service(
      "user/me",
      { method: "GET", headers, signal: budget },
      fetcher,
    ),
    account,
  );
  const get = (path: string) =>
    service(path, { method: "GET", headers, signal: budget }, fetcher);
  const [status, revenue, referrals, claims] = await Promise.allSettled([
    get("user-referral/status").then((value) =>
      parseRewardStatus(value, identity.userId),
    ),
    get("user-referral/revenue-overview").then(parseRewardRevenue),
    (async () => {
      const rows: RewardReferralRow[] = [],
        ids = new Set<string>();
      for (let page = 1; page <= 10; page++) {
        const next = parseRewardReferrals(
          await get(`user-referral/view-referrals?page=${page}&limit=100`),
        );
        for (const row of next) {
          if (ids.has(row.userId)) throw new RewardApiError();
          ids.add(row.userId);
          rows.push(row);
        }
        if (next.length < 100) return { rows, complete: true };
      }
      return { rows, complete: false };
    })(),
    get("user-referral/claims-history").then((value) =>
      parseRewardClaims(value, identity.account),
    ),
  ]);
  signal.throwIfAborted();
  if (
    [status, revenue, referrals, claims].some(
      (result) =>
        result.status === "rejected" &&
        result.reason instanceof RewardApiError &&
        result.reason.status === 401,
    )
  )
    throw new RewardApiError(401);
  const data: WalletRewardAccount = {
    source: "wallet",
    account: identity.account,
    revision: Date.now(),
    allTime: {},
    current: {},
    ...(revenue.status === "fulfilled" ? revenue.value : {}),
    referralCode: status.status === "fulfilled" ? status.value : undefined,
    referrals: referrals.status === "fulfilled" ? referrals.value.rows : [],
    claimHistory: claims.status === "fulfilled" ? claims.value : [],
  };
  return {
    environment: "testnet",
    scope: "programme",
    denomination: "unknown",
    observedAt: new Date().toISOString(),
    account: data,
    statusState: status.status === "fulfilled" ? "ready" : "error",
    revenueState: revenue.status === "fulfilled" ? "ready" : "error",
    referralsState: referrals.status === "fulfilled" ? "ready" : "error",
    claimsState: claims.status === "fulfilled" ? "ready" : "error",
    referralsComplete:
      referrals.status === "fulfilled" && referrals.value.complete,
  };
}
export async function changeTestnetReferralCode(
  account: string,
  referralCode: string,
  authorization: string,
  signal: AbortSignal,
  fetcher: Fetcher = fetch,
) {
  if (!address(account) || !/^[a-z\d]{3,24}$/i.test(referralCode))
    throw new RewardApiError(400);
  const budget = boundedSignal(signal),
    headers = {
      Authorization: parseRewardBearer(authorization),
      "Content-Type": "application/json",
    };
  const identity = parseRewardIdentity(
    await service(
      "user/me",
      { method: "GET", signal: budget, headers },
      fetcher,
    ),
    account,
  );
  const result = object(
    envelope(
      await service(
        "user-referral/update-code",
        {
          method: "POST",
          signal: budget,
          headers,
          body: JSON.stringify({ referralCode }),
        },
        fetcher,
      ),
    ).result,
  );
  if (result.referralCode !== referralCode) throw new RewardApiError();
  return { account: identity.account, referralCode };
}
