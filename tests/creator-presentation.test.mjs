import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import { creatorPresentation } from "../lib/creator-presentation.ts";
import { defaultProfileName } from "../lib/profile-default-name.ts";

test("public fixture creators have varied compact stable names while keeping raw identities", () => {
  const labels = new Set();
  for (const token of Tokens) {
    const identity = creatorPresentation({
      address: token.owner,
      source: "public",
    });
    assert.ok(identity.label.length <= 9);
    assert.ok(!identity.label.startsWith("0x"));
    assert.equal(identity.address, token.owner);
    assert.ok(identity.profileHref.includes(encodeURIComponent(token.owner)));
    assert.equal(
      identity.shortAddress,
      `${token.owner.slice(0, 6)}…${token.owner.slice(-4)}`,
    );
    assert.equal(
      identity.label,
      creatorPresentation({
        address: token.owner.toLowerCase(),
        source: "public",
      }).label,
    );
    labels.add(identity.label);
  }
  assert.ok(labels.size >= 20);
});

test("real and demo wallets get stable display names while trusted custom names win", () => {
  const address = "0x2222222222222222222222222222222222222222";
  assert.equal(
    creatorPresentation({ address, source: "demo" }).label,
    defaultProfileName(address),
  );
  assert.equal(
    creatorPresentation({ address, source: "wallet" }).label,
    defaultProfileName(address),
  );
  for (const source of ["wallet", "public", "demo"]) {
    const identity = creatorPresentation({
      address,
      source,
      trustedDisplayName: " Moon Captain ",
    });
    assert.equal(identity.label, "Moon Captain");
    assert.equal(identity.address, address);
    assert.equal(identity.shortAddress, "0x2222…2222");
  }
});

test("legacy public-owner labels do not weaken wallet-account validation", () => {
  const legacy = Tokens.find(
    (token) => defaultProfileName(token.owner) === undefined,
  );
  assert.ok(legacy);
  assert.ok(
    creatorPresentation({ address: legacy.owner, source: "public" }).label
      .length <= 9,
  );
  assert.equal(defaultProfileName(legacy.owner), undefined);
  for (const address of [
    "0x123",
    "moonpie",
    " 0x12345678",
    "0x12345678/profile",
  ]) {
    assert.equal(
      creatorPresentation({ address, source: "public" }).displayName,
      undefined,
    );
  }
});
