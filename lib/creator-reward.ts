import { bridgeAmountFromUnits, bridgeAmountToUnits } from "./bridge-amount.ts";
import type { BridgeTransactionReference } from "./bridge-receipt.ts";
import { isDemoWalletAccount } from "./demo-wallet-identities.ts";

export type RewardAmount = string;
export type RewardSource = "demo" | "wallet" | "public";
export type RewardScenario =
  | "ready"
  | "ineligible"
  | "empty"
  | "loading"
  | "error";

/** Human-unit programme amounts, not raw ERC20 balances or contract integers. */
export type RewardSettings = Readonly<
  {
    decimals: number;
    min_valid_referrals_no_for_claiming_rewards: number;
    min_volume_for_valid_referral: RewardAmount;
    min_revenue_earned_before_claiming_rewards: RewardAmount;
  } & (
    | { source: "demo"; asset: "xRWA" }
    | { source: "testnet"; asset: "Reward units" }
  )
>;

export type LeaderboardRow = Readonly<{
  rank: number;
  userId: string;
  wallet: string;
  name: string;
  profileHref: string;
  totalValidReferrals: number;
  referralsTradingVolume: RewardAmount;
  allTimeReferralRevenue: RewardAmount;
  allTimeTradingRevenue: RewardAmount;
}>;

export type RewardReferralRow = Readonly<{
  userId: string;
  wallet: string;
  name: string;
  profileHref: string;
  isValid: boolean;
  allTimeTradingVolume: RewardAmount;
  totalRevenueEarnedForReferrer: RewardAmount;
  tier?: Readonly<{
    name: string;
    min_trade_volume: RewardAmount;
    max_trade_volume: RewardAmount;
    percentage_for_referrer: string;
    percentage_for_trader: string;
  }>;
}>;

export type RewardClaimHistory = Readonly<
  {
    id: string;
    amount: RewardAmount;
    createdAt: number;
    status: "confirmed" | "recorded";
  } & (
    | { source: "demo"; transaction?: never }
    | { source: "wallet"; transaction?: BridgeTransactionReference }
  )
>;

export type RewardAccount = Readonly<{
  source: "demo";
  account: string;
  revision: number;
  referralCode: string;
  totalReferrals: number;
  totalValidReferrals: number;
  referralsTradingVolume: RewardAmount;
  allTime: Readonly<{
    totalRevenue: RewardAmount;
    tradingRevenue: RewardAmount;
    referralRevenue: RewardAmount;
  }>;
  current: Readonly<{
    tradingRevenue: RewardAmount;
    referralRevenue: RewardAmount;
  }>;
  totalRevenueClaimed: RewardAmount;
  currentClaimableRevenue: RewardAmount;
  referrals: readonly RewardReferralRow[];
  claimHistory: readonly RewardClaimHistory[];
  position: LeaderboardRow;
}>;

export type RewardClaimContext = Readonly<{
  source: RewardSource;
  account?: string;
  sessionKey: string;
  network: string;
  generation: number;
  authenticated: boolean;
}>;

export type RewardClaimReview = Readonly<{
  id: string;
  source: "demo";
  account: string;
  sessionKey: string;
  network: "assetchain";
  generation: number;
  bookRevision: number;
  amount: RewardAmount;
  createdAt: number;
}>;

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TEN = BigInt(10);

function units(amount: RewardAmount, decimals: number) {
  return bridgeAmountToUnits(amount, decimals);
}

