import assert from "node:assert/strict";
import { test } from "node:test";
import { bridgeAmountToUnits } from "../lib/bridge-amount.ts";
import { DEMO_LAUNCHPAD_ACCOUNT } from "../lib/profile-portfolio-demo.ts";
import { demoProfileStats } from "../lib/profile-stats-demo.ts";

const stats = (chain = "all", overrides = {}) =>
  demoProfileStats({
    account: DEMO_LAUNCHPAD_ACCOUNT,
    source: "demo",
    chain,
    ...overrides,
  });

test("lifetime traded volume respects chain scope and All sums exact USD cents", () => {
  const asset = stats("assetchain");
  const bnb = stats("bnb");
  const all = stats();
  assert.equal(asset.chain, "assetchain");
  assert.equal(bnb.chain, "bnb");
  assert.equal(all.chain, "all");
  assert.equal(asset.totalTradedVolumeUsd, "425680.75");
  assert.equal(bnb.totalTradedVolumeUsd, "87320.25");
  assert.equal(all.totalTradedVolumeUsd, "513001.00");
  assert.equal(
    bridgeAmountToUnits(all.totalTradedVolumeUsd, 2),
    bridgeAmountToUnits(asset.totalTradedVolumeUsd, 2) +
      bridgeAmountToUnits(bnb.totalTradedVolumeUsd, 2),
  );
});

test("referral attribution is account-wide and independent from chain selection", () => {
  const expected = stats().referredUsers;
  assert.equal(expected, 7);
  for (const chain of ["all", "assetchain", "bnb"]) {
    const result = stats(chain, {
      account: DEMO_LAUNCHPAD_ACCOUNT.toUpperCase(),
    });
    assert.equal(result.source, "demo");
    assert.equal(result.referredUsers, expected);
    assert.ok(Number.isSafeInteger(result.referredUsers));
  }
});

test("real, public, unknown-account and unsupported-chain stats stay unavailable", () => {
  for (const source of ["wallet", "public", undefined, "live"])
    assert.equal(stats("all", { source }), undefined);
  for (const account of [
    undefined,
    "",
    "0x1111111111111111111111111111111111111111",
    ` ${DEMO_LAUNCHPAD_ACCOUNT}`,
    `${DEMO_LAUNCHPAD_ACCOUNT} `,
  ])
    assert.equal(stats("all", { account }), undefined);
  for (const chain of [undefined, "", "BNB", "ethereum", "robinhood"])
    assert.equal(stats("all", { chain }), undefined);
});
