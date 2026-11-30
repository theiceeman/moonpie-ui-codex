import assert from "node:assert/strict";
import { test } from "node:test";
import { bridgeAmountToUnits } from "../lib/bridge-amount.ts";
import {
  createRewardClaimReview,
  formatRewardAmount,
  isRewardClaimReviewCurrent,
  rewardEligibility,
  settleRewardClaim,
} from "../lib/creator-reward.ts";
import {
  CREATOR_REWARD_DEMO_LEADERBOARD,
  createDemoRewardAccount,
  CREATOR_REWARD_DEMO_SETTINGS as settings,
  updateDemoRewardReferralCode,
} from "../lib/creator-reward-demo.ts";
import { DEMO_WALLET_ACCOUNTS } from "../lib/demo-wallet-identities.ts";
import {
  createDemoVerification,
  demoSessionAuthenticated,
} from "../lib/launchpad-demo-session.ts";

const now = 1780000000000;
const seed = (account = DEMO_WALLET_ACCOUNTS.okx, scenario = "ready") =>
  createDemoRewardAccount(account, scenario, now);
const context = (extra = {}) => ({
  source: "demo",
  account: DEMO_WALLET_ACCOUNTS.okx,
  sessionKey: "sample:okx:1",
  network: "assetchain",
  generation: 1,
  authenticated: true,
  ...extra,
});

test("public Testnet policy cannot issue or settle a Demo reward claim", () => {
  assert.equal(
    createRewardClaimReview(
      seed(),
      context(),
      { ...settings, source: "testnet" },
      now,
    ),
    undefined,
  );
});

test("reward display rounds exact decimals without float tails or unsafe integer conversion", () => {
  assert.equal(formatRewardAmount("8662.499999999999999999"), "8,662.5");
  assert.equal(
    formatRewardAmount("999999999999999999999.995"),
    "1,000,000,000,000,000,000,000",
  );
  assert.equal(
    formatRewardAmount("0.000000000000000001", { maximumFractionDigits: 18 }),
    "0.000000000000000001",
  );
  assert.equal(formatRewardAmount("2", { minimumFractionDigits: 2 }), "2.00");
  assert.equal(formatRewardAmount("9.5", { maximumFractionDigits: 0 }), "10");
  for (const invalid of ["NaN", "-1", "1e5", "1,000", " 2", "0.", ""])
    assert.equal(formatRewardAmount(invalid), "—");
});

test("eligibility matches both inclusive V1 thresholds using exact units", () => {
  const book = {
    ...seed(),
    totalValidReferrals: 3,
    current: { tradingRevenue: "0.1", referralRevenue: "0.2" },
    currentClaimableRevenue: "0.3",
  };
  const policy = {
    ...settings,
    min_revenue_earned_before_claiming_rewards: "0.3",
  };
  const eligibility = rewardEligibility(book, policy);
  assert.equal(eligibility.canClaim, true);
  assert.equal(eligibility.currentRevenue, "0.3");
  assert.equal(eligibility.revenueRemaining, "0");
  assert.equal(eligibility.revenueProgress, 100);
  assert.equal(eligibility.referralProgress, 100);
  assert.equal(
    rewardEligibility({ ...book, totalValidReferrals: 2 }, policy).canClaim,
    false,
  );
  assert.equal(
    rewardEligibility(book, {
      ...policy,
      min_revenue_earned_before_claiming_rewards: "0.300000000000000001",
    }).canClaim,
    false,
  );
});

test("current accrued revenue and claimable remain distinct, including a zero available balance", () => {
  const book = { ...seed(), currentClaimableRevenue: "20.000000000000000001" };
  const eligibility = rewardEligibility(book, settings);
  assert.equal(eligibility.currentRevenue, "200.25");
  assert.equal(eligibility.canClaim, true);
  const review = createRewardClaimReview(book, context(), settings, now);
  assert.equal(review.amount, "20.000000000000000001");
  const zero = rewardEligibility(
    { ...book, currentClaimableRevenue: "0" },
    settings,
  );
  assert.equal(zero.revenueMet, true);
  assert.equal(zero.hasClaimableRevenue, false);
  assert.equal(zero.canClaim, false);
});

