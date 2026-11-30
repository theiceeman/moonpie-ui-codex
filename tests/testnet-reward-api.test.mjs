import assert from "node:assert/strict";
import { test } from "node:test";
import { requireTestnetApiOrigin } from "../lib/testnet/config.ts";
import {
  parseRewardDecimal,
  parseTestnetLeaderboardPage,
  parseTestnetLeaderboardRow,
  parseTestnetRewardSettings,
  readTestnetPublicRewards,
} from "../lib/testnet/reward-api.ts";

const settingsPayload = {
  error: false,
  code: 200,
  result: {
    min_valid_referrals_no_for_claiming_rewards: 1,
    min_volume_for_valid_referral: "1.00000000",
    min_revenue_earned_before_claiming_rewards: 1,
    rwa_to_usd_price: 0.001,
  },
};
const member = (number = 1, overrides = {}) => ({
  rank: String(number),
  userId: `member-${number}`,
  user: {
    name: null,
    wallet: `0x${number.toString(16).padStart(40, "0")}`,
    profilePicture: null,
  },
  totalValidReferrals: "1",
  referralsTradingVolume: 44562351.6601677,
  allTimeReferralRevenue: 267438.1668985,
  allTimeTradingRevenue: 0,
  ...overrides,
});
const response = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });

test("human-confirmed Testnet public settings need no invented upstream environment marker and no Demo defaults", () => {
  const settings = parseTestnetRewardSettings(settingsPayload);
  assert.equal(settings.source, "testnet");
  assert.equal(settings.asset, "Reward units");
  assert.equal(settings.min_volume_for_valid_referral, "1.00000000");
  assert.equal(settings.min_revenue_earned_before_claiming_rewards, "1");
  assert.equal(settings.min_valid_referrals_no_for_claiming_rewards, 1);
  assert.equal(settings.rwa_to_usd_price, undefined);
  for (const bad of [
    {},
    { ...settingsPayload, error: true },
    {
      ...settingsPayload,
      result: {
        ...settingsPayload.result,
        min_volume_for_valid_referral: "NaN",
      },
    },
    {
      ...settingsPayload,
      result: {
        ...settingsPayload.result,
        min_revenue_earned_before_claiming_rewards: undefined,
      },
    },
  ])
    assert.throws(() => parseTestnetRewardSettings(bad));
});

test("service-normalized decimals are preserved once, including small numeric exponents", () => {
  assert.equal(parseRewardDecimal(267438.1668985), "267438.1668985");
  assert.equal(parseRewardDecimal(44562351.6601677), "44562351.6601677");
  assert.equal(parseRewardDecimal(1e-8), "0.00000001");
  assert.equal(
    parseRewardDecimal("9007199254740993.123456789012345678"),
    "9007199254740993.123456789012345678",
  );
  for (const bad of [
    NaN,
    Infinity,
    -1,
    Number.MAX_SAFE_INTEGER + 1,
    "1e18",
    " 1",
    "1,000",
    true,
    null,
  ])
    assert.equal(parseRewardDecimal(bad), undefined);
});

test("leaderboard uses supplied rank, actual public wallet and wallet fallback name without fictional identities", () => {
  const value = parseTestnetLeaderboardRow(member(7));
  assert.equal(value.rank, 7);
  assert.equal(value.name, "0x0000…0007");
  assert.equal(value.profileHref, `/profile/${member(7).user.wallet}`);
  assert.equal(value.allTimeReferralRevenue, "267438.1668985");
  assert.equal(
    parseTestnetLeaderboardRow(member(1, { allTimeReferralRevenue: -1 })),
    undefined,
  );
  assert.equal(
    parseTestnetLeaderboardRow(
      member(1, { user: { wallet: "sample-wallet" } }),
    ),
    undefined,
  );
  const partial = parseTestnetLeaderboardPage({
    error: false,
    data: [member(1), member(2, { totalValidReferrals: "NaN" })],
  });
  assert.equal(partial.omitted, 1);
  assert.equal(partial.rows.length, 1);
  assert.throws(() => parseTestnetLeaderboardPage({ error: true, data: [] }));
});

test("public reader uses configured origin, explicit GET without credentials, programme scope and human-unit amounts", async () => {
  const calls = [];
  const result = await readTestnetPublicRewards(undefined, {
    now: () => "2026-11-06T12:00:00Z",
    fetcher: async (url, options) => {
      calls.push({ url, options });
      return response(
        url.includes("/settings/")
          ? settingsPayload
          : { error: false, data: [member(1), member(2)] },
      );
    },
  });
  assert.equal(result.environment, "testnet");
  assert.equal(result.scope, "programme");
  assert.equal(result.denomination, "unknown");
  assert.equal(result.settings.asset, "Reward units");
  assert.equal(result.leaderboardState, "ready");
  assert.equal(result.settingsState, "ready");
  assert.equal(result.complete, true);
  assert.equal(result.leaderboard.length, 2);
  assert.equal(result.accountData, undefined);
  assert.equal(calls.length, 2);
  for (const { url, options } of calls) {
    assert.equal(new URL(url).origin, requireTestnetApiOrigin());
    assert.equal(options.method, "GET");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    assert.equal(options.cache, "no-store");
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(new URL(url).searchParams.has("chain"), false);
    assert.equal(new URL(url).searchParams.has("account"), false);
  }
});

test("one public source can fail without replacing the available other source or fabricating an empty success", async () => {
  for (const failed of ["settings", "leaderboard"]) {
    const result = await readTestnetPublicRewards(undefined, {
      fetcher: async (url) =>
        url.includes(
          failed === "settings" ? "/settings/" : "/all-time-leaderboard",
        )
          ? response({}, 503)
          : response(
              url.includes("/settings/")
                ? settingsPayload
                : { error: false, data: [member()] },
            ),
    });
    assert.equal(
      result.settingsState,
      failed === "settings" ? "error" : "ready",
    );
    assert.equal(
      result.leaderboardState,
      failed === "leaderboard" ? "error" : "ready",
    );
    assert.equal(
      result.settings?.source,
      failed === "settings" ? undefined : "testnet",
    );
    assert.equal(result.leaderboard.length, failed === "leaderboard" ? 0 : 1);
  }
});

test("pagination is finite and preserves earlier verified records if a later page fails", async () => {
  let pages = 0;
  const first = Array.from({ length: 100 }, (_, index) => member(index + 1));
  const result = await readTestnetPublicRewards(undefined, {
    fetcher: async (url) => {
      if (url.includes("/settings/")) return response(settingsPayload);
      pages++;
      return pages === 1
        ? response({ error: false, data: first })
        : response({}, 503);
    },
  });
  assert.equal(pages, 2);
  assert.equal(result.leaderboard.length, 100);
  assert.equal(result.complete, false);
  assert.equal(result.leaderboardState, "error");
});

test("cancellation cannot publish a new reward snapshot", async () => {
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    readTestnetPublicRewards(controller.signal, {
      fetcher: async (_url, options) => {
        assert.equal(options.signal.aborted, true);
        throw options.signal.reason;
      },
    }),
  );
});