/** Rounded display only. Review and ledger amounts retain every source digit. */
export function formatRewardAmount(
  value: RewardAmount | undefined,
  {
    maximumFractionDigits = 2,
    minimumFractionDigits = 0,
  }: { maximumFractionDigits?: number; minimumFractionDigits?: number } = {},
) {
  if (
    typeof value !== "string" ||
    !/^\d+(?:\.\d+)?$/.test(value) ||
    value.length > 512 ||
    !Number.isInteger(maximumFractionDigits) ||
    !Number.isInteger(minimumFractionDigits) ||
    maximumFractionDigits < 0 ||
    maximumFractionDigits > 18 ||
    minimumFractionDigits < 0 ||
    minimumFractionDigits > maximumFractionDigits
  )
    return "—";
  const [whole, fraction = ""] = value.split(".");
  const factor = TEN ** BigInt(maximumFractionDigits);
  const fractionUnits = fraction
    .slice(0, maximumFractionDigits)
    .padEnd(maximumFractionDigits, "0");
  const roundUp = Number(fraction[maximumFractionDigits] ?? "0") >= 5;
  const rounded =
    BigInt(whole) * factor +
    BigInt(fractionUnits || "0") +
    (roundUp ? ONE : ZERO);
  const grouped = (rounded / factor)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const remainder = (rounded % factor)
    .toString()
    .padStart(maximumFractionDigits, "0");
  const trimmed = remainder
    .replace(/0+$/, "")
    .padEnd(minimumFractionDigits, "0");
  return trimmed ? `${grouped}.${trimmed}` : grouped;
}

function progress(current: bigint, minimum: bigint) {
  if (minimum === ZERO || current >= minimum) return 100;
  return Number((current * BigInt(10000)) / minimum) / 100;
}

/** Matches the active V1 >= checks; claimable is deliberately a separate field. */
export function rewardEligibility(
  account: Pick<
    RewardAccount,
    "current" | "currentClaimableRevenue" | "totalValidReferrals"
  >,
  settings: RewardSettings,
) {
  const decimalsValid =
    Number.isInteger(settings.decimals) &&
    settings.decimals >= 0 &&
    settings.decimals <= 36;
  const displayDecimals = decimalsValid ? settings.decimals : 0;
  const trading = units(account.current.tradingRevenue, settings.decimals);
  const referral = units(account.current.referralRevenue, settings.decimals);
  const minimum = units(
    settings.min_revenue_earned_before_claiming_rewards,
    settings.decimals,
  );
  const claimable = units(account.currentClaimableRevenue, settings.decimals);
  const valid =
    decimalsValid &&
    trading !== undefined &&
    referral !== undefined &&
    minimum !== undefined &&
    claimable !== undefined &&
    Number.isSafeInteger(account.totalValidReferrals) &&
    account.totalValidReferrals >= 0 &&
    Number.isSafeInteger(
      settings.min_valid_referrals_no_for_claiming_rewards,
    ) &&
    settings.min_valid_referrals_no_for_claiming_rewards >= 0;
  const total = (trading ?? ZERO) + (referral ?? ZERO);
  const revenueMet = valid && total >= (minimum ?? ZERO);
  const referralsMet =
    valid &&
    account.totalValidReferrals >=
      settings.min_valid_referrals_no_for_claiming_rewards;
  const hasClaimableRevenue = valid && (claimable ?? ZERO) > ZERO;
  return Object.freeze({
    valid,
    revenueMet,
    referralsMet,
    hasClaimableRevenue,
    canClaim: revenueMet && referralsMet && hasClaimableRevenue,
    currentRevenue: bridgeAmountFromUnits(total, displayDecimals),
    revenueRemaining: bridgeAmountFromUnits(
      total >= (minimum ?? ZERO) ? ZERO : (minimum ?? ZERO) - total,
      displayDecimals,
    ),
    referralsRemaining: valid
      ? Math.max(
          settings.min_valid_referrals_no_for_claiming_rewards -
            account.totalValidReferrals,
          0,
        )
      : 0,
    revenueProgress: valid ? progress(total, minimum ?? ZERO) : 0,
    referralProgress: valid
      ? progress(
          BigInt(account.totalValidReferrals),
          BigInt(settings.min_valid_referrals_no_for_claiming_rewards),
        )
      : 0,
  });
}

const issuedReviews = new WeakMap<
  RewardClaimReview,
  Readonly<{ book: RewardAccount; settingsKey: string }>
>();
const settledBooks = new WeakSet<RewardAccount>();
let reviewSerial = 0;

function settingsKey(settings: RewardSettings) {
  return JSON.stringify(settings);
}

function contextAllowsClaim(book: RewardAccount, context: RewardClaimContext) {
  return (
    book.source === "demo" &&
    context.source === "demo" &&
    isDemoWalletAccount(book.account) &&
    context.account?.toLowerCase() === book.account.toLowerCase() &&
    context.network === "assetchain" &&
    context.authenticated &&
    Number.isSafeInteger(context.generation) &&
    context.generation >= 0 &&
    !!context.sessionKey
  );
}

