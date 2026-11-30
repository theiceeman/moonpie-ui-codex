import assert from "node:assert/strict";
import { test } from "node:test";
import {
  rewardIdentityForExecution,
  rewardViewForExecution,
  testnetRewardSnapshotAfterRefresh,
} from "../features/creator-reward/reward-execution-boundary.ts";

const wallet = "0x5bA6238348B436579940559095676AC39EEd54E1";

test("a fully failed public reward refresh retains observed rows but a verified empty board replaces them", () => {
  const failed = {
    settingsState: "error",
    leaderboardState: "error",
    leaderboard: [],
    observedAt: "2026-11-09T10:10:00Z",
  };
  const prior = {
    settingsState: "ready",
    leaderboardState: "ready",
    leaderboard: [{ rank: 1, wallet }],
    observedAt: "2026-11-09T10:00:00Z",
  };
  assert.equal(testnetRewardSnapshotAfterRefresh(failed, prior), prior);
  assert.equal(testnetRewardSnapshotAfterRefresh(failed), failed);
  const empty = { ...failed, leaderboardState: "ready" };
  assert.equal(testnetRewardSnapshotAfterRefresh(empty, prior), empty);
  const partial = { ...failed, leaderboard: [{ rank: 2, wallet }] };
  assert.equal(testnetRewardSnapshotAfterRefresh(partial, prior), partial);
});
function simulation() {
  const calls = [];
  const mutate = () => calls.push("demo-write");
  return {
    calls,
    state: {
      source: "demo",
      account: "sample-wallet",
      accountData: { currentClaimableRevenue: "10000", referralCode: "demo" },
      settings: { min_volume_for_valid_referral: "100" },
      leaderboard: [{ rank: 1, name: "sample-leader" }],
      eligibility: { canClaim: true },
      loadState: "ready",
      setScenario: mutate,
      reset: mutate,
      createClaimReview: mutate,
      isClaimReviewCurrent: mutate,
      settleClaim: mutate,
      updateReferralCode: mutate,
    },
  };
}

test("real modes retain actual wallet identity without inheriting Demo reward balances, settings or ranking", () => {
  const { state } = simulation();
  for (const mode of ["testnet", "mainnet"]) {
    const view = rewardViewForExecution(mode, state, wallet);
    assert.equal(view.source, "wallet");
    assert.equal(view.account, wallet);
    assert.equal(view.loadState, "unavailable");
    for (const field of ["accountData", "settings", "eligibility"])
      assert.equal(view[field], undefined);
    assert.deepEqual(view.leaderboard, []);
    const disconnected = rewardViewForExecution(mode, state);
    assert.equal(disconnected.source, "public");
    assert.equal(disconnected.account, undefined);
  }
});

test("real-mode reward controls cannot authenticate, claim, edit or reset the retained Demo book", () => {
  const { state, calls } = simulation();
  const view = rewardViewForExecution("testnet", state, wallet);
  view.setScenario("ready");
  view.reset();
  assert.equal(view.createClaimReview(), undefined);
  assert.equal(view.isClaimReviewCurrent({}), false);
  assert.equal(view.settleClaim({}), false);
  assert.equal(view.updateReferralCode("new-code"), false);
  assert.deepEqual(calls, []);
  assert.equal(state.accountData.currentClaimableRevenue, "10000");
  assert.equal(state.accountData.referralCode, "demo");
});

test("returning to Demo restores its original reward context and controls", () => {
  const { state, calls } = simulation();
  rewardViewForExecution("testnet", state, wallet);
  const restored = rewardViewForExecution("demo", state, wallet);
  assert.equal(restored, state);
  restored.reset();
  assert.deepEqual(calls, ["demo-write"]);
});

test("verified public Testnet metrics populate only public regions and never grant claims or private account data", () => {
  const { state, calls } = simulation();
  let refreshed = 0;
  const snapshot = {
    environment: "testnet",
    scope: "programme",
    denomination: "unknown",
    settings: { source: "testnet", min_volume_for_valid_referral: "1" },
    leaderboard: [{ rank: 1, name: "Observed member", wallet }],
    complete: true,
    omitted: 0,
  };
  const publicView = { snapshot, state: "ready", refresh: () => refreshed++ };
  const view = rewardViewForExecution("testnet", state, wallet, publicView);
  assert.equal(view.publicScope, "programme");
  assert.equal(view.unit, "Reward units");
  assert.equal(view.publicPosition.wallet, wallet);
  assert.equal(view.publicLoadState, "ready");
  assert.equal(view.settings.source, "testnet");
  assert.equal(view.leaderboard[0].name, "Observed member");
  assert.equal(view.loadState, "unavailable");
  assert.equal(view.accountData, undefined);
  assert.equal(view.eligibility, undefined);
  assert.equal(view.createClaimReview(), undefined);
  assert.equal(view.settleClaim({}), false);
  assert.equal(view.updateReferralCode("abc"), false);
  view.refresh();
  assert.equal(refreshed, 1);
  assert.deepEqual(calls, []);
  const mainnet = rewardViewForExecution("mainnet", state, wallet, publicView);
  assert.equal(mainnet.settings, undefined);
  assert.deepEqual(mainnet.leaderboard, []);
  mainnet.refresh();
  assert.equal(refreshed, 1);
});

test("nearest real wallet identity replaces an outer wallet without changing public data or denied authority", () => {
  const outer = "0x1111111111111111111111111111111111111111";
  const inner = `0x${"aBcD".repeat(10)}`;
  const { state, calls } = simulation();
  const denied = rewardViewForExecution("testnet", state, outer);
  const leaders = [
    { wallet: outer, rank: 1 },
    { wallet: inner.toUpperCase().replace("0X", "0x"), rank: 2 },
  ];
  const context = {
    ...denied,
    leaderboard: leaders,
    publicPosition: leaders[0],
  };
  const view = rewardIdentityForExecution("testnet", context, inner);
  assert.equal(view.source, "wallet");
  assert.equal(view.account, inner);
  assert.equal(view.publicPosition, leaders[1]);
  assert.equal(view.leaderboard, leaders);
  assert.equal(view.accountData, undefined);
  assert.equal(view.eligibility, undefined);
  assert.equal(view.settleClaim, denied.settleClaim);
  assert.equal(view.settleClaim({}), false);
  assert.deepEqual(calls, []);
  const disconnected = rewardIdentityForExecution("testnet", context);
  assert.equal(disconnected.source, "public");
  assert.equal(disconnected.account, undefined);
  assert.equal(disconnected.publicPosition, undefined);
  const unranked = rewardIdentityForExecution(
    "testnet",
    context,
    "0x3333333333333333333333333333333333333333",
  );
  assert.equal(unranked.publicPosition, undefined);
  assert.equal(rewardIdentityForExecution("demo", context, inner), context);
});
