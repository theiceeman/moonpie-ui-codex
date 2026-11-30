import assert from "node:assert/strict";
import { test } from "node:test";
import { accountDisplay } from "../lib/account-display.ts";

test("account presentation keeps the original identity for links and copying", () => {
  const address = "0xAbCd12345678901234567890123456789012EFAb";
  const identity = accountDisplay(address);
  assert.equal(identity.address, address);
  assert.equal(identity.avatarSeed, address.toLowerCase());
  assert.equal(identity.label, "0xAbCd…EFAb");
  assert.equal(identity.displayName, undefined);
  assert.equal(identity.profileHref, `/profile/${address}?preview=local`);
  assert.equal(
    accountDisplay(address.toLowerCase()).avatarSeed,
    identity.avatarSeed,
  );
});

test("only an explicitly supplied display name replaces the address label", () => {
  const address = "0x2222222222222222222222222222222222222222";
  assert.equal(accountDisplay(address, "   ").label, "0x2222…2222");
  const named = accountDisplay(address, "  Moon baker  ");
  assert.equal(named.label, "Moon baker");
  assert.equal(named.displayName, "Moon baker");
  assert.equal(named.shortAddress, "0x2222…2222");
  assert.equal(named.address, address);
  assert.equal(named.profileHref, `/profile/${address}?preview=local`);
});
