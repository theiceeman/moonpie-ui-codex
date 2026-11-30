import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_DEMO_SESSION,
  parseDemoSessionSnapshot,
  serializeDemoSessionSnapshot,
} from "../features/demo/demo-session-storage.ts";
import {
  DEMO_WALLET_ACCOUNTS,
  isDemoWalletAccount,
} from "../lib/demo-wallet-identities.ts";
import {
  createDemoVerification,
  DEMO_SESSION_TTL,
  demoSessionAuthenticated,
  validDemoVerification,
} from "../lib/launchpad-demo-session.ts";

const now = 1_000_000;
const connection = { wallet: "okx", network: "assetchain" };
const verification = createDemoVerification("okx", now);
const snapshot = {
  ...EMPTY_DEMO_SESSION,
  connection,
  verifications: [verification],
};
const authenticated = (value, wallet = "okx", at = now + 100) =>
  demoSessionAuthenticated({
    source: "demo",
    account: DEMO_WALLET_ACCOUNTS[wallet],
    connection: value.connection,
    verification: value.verifications.find((entry) => entry.wallet === wallet),
    now: at,
  });

test("three sample wallets have separate valid fictional addresses", () => {
  const addresses = Object.values(DEMO_WALLET_ACCOUNTS);
  assert.equal(new Set(addresses).size, 3);
  for (const address of addresses) {
    assert.match(address, /^0x[0-9a-f]{40}$/);
    assert.ok(isDemoWalletAccount(address.toUpperCase()));
    assert.equal(isDemoWalletAccount(` ${address}`), false);
    assert.notEqual(address, "0x2222222222222222222222222222222222222222");
  }
  assert.equal(
    isDemoWalletAccount("0x1111111111111111111111111111111111111111"),
    false,
  );
});

test("a verified explicit sample connection survives reload without extending its expiry", () => {
  const restored = parseDemoSessionSnapshot(
    serializeDemoSessionSnapshot(snapshot),
    now + 1,
  );
  assert.equal(authenticated(restored), true);
  assert.equal(restored.verifications[0].issuedAt, now);
  assert.equal(restored.verifications[0].expiresAt, now + DEMO_SESSION_TTL);
  const later = parseDemoSessionSnapshot(
    serializeDemoSessionSnapshot(restored),
    now + 6 * 86400000,
  );
  assert.equal(authenticated(later, "okx", now + 6 * 86400000), true);
  assert.equal(later.verifications[0].expiresAt, now + DEMO_SESSION_TTL);
});

test("the verification cache is per wallet, independent of token/trade and supported network", () => {
  for (const network of ["assetchain", "bnb"]) {
    assert.equal(
      authenticated({ ...snapshot, connection: { ...connection, network } }),
      true,
    );
  }
  const other = {
    ...snapshot,
    connection: { wallet: "metamask", network: "bnb" },
  };
  assert.equal(authenticated(other, "metamask"), false);
  const both = {
    ...other,
    verifications: [
      ...snapshot.verifications,
      createDemoVerification("metamask", now + 1),
    ],
  };
  assert.equal(authenticated(both, "metamask"), true);
  assert.equal(authenticated({ ...both, connection }), true);
  assert.equal(authenticated({ ...snapshot, connection: undefined }), false);
  assert.equal(authenticated({ ...snapshot, verifications: [] }), false);
});

test("actual and public accounts never inherit local demo authorization, even at a known address", () => {
  for (const source of ["wallet", "public"]) {
    assert.equal(
      demoSessionAuthenticated({
        source,
        account: DEMO_WALLET_ACCOUNTS.okx,
        connection,
        verification,
        now,
      }),
      false,
    );
  }
  assert.equal(
    demoSessionAuthenticated({
      source: "demo",
      account: DEMO_WALLET_ACCOUNTS.brave,
      connection,
      verification,
      now,
    }),
    false,
  );
  assert.equal(
    validDemoVerification(
      { ...verification, account: DEMO_WALLET_ACCOUNTS.brave },
      "okx",
      now,
    ),
    false,
  );
});

test("expired, future-issued, widened and malformed verification cannot grant a session", () => {
  assert.equal(
    validDemoVerification(verification, "okx", now + DEMO_SESSION_TTL - 1),
    true,
  );
  assert.equal(
    validDemoVerification(verification, "okx", now + DEMO_SESSION_TTL),
    false,
  );
  for (const invalid of [
    { ...verification, source: "wallet" },
    { ...verification, wallet: "metamask" },
    { ...verification, issuedAt: now + 1 },
    { ...verification, issuedAt: -1 },
    { ...verification, expiresAt: verification.expiresAt + 1 },
    { ...verification, expiresAt: Infinity },
    null,
    [],
    true,
  ])
    assert.equal(validDemoVerification(invalid, "okx", now), false);
  const expired = parseDemoSessionSnapshot(
    serializeDemoSessionSnapshot(snapshot),
    now + DEMO_SESSION_TTL,
  );
  assert.deepEqual(expired.connection, connection);
  assert.deepEqual(expired.verifications, []);
  assert.equal(authenticated(expired), false);
});

test("storage restores only the versioned sample schema and bounded recognized identities", () => {
  for (const invalid of [
    null,
    "{",
    "null",
    "[]",
    "true",
    '"demo"',
    JSON.stringify({ ...snapshot, version: 2 }),
    JSON.stringify({ ...snapshot, source: "wallet" }),
    "x".repeat(150001),
  ])
    assert.deepEqual(
      parseDemoSessionSnapshot(invalid, now),
      EMPTY_DEMO_SESSION,
    );
  const invalidConnection = parseDemoSessionSnapshot(
    JSON.stringify({
      ...snapshot,
      connection: { wallet: "unknown", network: "bnb" },
    }),
    now,
  );
  assert.equal(invalidConnection.connection, undefined);
  assert.equal(authenticated(invalidConnection), false);
  const expiredNow = parseDemoSessionSnapshot(
    JSON.stringify({
      ...snapshot,
      verifications: [verification, verification, verification, verification],
    }),
    now,
  );
  assert.deepEqual(expiredNow.verifications, []);
  assert.deepEqual(
    parseDemoSessionSnapshot(
      serializeDemoSessionSnapshot(EMPTY_DEMO_SESSION),
      now,
    ),
    EMPTY_DEMO_SESSION,
  );
});