test("malformed money and unavailable settings never qualify", () => {
  for (const minimum of ["bad", "-1", "1e-8", "1.0000000000000000001"])
    assert.equal(
      rewardEligibility(seed(), {
        ...settings,
        min_revenue_earned_before_claiming_rewards: minimum,
      }).canClaim,
      false,
    );
  assert.equal(
    rewardEligibility(seed(), { ...settings, decimals: -1 }).canClaim,
    false,
  );
  assert.equal(
    rewardEligibility(seed(), {
      ...settings,
      min_valid_referrals_no_for_claiming_rewards: Number.NaN,
    }).canClaim,
    false,
  );
  assert.equal(
    rewardEligibility(
      { ...seed(), current: { tradingRevenue: "bad", referralRevenue: "1" } },
      settings,
    ).canClaim,
    false,
  );
});

test("a confirmed claim consumes exact availability, preserves all-time earnings and adds one local receipt", () => {
  const book = seed();
  const review = createRewardClaimReview(book, context(), settings, now);
  const next = settleRewardClaim(review, book, context(), settings, now + 1);
  assert.equal(next.currentClaimableRevenue, "0");
  assert.deepEqual(next.current, { tradingRevenue: "0", referralRevenue: "0" });
  assert.equal(next.totalRevenueClaimed, "1000.25");
  assert.deepEqual(next.allTime, book.allTime);
  assert.equal(next.claimHistory.length, book.claimHistory.length + 1);
  assert.equal(next.claimHistory[0].amount, "200.25");
  assert.equal(next.claimHistory[0].source, "demo");
  assert.equal("txHash" in next.claimHistory[0], false);
  assert.equal(next.revision, book.revision + 1);
  assert.equal(book.currentClaimableRevenue, "200.25");
  assert.ok(Object.isFrozen(next));
  assert.ok(Object.isFrozen(next.current));
  assert.ok(Object.isFrozen(next.claimHistory));
});

test("partial settled availability retains nonclaimable accrual without losing decimal dust", () => {
  const book = {
    ...seed(),
    current: { tradingRevenue: "0.100000000000000001", referralRevenue: "0.2" },
    currentClaimableRevenue: "0.2",
  };
  const policy = {
    ...settings,
    min_revenue_earned_before_claiming_rewards: "0.1",
  };
  const review = createRewardClaimReview(book, context(), policy, now);
  const next = settleRewardClaim(review, book, context(), policy, now);
  assert.equal(
    rewardEligibility(next, policy).currentRevenue,
    "0.100000000000000001",
  );
  assert.equal(next.totalRevenueClaimed, "800.2");
});

test("duplicate, parallel and forged review confirmations cannot pay twice", () => {
  const book = seed();
  const first = createRewardClaimReview(book, context(), settings, now);
  const parallel = createRewardClaimReview(book, context(), settings, now);
  assert.equal(
    settleRewardClaim({ ...first }, book, context(), settings, now),
    undefined,
  );
  const next = settleRewardClaim(first, book, context(), settings, now);
  assert.ok(next);
  assert.equal(
    settleRewardClaim(first, next, context(), settings, now),
    undefined,
  );
  assert.equal(
    settleRewardClaim(first, book, context(), settings, now),
    undefined,
  );
  assert.equal(
    settleRewardClaim(parallel, book, context(), settings, now),
    undefined,
  );
  assert.equal(
    createRewardClaimReview(next, context(), settings, now),
    undefined,
  );
});

test("account, session, network, generation, authentication and settings changes invalidate a review", () => {
  const book = seed();
  const review = createRewardClaimReview(book, context(), settings, now);
  assert.equal(
    isRewardClaimReviewCurrent(review, book, context(), settings),
    true,
  );
  for (const changed of [
    { source: "wallet" },
    { source: "public" },
    { account: DEMO_WALLET_ACCOUNTS.metamask },
    { account: undefined },
    { sessionKey: "sample:okx:2" },
    { network: "bnb" },
    { network: "unsupported" },
    { generation: 2 },
    { authenticated: false },
  ]) {
    assert.equal(
      isRewardClaimReviewCurrent(review, book, context(changed), settings),
      false,
    );
    assert.equal(
      settleRewardClaim(review, book, context(changed), settings, now),
      undefined,
    );
  }
  assert.equal(
    isRewardClaimReviewCurrent(review, book, context(), {
      ...settings,
      min_valid_referrals_no_for_claiming_rewards: 9,
    }),
    false,
  );
  assert.equal(
    settleRewardClaim(review, book, context(), settings, now - 1),
    undefined,
  );
  assert.equal(
    settleRewardClaim(review, { ...book }, context(), settings, now),
    undefined,
  );
});