export function createRewardClaimReview(
  book: RewardAccount,
  context: RewardClaimContext,
  settings: RewardSettings,
  now = Date.now(),
): RewardClaimReview | undefined {
  if (
    settledBooks.has(book) ||
    settings.source !== "demo" ||
    !contextAllowsClaim(book, context) ||
    !rewardEligibility(book, settings).canClaim ||
    !Number.isSafeInteger(now) ||
    now < 0
  )
    return undefined;
  const available = units(book.currentClaimableRevenue, settings.decimals);
  const trading = units(book.current.tradingRevenue, settings.decimals);
  const referral = units(book.current.referralRevenue, settings.decimals);
  // Demo books model claimable as a settled subset of current earnings.
  if (
    available === undefined ||
    trading === undefined ||
    referral === undefined ||
    available > trading + referral
  )
    return undefined;
  const review: RewardClaimReview = Object.freeze({
    id: `demo-reward-review-${++reviewSerial}`,
    source: "demo",
    account: book.account,
    sessionKey: context.sessionKey,
    network: "assetchain",
    generation: context.generation,
    bookRevision: book.revision,
    amount: book.currentClaimableRevenue,
    createdAt: now,
  });
  issuedReviews.set(
    review,
    Object.freeze({ book, settingsKey: settingsKey(settings) }),
  );
  return review;
}

export function isRewardClaimReviewCurrent(
  review: RewardClaimReview,
  book: RewardAccount,
  context: RewardClaimContext,
  settings: RewardSettings,
) {
  const issued = issuedReviews.get(review);
  return (
    !!issued &&
    !settledBooks.has(book) &&
    issued.book === book &&
    issued.settingsKey === settingsKey(settings) &&
    contextAllowsClaim(book, context) &&
    review.account === book.account &&
    review.sessionKey === context.sessionKey &&
    review.network === context.network &&
    review.generation === context.generation &&
    review.bookRevision === book.revision &&
    review.amount === book.currentClaimableRevenue &&
    rewardEligibility(book, settings).canClaim
  );
}

/** Only invoke after the simulated confirmed outcome; no tx hash or live balance is invented. */
export function settleRewardClaim(
  review: RewardClaimReview,
  book: RewardAccount,
  context: RewardClaimContext,
  settings: RewardSettings,
  now = Date.now(),
): RewardAccount | undefined {
  if (
    !isRewardClaimReviewCurrent(review, book, context, settings) ||
    !Number.isSafeInteger(now) ||
    now < review.createdAt
  )
    return undefined;
  const amount = units(review.amount, settings.decimals);
  const trading = units(book.current.tradingRevenue, settings.decimals);
  const referral = units(book.current.referralRevenue, settings.decimals);
  const claimed = units(book.totalRevenueClaimed, settings.decimals);
  if (
    amount === undefined ||
    trading === undefined ||
    referral === undefined ||
    claimed === undefined ||
    amount > trading + referral
  )
    return undefined;
  // Fixture bookkeeping only: retain any nonclaimable accrual, using an exact split.
  const tradingPaid = (amount * trading) / (trading + referral);
  const referralPaid = amount - tradingPaid;
  const next: RewardAccount = Object.freeze({
    ...book,
    revision: book.revision + 1,
    current: Object.freeze({
      tradingRevenue: bridgeAmountFromUnits(
        trading - tradingPaid,
        settings.decimals,
      ),
      referralRevenue: bridgeAmountFromUnits(
        referral - referralPaid,
        settings.decimals,
      ),
    }),
    currentClaimableRevenue: "0",
    totalRevenueClaimed: bridgeAmountFromUnits(
      claimed + amount,
      settings.decimals,
    ),
    claimHistory: Object.freeze([
      Object.freeze({
        id: `demo-claim-${review.id}`,
        amount: review.amount,
        createdAt: now,
        status: "confirmed" as const,
        source: "demo" as const,
      }),
      ...book.claimHistory,
    ]),
  });
  issuedReviews.delete(review);
  settledBooks.add(book);
  return next;
}
