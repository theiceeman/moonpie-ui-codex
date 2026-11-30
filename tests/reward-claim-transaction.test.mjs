import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemoRewardAccount } from "../lib/creator-reward-demo.ts";
import { DEMO_WALLET_ACCOUNTS } from "../lib/demo-wallet-identities.ts";
import { rewardClaimTransaction } from "../lib/reward-claim-transaction.ts";

const account = DEMO_WALLET_ACCOUNTS.okx;
const claim = createDemoRewardAccount(account, "ready", 1780000000000)
  .claimHistory[0];
const hash = `0x${"ab".repeat(32)}`;
const actual = {
  ...claim,
  source: "wallet",
  transaction: { network: "assetchain", environment: "mainnet", hash },
};

test("sample claim references are stable, account/claim-scoped and separate from settlement metadata", () => {
  const reference = rewardClaimTransaction(claim, account);
  assert.match(reference.hash, /^0x[\da-f]{64}$/);
  assert.equal(
    reference.href,
    `https://scan.assetchain.org/tx/${reference.hash}`,
  );
  assert.equal(reference.sample, true);
  assert.deepEqual(
    rewardClaimTransaction(claim, account.toUpperCase()),
    reference,
  );
  assert.notEqual(
    rewardClaimTransaction({ ...claim, id: `${claim.id}:next` }, account).hash,
    reference.hash,
  );
  assert.notEqual(
    rewardClaimTransaction(claim, DEMO_WALLET_ACCOUNTS.metamask).hash,
    reference.hash,
  );
  assert.equal("transaction" in claim, false);
  assert.equal("txHash" in claim, false);
});

test("demo references never leak into actual accounts or claim sources without a real reference", () => {
  for (const wallet of [
    undefined,
    "0x1111111111111111111111111111111111111111",
    "bad",
  ])
    assert.equal(rewardClaimTransaction(claim, wallet), undefined);
  for (const id of ["", " ", "a".repeat(513)])
    assert.equal(rewardClaimTransaction({ ...claim, id }, account), undefined);
  for (const source of ["wallet", "public", "unknown"])
    assert.equal(
      rewardClaimTransaction({ ...claim, source }, account),
      undefined,
    );
});

test("actual claim links use the recorded network/environment rather than a selected wallet or claim ID", () => {
  const reference = rewardClaimTransaction(actual);
  assert.equal(reference.hash, hash);
  assert.equal(reference.href, `https://scan.assetchain.org/tx/${hash}`);
  assert.equal(reference.sample, false);
  const testnet = rewardClaimTransaction(
    {
      ...actual,
      transaction: { ...actual.transaction, environment: "testnet" },
    },
    account,
  );
  assert.equal(testnet.href, `https://scan-testnet.assetchain.org/tx/${hash}`);
  for (const transaction of [
    undefined,
    { ...actual.transaction, hash: claim.id },
    { ...actual.transaction, hash: "javascript:alert(1)" },
    { ...actual.transaction, network: "bnb" },
    { ...actual.transaction, environment: "unknown" },
  ])
    assert.equal(
      rewardClaimTransaction({ ...actual, transaction }, account),
      undefined,
    );
});