test("real, disconnected and unknown accounts never receive private demo financial state", () => {
  assert.equal(createDemoRewardAccount(undefined, "ready", now), undefined);
  assert.equal(
    createDemoRewardAccount(
      "0x1111111111111111111111111111111111111111",
      "ready",
      now,
    ),
    undefined,
  );
  for (const source of ["wallet", "public"])
    assert.equal(
      createRewardClaimReview(seed(), context({ source }), settings, now),
      undefined,
    );
  for (const network of ["bnb", "unsupported"])
    assert.equal(
      createRewardClaimReview(seed(), context({ network }), settings, now),
      undefined,
    );
  assert.equal(
    createRewardClaimReview(
      seed(),
      context({ authenticated: false }),
      settings,
      now,
    ),
    undefined,
  );
});

test("sample accounts have separate stable referral codes and the ready fixture matches seven profile referrals", () => {
  const books = Object.values(DEMO_WALLET_ACCOUNTS).map((address) =>
    seed(address),
  );
  assert.equal(new Set(books.map((book) => book.referralCode)).size, 3);
  for (const book of books) {
    assert.equal(book.totalReferrals, 7);
    assert.equal(book.totalValidReferrals, 7);
    assert.equal(book.referrals.length, 7);
    assert.equal(book.referrals.filter((row) => row.isValid).length, 7);
    assert.equal(rewardEligibility(book, settings).canClaim, true);
  }
});

test("ineligible and empty scenarios exercise the real gate shape without inventing earned money", () => {
  const ineligible = seed(DEMO_WALLET_ACCOUNTS.okx, "ineligible");
  const eligibility = rewardEligibility(ineligible, settings);
  assert.equal(eligibility.canClaim, false);
  assert.equal(eligibility.revenueRemaining, "84");
  assert.equal(eligibility.referralsRemaining, 1);
  const empty = seed(DEMO_WALLET_ACCOUNTS.okx, "empty");
  assert.equal(empty.totalReferrals, 0);
  assert.equal(empty.claimHistory.length, 0);
  assert.equal(empty.referrals.length, 0);
  assert.equal(empty.allTime.totalRevenue, "0");
  assert.equal(rewardEligibility(empty, settings).canClaim, false);
});

test("local referral edits validate characters and invalidate old reviews without changing money", () => {
  const book = seed();
  const review = createRewardClaimReview(book, context(), settings, now);
  for (const code of ["", " a ", "a", "a?b", "a/b", "a".repeat(33)])
    assert.equal(updateDemoRewardReferralCode(book, code), undefined);
  const edited = updateDemoRewardReferralCode(book, "MOON_CREW-1");
  assert.equal(edited.referralCode, "MOON_CREW-1");
  assert.equal(edited.currentClaimableRevenue, book.currentClaimableRevenue);
  assert.equal(edited.totalRevenueClaimed, book.totalRevenueClaimed);
  assert.equal(edited.revision, book.revision + 1);
  assert.equal(
    isRewardClaimReviewCurrent(review, edited, context(), settings),
    false,
  );
});

test("fictional ranking snapshot preserves explicit positions and existing creator profile destinations", () => {
  assert.ok(CREATOR_REWARD_DEMO_LEADERBOARD.length > 15);
  const wallets = new Set();
  for (const [index, row] of CREATOR_REWARD_DEMO_LEADERBOARD.entries()) {
    assert.equal(row.rank, index + 1);
    assert.match(row.wallet, /^0x[\da-f]{40}$/);
    assert.equal(row.profileHref, `/profile/${row.wallet}`);
    assert.equal(wallets.has(row.wallet), false);
    wallets.add(row.wallet);
    assert.ok(Object.isFrozen(row));
  }
});

