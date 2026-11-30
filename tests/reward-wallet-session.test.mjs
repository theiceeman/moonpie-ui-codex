import assert from "node:assert/strict";
import { test } from "node:test";
import {
  authenticateRewardWallet,
  changeTestnetReferralCode,
  parseRewardAuthentication,
  parseRewardClaims,
  parseRewardIdentity,
  parseRewardReferrals,
  parseRewardRevenue,
  parseRewardStatus,
  readTestnetRewardAccount,
} from "../lib/testnet/reward-account-api.ts";
import {
  readRewardWalletAccount,
  rewardSessionCurrent,
  runRewardWalletAction,
  sameRewardWalletScope,
  testnetReferralIntent,
  updateRewardReferralCode,
  verifyRewardWallet,
} from "../lib/testnet/reward-session.ts";

const account = "0x5bA6238348B436579940559095676AC39EEd54E1";
const another = "0x1111111111111111111111111111111111111111";
const nonce = "69a319c1-9a15-4c5d-95fc-c90f13406d65";
const signature = `0x${"ab".repeat(65)}`;
const token = "opaque-test-token";
const result = (value) => ({ error: false, code: 200, result: value });
const data = (value) => ({ error: false, data: value, message: "success" });
const response = (value, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const identity = result({ unique_id: "user-1", wallet_address: account });
const revenue = data({
  totalReferrals: 1,
  totalValidReferrals: 1,
  referralsTradingVolume: "123.00000001",
  allTime: { totalRevenue: "4.2", tradingRevenue: "1.2", referralRevenue: "3" },
  current: { tradingRevenue: "1", referralRevenue: "2" },
  totalRevenueClaimed: "1.2",
  currentClaimableRevenue: "3",
});
const status = result([{ user_id: "user-1", referral_code: "Moon123" }]);
const member = {
  userId: "referral-1",
  user: { wallet: another, username: "Crew" },
  isValid: true,
  allTimeTradingVolume: 123,
  totalRevenueEarnedForReferrer: 3,
  tier: null,
};
const claims = result({
  claimsHistory: [
    {
      id: 7,
      user_id: account,
      claim_id: another,
      amount_claimed: "1.200000000000000001",
      created_at: "2026-11-01T12:00:00Z",
    },
  ],
});
function provider(overrides = {}) {
  const calls = [];
  return {
    calls,
    async request(request) {
      calls.push(request);
      if (overrides[request.method]) return overrides[request.method](request);
      if (request.method === "eth_accounts") return [account];
      if (request.method === "eth_chainId") return "0xa5b5";
      if (request.method === "personal_sign") return signature;
      throw Error("Unexpected provider method");
    },
  };
}
function scope(wallet = provider(), chainId = 42421) {
  return { mode: "testnet", account, chainId, provider: wallet };
}
const clientAuth = () =>
  response({ account, token, expiresAt: Date.now() + 86_400_000 });

test("verification signs the existing backend's exact message on the selected provider and checks wallet before/after", async () => {
  const wallet = provider(),
    selected = scope(wallet),
    calls = [],
    steps = [];
  const session = await verifyRewardWallet(
    selected,
    () => selected,
    new AbortController().signal,
    async (path, init) => {
      calls.push({ path, init });
      const body = JSON.parse(init.body);
      assert.equal(init.credentials, "omit");
      assert.equal(init.redirect, "error");
      assert.equal(init.cache, "no-store");
      assert.equal(body.account, account);
      assert.equal(body.chainId, 42421);
      return body.action === "nonce" ? response({ nonce }) : clientAuth();
    },
    undefined,
    (step) => {
      assert.equal(calls.length, 1);
      assert.equal(
        wallet.calls.filter((call) => call.method === "personal_sign").length,
        step === "confirming" ? 0 : 1,
      );
      steps.push(step);
    },
  );
  assert.deepEqual(steps, ["confirming", "verifying"]);
  assert.equal(session.scope.provider, wallet);
  assert.equal(session.token, token);
  const signed = wallet.calls.filter((call) => call.method === "personal_sign");
  assert.equal(signed.length, 1);
  assert.equal(signed[0].params[1], account);
  assert.equal(
    Buffer.from(signed[0].params[0].slice(2), "hex").toString(),
    `Signing into MoonPie: ${nonce}`,
  );
  assert.equal(calls[1].path, "/api/launchpad/testnet/rewards/session");
  assert.equal(JSON.parse(calls[1].init.body).signature, signature);
  assert.ok(
    wallet.calls.filter((call) => call.method === "eth_chainId").length >= 8,
  );
});
test("BSC Testnet verification uses the same flow with its actual chain, without a network switch or transaction", async () => {
  const wallet = provider({ eth_chainId: () => "0x61" }),
    selected = scope(wallet, 97);
  await verifyRewardWallet(
    selected,
    () => selected,
    new AbortController().signal,
    async (_path, init) =>
      JSON.parse(init.body).action === "nonce"
        ? response({ nonce })
        : clientAuth(),
  );
  assert.deepEqual(
    [...new Set(wallet.calls.map((call) => call.method))].sort(),
    ["eth_accounts", "eth_chainId", "personal_sign"],
  );
});
test("account/provider/network changes and disconnect invalidate memory sessions immediately", () => {
  const original = scope(),
    session = { scope: original, token, expiresAt: Date.now() + 10000 };
  assert.ok(
    rewardSessionCurrent(session, {
      ...original,
      account: account.toLowerCase(),
    }),
  );
  for (const changed of [
    undefined,
    { ...original, account: another },
    { ...original, provider: provider() },
    { ...original, chainId: 97 },
    { ...original, mode: "mainnet" },
  ])
    assert.equal(rewardSessionCurrent(session, changed), false);
  assert.equal(
    rewardSessionCurrent({ ...session, expiresAt: Date.now() - 1 }, original),
    false,
  );
  assert.equal(sameRewardWalletScope(undefined, undefined), false);
});
test("wallet change during signature never submits a verification or accepts stale identity", async () => {
  let selected;
  const wallet = provider({
    personal_sign: () => {
      selected = { ...selected, account: another };
      return signature;
    },
  });

  test("real referral intent is validated, forwarded only in verification, and never replaced by a Demo referral code", async () => {
    assert.equal(testnetReferralIntent("Crew123"), "Crew123");
    for (const invalid of [
      "MOONPIEDEMO",
      "moonpiedemo",
      "bad code",
      "a",
      "<script>",
      "a".repeat(25),
      null,
    ])
      assert.equal(testnetReferralIntent(invalid), undefined);
    const selected = scope(),
      bodies = [];
    await verifyRewardWallet(
      selected,
      () => selected,
      new AbortController().signal,
      async (_url, init) => {
        const body = JSON.parse(init.body);
        bodies.push(body);
        return body.action === "nonce" ? response({ nonce }) : clientAuth();
      },
      "Crew123",
    );
    assert.equal(bodies[0].referredByCode, undefined);
    assert.equal(bodies[1].referredByCode, "Crew123");
    let forwarded;
    await authenticateRewardWallet(
      account,
      signature,
      new AbortController().signal,
      async (url, init) => {
        if (url.endsWith("/user/me")) return response(identity);
        forwarded = JSON.parse(init.body);
        return response(
          result({
            type: "bearer",
            token,
            expires_at: new Date(Date.now() + 86_400_000).toISOString(),
          }),
        );
      },
      "Crew123",
    );
    assert.equal(forwarded.referredByCode, "Crew123");
  });
  selected = scope(wallet);
  let calls = 0;
  await assert.rejects(
    verifyRewardWallet(
      selected,
      () => selected,
      new AbortController().signal,
      async () => {
        calls++;
        return response({ nonce });
      },
    ),
    (error) => error.code === "changed",
  );
  assert.equal(calls, 1);
});
test("shared authenticated actions validate their selected wallet, use the same session and discard scope changes without re-signing", async () => {
  const selected = scope(),
    session = { scope: selected, token, expiresAt: Date.now() + 10000 },
    signal = new AbortController().signal;
  const value = await runRewardWalletAction(
    session,
    () => selected,
    signal,
    async (actual, providedSignal) => {
      assert.equal(actual, session);
      assert.equal(providedSignal, signal);
      return { id: "comment-1" };
    },
  );
  assert.equal(value.id, "comment-1");
  let live = selected;
  await assert.rejects(
    runRewardWalletAction(
      session,
      () => live,
      signal,
      async () => {
        live = { ...selected, account: another };
        return { id: "stale" };
      },
    ),
    (error) => error.code === "changed",
  );
  assert.equal(
    selected.provider.calls.some((call) => call.method === "personal_sign"),
    false,
  );
});
test("declined signatures and cancelled attempts never reach the authentication endpoint", async () => {
  const declined = scope(
    provider({
      personal_sign: () => {
        throw { code: 4001 };
      },
    }),
  );
  let calls = 0;
  await assert.rejects(
    verifyRewardWallet(
      declined,
      () => declined,
      new AbortController().signal,
      async () => {
        calls++;
        return response({ nonce });
      },
    ),
    (error) => error.code === "rejected",
  );
  assert.equal(calls, 1);
  const abort = new AbortController(),
    selected = scope();
  abort.abort();
  await assert.rejects(
    verifyRewardWallet(
      selected,
      () => selected,
      abort.signal,
      async () => {
        throw Error("Must not fetch");
      },
    ),
    (error) => error.code === "changed",
  );
});
test("nonce/signature/authentication payloads are bounded and the verified user must match the requested wallet", () => {
  assert.throws(() =>
    parseRewardAuthentication(
      result({ type: "bearer", token, expires_at: "2020-01-01" }),
    ),
  );
  assert.throws(() =>
    parseRewardAuthentication(
      result({
        type: "bearer",
        token,
        expires_at: new Date(Date.now() + 5 * 86_400_000).toISOString(),
      }),
    ),
  );
  assert.throws(() =>
    parseRewardAuthentication(
      result({
        type: "bearer",
        token: "secret\nheader",
        expires_at: new Date(Date.now() + 86_400_000).toISOString(),
      }),
    ),
  );
  assert.throws(
    () => parseRewardIdentity(identity, another),
    (error) => error.status === 401,
  );
  assert.equal(
    parseRewardIdentity(identity, account.toLowerCase()).userId,
    "user-1",
  );
});
test("server authentication uses only nonce verification then authenticated user/me; never generate-api-key", async () => {
  const calls = [];
  const authenticated = await authenticateRewardWallet(
    account,
    signature,
    new AbortController().signal,
    async (url, init) => {
      calls.push({ url, init });
      assert.equal(init.redirect, "error");
      assert.equal(init.credentials, "omit");
      if (url.endsWith("/auth/verify-nonce")) {
        assert.deepEqual(JSON.parse(init.body), {
          walletAddress: account,
          signature,
        });
        return response(
          result({
            type: "bearer",
            token,
            expires_at: new Date(Date.now() + 86_400_000).toISOString(),
          }),
        );
      }
      assert.ok(url.endsWith("/user/me"));
      assert.equal(init.headers.Authorization, `Bearer ${token}`);
      return response(identity);
    },
  );
  assert.equal(authenticated.account, account);
  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => !call.url.includes("generate-api-key")));
});
test("private parsers preserve human units, unknown tiers, and recorded claim precision without inventing tx hashes or currency", () => {
  assert.equal(
    parseRewardRevenue(revenue).referralsTradingVolume,
    "123.00000001",
  );
  assert.equal(parseRewardStatus(status, "user-1"), "Moon123");
  assert.throws(() => parseRewardStatus(status, "different-user"));
  assert.equal(parseRewardReferrals(data([member]))[0].tier, undefined);
  const claim = parseRewardClaims(claims, account)[0];
  assert.equal(claim.amount, "1.200000000000000001");
  assert.equal(claim.status, "recorded");
  assert.equal(claim.transaction, undefined);
  assert.equal(claim.asset, undefined);
  assert.throws(() => parseRewardClaims(claims, another));
  assert.throws(() =>
    parseRewardRevenue(
      data({
        ...revenue.data,
        current: { tradingRevenue: "NaN", referralRevenue: "2" },
      }),
    ),
  );
});
test("private resources fail independently; a failed revenue read does not hide actual status/referrals/claims or create zeros", async () => {
  const calls = [];
  const snapshot = await readTestnetRewardAccount(
    account,
    `Bearer ${token}`,
    new AbortController().signal,
    async (url, init) => {
      calls.push(url);
      assert.equal(init.method, "GET");
      assert.equal(init.headers.Authorization, `Bearer ${token}`);
      if (url.endsWith("/user/me")) return response(identity);
      if (url.endsWith("/status")) return response(status);
      if (url.endsWith("/revenue-overview")) return response({}, 503);
      if (url.includes("/view-referrals?")) return response(data([member]));
      if (url.endsWith("/claims-history")) return response(claims);
      throw Error("Unapproved endpoint");
    },
  );
  assert.equal(snapshot.revenueState, "error");
  assert.equal(snapshot.account.currentClaimableRevenue, undefined);
  assert.equal(snapshot.account.totalReferrals, undefined);
  assert.equal(snapshot.account.referralCode, "Moon123");
  assert.equal(snapshot.account.referrals.length, 1);
  assert.equal(snapshot.account.claimHistory.length, 1);
  assert.equal(snapshot.scope, "programme");
  assert.equal(snapshot.denomination, "unknown");
  assert.equal(calls.length, 5);
});
test("unauthenticated or wrong-account private requests never start subordinate reads", async () => {
  let calls = 0;
  await assert.rejects(
    readTestnetRewardAccount(
      another,
      `Bearer ${token}`,
      new AbortController().signal,
      async () => {
        calls++;
        return response(identity);
      },
    ),
    (error) => error.status === 401,
  );
  assert.equal(calls, 1);
  await assert.rejects(
    readTestnetRewardAccount(
      account,
      "invalid",
      new AbortController().signal,
      async () => {
        throw Error("Must not fetch");
      },
    ),
    (error) => error.status === 401,
  );
});
test("referral edits verify real user identity and exact acknowledged code; no optimistic fake success", async () => {
  const calls = [];
  const changed = await changeTestnetReferralCode(
    account,
    "Moon456",
    `Bearer ${token}`,
    new AbortController().signal,
    async (url, init) => {
      calls.push({ url, init });
      return url.endsWith("/user/me")
        ? response(identity)
        : response(result({ referralCode: "Moon456" }));
    },
  );
  assert.equal(changed.referralCode, "Moon456");
  assert.equal(calls.length, 2);
  assert.deepEqual(JSON.parse(calls[1].init.body), { referralCode: "Moon456" });
  await assert.rejects(
    changeTestnetReferralCode(
      account,
      "Moon456",
      `Bearer ${token}`,
      new AbortController().signal,
      async (url) =>
        url.endsWith("/user/me")
          ? response(identity)
          : response(result({ referralCode: "wrong" })),
    ),
  );
});
test("client reads/edit discard changed wallets and expired sessions without signing again", async () => {
  const selected = scope(),
    session = { scope: selected, token, expiresAt: Date.now() + 10000 };
  await assert.rejects(
    readRewardWalletAccount(
      session,
      () => ({ ...selected, account: another }),
      new AbortController().signal,
      async () => {
        throw Error("Must not fetch");
      },
    ),
    (error) => error.code === "expired",
  );
  await assert.rejects(
    updateRewardReferralCode(
      { ...session, expiresAt: Date.now() - 1 },
      "Moon456",
      () => selected,
      new AbortController().signal,
      async () => {
        throw Error("Must not fetch");
      },
    ),
    (error) => error.code === "expired",
  );
  assert.equal(
    selected.provider.calls.some((call) => call.method === "personal_sign"),
    false,
  );
});
