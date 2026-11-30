import { Tokens } from "../constants/index.ts";
import type {
  LeaderboardRow,
  RewardAccount,
  RewardScenario,
  RewardSettings,
} from "./creator-reward.ts";
import {
  DEMO_WALLET_ACCOUNTS,
  isDemoWalletAccount,
} from "./demo-wallet-identities.ts";
import { defaultPublicCreatorName } from "./profile-default-name.ts";

/** Illustrative service inputs, never production rates, decimals or entitlement. */
export const CREATOR_REWARD_DEMO_SETTINGS: RewardSettings = Object.freeze({
  source: "demo",
  asset: "xRWA",
  decimals: 18,
  min_valid_referrals_no_for_claiming_rewards: 3,
  min_volume_for_valid_referral: "100",
  min_revenue_earned_before_claiming_rewards: "100",
});

const creators = [
  ...new Map(
    Tokens.filter((token) => /^0x[\da-f]{40}$/i.test(token.owner)).map(
      (token) => [token.owner.toLowerCase(), token],
    ),
  ).values(),
];

/** Explicit ordered fictional snapshot. Never sort it by a presumed backend formula. */
export const CREATOR_REWARD_DEMO_LEADERBOARD: readonly LeaderboardRow[] =
  Object.freeze(
    creators.map((creator, index) =>
      Object.freeze({
        rank: index + 1,
        userId: `demo-ranked-${index + 1}`,
        wallet: creator.owner.toLowerCase(),
        name:
          defaultPublicCreatorName(creator.owner) ?? `MoonPeep${index + 11}`,
        profileHref: `/profile/${creator.owner.toLowerCase()}`,
        totalValidReferrals: Math.max(98 - index * 5, 1),
        referralsTradingVolume:
          ["246810.5", "193540.75", "145820.25"][index] ??
          `${125000 - index * 3500}.5`,
        allTimeReferralRevenue:
          ["12345.75", "9810.5", "7342.25"][index] ??
          `${6500 - index * 190}.25`,
        allTimeTradingRevenue: `${1500 - index * 30}.5`,
      }),
    ),
  );

export function createDemoRewardAccount(
  account: string | undefined,
  scenario: RewardScenario = "ready",
  now = Date.now(),
): RewardAccount | undefined {
  if (
    !isDemoWalletAccount(account) ||
    !Number.isSafeInteger(now) ||
    now < 0 ||
    !["ready", "ineligible", "empty", "loading", "error"].includes(scenario)
  )
    return undefined;
  const address = account.toLowerCase();
  const empty = scenario === "empty";
  const ineligible = scenario === "ineligible";
  const current = empty
    ? { tradingRevenue: "0", referralRevenue: "0" }
    : ineligible
      ? { tradingRevenue: "6.25", referralRevenue: "9.75" }
      : { tradingRevenue: "42.5", referralRevenue: "157.75" };
  const allTime = empty
    ? { totalRevenue: "0", tradingRevenue: "0", referralRevenue: "0" }
    : ineligible
      ? { totalRevenue: "16", tradingRevenue: "6.25", referralRevenue: "9.75" }
      : {
          totalRevenue: "1000.25",
          tradingRevenue: "200",
          referralRevenue: "800.25",
        };
  const totalValidReferrals = empty ? 0 : ineligible ? 2 : 7;
  const referrals = empty
    ? []
    : creators.slice(0, 7).map((creator, index) =>
        Object.freeze({
          userId: `demo-referral-${index + 1}`,
          wallet: creator.owner.toLowerCase(),
          name: CREATOR_REWARD_DEMO_LEADERBOARD[index].name,
          profileHref: `/profile/${creator.owner.toLowerCase()}`,
          isValid: index < totalValidReferrals,
          allTimeTradingVolume:
            ineligible && index >= totalValidReferrals
              ? "0"
              : ["6250", "5100", "3825", "2400", "1500", "1000", "500"][index],
          totalRevenueEarnedForReferrer: ineligible
            ? ["5.25", "4.5", "0", "0", "0", "0", "0"][index]
            : ["250", "200", "150", "100", "50", "30", "20.25"][index],
          tier: Object.freeze({
            name:
              ineligible && index >= totalValidReferrals
                ? "Not active"
                : index < 3
                  ? "Orbit"
                  : "Lift-off",
            min_trade_volume:
              ineligible && index >= totalValidReferrals
                ? "0"
                : index < 3
                  ? "3000"
                  : "0",
            max_trade_volume:
              ineligible && index >= totalValidReferrals
                ? "99.999999999999999999"
                : index < 3
                  ? "10000"
                  : "2999.999999999999999999",
            percentage_for_referrer:
              ineligible && index >= totalValidReferrals
                ? "0"
                : index < 3
                  ? "10"
                  : "5",
            percentage_for_trader:
              ineligible && index >= totalValidReferrals
                ? "0"
                : index < 3
                  ? "5"
                  : "2.5",
          }),
        }),
      );
  const referralCode =
    address === DEMO_WALLET_ACCOUNTS.okx
      ? "MOONPIEDEMO"
      : address === DEMO_WALLET_ACCOUNTS.metamask
        ? "MOONPIEMETA"
        : "MOONPIEBRAVE";
  return Object.freeze({
    source: "demo",
    account: address,
    revision: 0,
    referralCode,
    totalReferrals: empty ? 0 : 7,
    totalValidReferrals,
    referralsTradingVolume: empty ? "0" : ineligible ? "11350" : "20575",
    allTime: Object.freeze(allTime),
    current: Object.freeze(current),
    totalRevenueClaimed: empty || ineligible ? "0" : "800",
    currentClaimableRevenue: empty ? "0" : ineligible ? "16" : "200.25",
    referrals: Object.freeze(referrals),
    claimHistory: Object.freeze(
      empty || ineligible
        ? []
        : [
            Object.freeze({
              id: `demo-history-${address}-2`,
              amount: "500",
              createdAt: Math.max(0, now - 2 * 86400000),
              status: "confirmed" as const,
              source: "demo" as const,
            }),
            Object.freeze({
              id: `demo-history-${address}-1`,
              amount: "300",
              createdAt: Math.max(0, now - 5 * 86400000),
              status: "confirmed" as const,
              source: "demo" as const,
            }),
          ],
    ),
    position: Object.freeze({
      rank: 24,
      userId: `demo-self-${address}`,
      wallet: address,
      name: "You",
      profileHref: `/profile/${address}`,
      totalValidReferrals,
      referralsTradingVolume: empty ? "0" : ineligible ? "11350" : "20575",
      allTimeReferralRevenue: allTime.referralRevenue,
      allTimeTradingRevenue: allTime.tradingRevenue,
    }),
  });
}

/** Local preview edit only. Availability/uniqueness still requires the real service. */
export function updateDemoRewardReferralCode(
  book: RewardAccount,
  rawCode: string,
): RewardAccount | undefined {
  if (
    typeof rawCode !== "string" ||
    !/^[A-Za-z0-9_-]{3,32}$/.test(rawCode) ||
    !isDemoWalletAccount(book.account) ||
    book.source !== "demo"
  )
    return undefined;
  if (rawCode === book.referralCode) return book;
  return Object.freeze({
    ...book,
    referralCode: rawCode,
    revision: book.revision + 1,
  });
}