test("a reset seed is a new book, allowing a new simulated claim while the consumed book stays blocked", () => {
  const original = seed();
  const originalContext = context();
  const first = createRewardClaimReview(
    original,
    originalContext,
    settings,
    now,
  );
  assert.ok(settleRewardClaim(first, original, originalContext, settings, now));
  assert.equal(
    createRewardClaimReview(original, originalContext, settings, now),
    undefined,
  );
  const reset = seed();
  assert.notEqual(reset, original);
  const resetContext = context({ generation: 2 });
  assert.equal(
    settleRewardClaim(first, reset, resetContext, settings, now),
    undefined,
  );
  const review = createRewardClaimReview(reset, resetContext, settings, now);
  assert.ok(review);
  assert.equal(
    settleRewardClaim(review, reset, resetContext, settings, now)
      .currentClaimableRevenue,
    "0",
  );
});

test("both sample activity scenarios reconcile referral rows and aggregate earned/current/claimed values", () => {
  for (const scenario of ["ready", "ineligible", "empty"]) {
    const book = seed(DEMO_WALLET_ACCOUNTS.okx, scenario);
    const toUnits = (amount) => bridgeAmountToUnits(amount, settings.decimals);
    const rowVolume = book.referrals.reduce(
      (sum, row) => sum + toUnits(row.allTimeTradingVolume),
      0n,
    );
    const rowRevenue = book.referrals.reduce(
      (sum, row) => sum + toUnits(row.totalRevenueEarnedForReferrer),
      0n,
    );
    assert.equal(rowVolume, toUnits(book.referralsTradingVolume));
    assert.equal(rowRevenue, toUnits(book.allTime.referralRevenue));
    assert.equal(
      book.referrals.filter((row) => row.isValid).length,
      book.totalValidReferrals,
    );
    assert.equal(
      toUnits(book.allTime.totalRevenue),
      toUnits(book.allTime.tradingRevenue) +
        toUnits(book.allTime.referralRevenue),
    );
    assert.equal(
      toUnits(book.allTime.totalRevenue),
      toUnits(book.current.tradingRevenue) +
        toUnits(book.current.referralRevenue) +
        toUnits(book.totalRevenueClaimed),
    );
    assert.equal(
      book.claimHistory.reduce((sum, claim) => sum + toUnits(claim.amount), 0n),
      toUnits(book.totalRevenueClaimed),
    );
    for (const row of book.referrals) {
      const volume = toUnits(row.allTimeTradingVolume);
      assert.ok(volume >= toUnits(row.tier.min_trade_volume));
      assert.ok(volume <= toUnits(row.tier.max_trade_volume));
    }
  }
});

test("unknown scenarios do not silently return a funded account, and seed timestamps stay valid", () => {
  assert.equal(
    createDemoRewardAccount(DEMO_WALLET_ACCOUNTS.okx, "unknown", now),
    undefined,
  );
  const early = createDemoRewardAccount(DEMO_WALLET_ACCOUNTS.okx, "ready", 0);
  assert.ok(early.claimHistory.every((claim) => claim.createdAt >= 0));
});

test("a still-verified newly selected wallet or network cannot satisfy a previous reward review's access check", () => {
  const check = (wallet, network, expectedAccount, expectedNetwork) =>
    demoSessionAuthenticated({
      source: "demo",
      account: DEMO_WALLET_ACCOUNTS[wallet],
      connection: { wallet, network },
      verification: createDemoVerification(wallet, now),
      now: now + 1,
      expectedAccount,
      expectedNetwork,
    });
  assert.equal(
    check("okx", "assetchain", DEMO_WALLET_ACCOUNTS.okx, "assetchain"),
    true,
  );
  assert.equal(
    check("metamask", "assetchain", DEMO_WALLET_ACCOUNTS.okx, "assetchain"),
    false,
  );
  assert.equal(
    check("okx", "bnb", DEMO_WALLET_ACCOUNTS.okx, "assetchain"),
    false,
  );
  assert.equal(
    check("okx", "unsupported", DEMO_WALLET_ACCOUNTS.okx, "assetchain"),
    false,
  );
  assert.equal(
    check(
      "okx",
      "assetchain",
      DEMO_WALLET_ACCOUNTS.okx.toUpperCase(),
      "assetchain",
    ),
    true,
  );
  // Existing no-argument consumers still reuse verification on either network.
  assert.equal(check("metamask", "assetchain"), true);
  assert.equal(check("okx", "bnb"), true);
});
