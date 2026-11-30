import assert from "node:assert/strict";
import { test } from "node:test";
import {
  estimateRewardUsd,
  isRewardUsdRateFresh,
  parseRewardUsdRate,
  REWARD_USD_CACHE_MS,
  rewardUsdRefreshDelay,
} from "../lib/reward-usd.ts";

const now = Date.UTC(2026, 9, 24, 4);
const response = {
  error: false,
  code: 200,
  result: { rwa_to_usd_price: 0.012639303948786844 },
};

test("the V1 settings mapping accepts only an explicit successful positive numeric rate", () => {
  assert.deepEqual(parseRewardUsdRate(response, now), {
    usdPerXrwa: 0.012639303948786844,
    fetchedAt: now,
  });
  for (const value of [
    null,
    {},
    { ...response, error: true },
    { ...response, code: 401 },
  ])
    assert.equal(parseRewardUsdRate(value, now), undefined);
  for (const rate of [
    0,
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    "0.25",
    undefined,
  ])
    assert.equal(
      parseRewardUsdRate(
        { ...response, result: { rwa_to_usd_price: rate } },
        now,
      ),
      undefined,
    );
  assert.equal(parseRewardUsdRate(response, 0), undefined);
});

test("reference-rate caching rejects expired and future observations", () => {
  const rate = parseRewardUsdRate(response, now);
  assert.equal(isRewardUsdRateFresh(rate, now), true);
  assert.equal(isRewardUsdRateFresh(rate, now + REWARD_USD_CACHE_MS - 1), true);
  assert.equal(isRewardUsdRateFresh(rate, now + REWARD_USD_CACHE_MS), false);
  assert.equal(isRewardUsdRateFresh(rate, now - 1), false);
});

test("later subscribers refresh at the original reference-rate expiry", () => {
  const rate = parseRewardUsdRate(response, now);
  assert.equal(rewardUsdRefreshDelay(rate, now), REWARD_USD_CACHE_MS);
  assert.equal(rewardUsdRefreshDelay(rate, now + 59_000), 1_000);
  assert.equal(rewardUsdRefreshDelay(rate, now + REWARD_USD_CACHE_MS), 0);
  assert.equal(rewardUsdRefreshDelay(rate, now + 119_000), 0);
  assert.equal(rewardUsdRefreshDelay(rate, now - 1), 0);
  assert.equal(rewardUsdRefreshDelay(undefined, now), REWARD_USD_CACHE_MS);
  assert.equal(rate.fetchedAt, now);
});

test("USD estimates use decimal multiplication and half-up cent rounding", () => {
  assert.deepEqual(estimateRewardUsd("200.25", 0.012639303948786844), {
    amount: 2.53,
    belowCent: false,
  });
  assert.deepEqual(estimateRewardUsd(200.25, 0.012639303948786844), {
    amount: 2.53,
    belowCent: false,
  });
  assert.deepEqual(estimateRewardUsd(1, 1.005), {
    amount: 1.01,
    belowCent: false,
  });
  assert.deepEqual(estimateRewardUsd(0, 0.25), { amount: 0, belowCent: false });
  assert.deepEqual(estimateRewardUsd(1e-9, 1e-12), {
    amount: 0,
    belowCent: true,
  });
  assert.equal(estimateRewardUsd(-1, 0.25), undefined);
  assert.equal(estimateRewardUsd("not a balance", 0.25), undefined);
  assert.equal(estimateRewardUsd("-1", 0.25), undefined);
  assert.equal(estimateRewardUsd(10, 0), undefined);
  assert.equal(estimateRewardUsd(Number.NaN, 0.25), undefined);
  assert.equal(estimateRewardUsd(1e100, 1e100), undefined);
});
