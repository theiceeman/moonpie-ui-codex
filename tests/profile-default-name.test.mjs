import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultProfileName,
  PROFILE_DEFAULT_NAME_CATALOG,
  profileDisplayNameChange,
  withDefaultProfileName,
} from "../lib/profile-default-name.ts";

const account = "0xAbCdEf1234567890123456789012345678901234";

test("the displayed default stays unpersisted and clearing a stored name requests a reset", () => {
  const name = defaultProfileName(account);
  assert.equal(profileDisplayNameChange(account, name), undefined);
  assert.equal(profileDisplayNameChange(account, ` ${name} `), undefined);
  assert.equal(profileDisplayNameChange(account, " "), undefined);
  assert.equal(
    profileDisplayNameChange(account, "Moon Ace", "Moon Ace"),
    undefined,
  );
  assert.equal(profileDisplayNameChange(account, " ", "Moon Ace"), "");
  assert.equal(profileDisplayNameChange(account, " ", name), "");
  assert.equal(profileDisplayNameChange(account, " Moon Ace "), "Moon Ace");
});

test("default names are deterministic and case-insensitive without runtime randomness", () => {
  assert.equal(
    defaultProfileName("0x2222222222222222222222222222222222222222"),
    "MoonPepe9",
  );
  const name = defaultProfileName(account);
  assert.equal(name, defaultProfileName(account.toLowerCase()));
  assert.equal(
    name,
    defaultProfileName(account.toUpperCase().replace("0X", "0x")),
  );
  for (let count = 0; count < 20; count++)
    assert.equal(defaultProfileName(account), name);
  assert.match(name, /^[A-Za-z]+\d{1,3}$/);
});

test("generated names are eight or nine characters and cover the concise community catalog", () => {
  const names = new Set();
  const catalog = new Set();
  const lengths = new Set();
  for (let value = 0; value < 256; value++) {
    const name = defaultProfileName(
      `0x${value.toString(16).padStart(40, "0")}`,
    );
    assert.ok(name.length === 8 || name.length === 9);
    assert.match(name, /^[A-Za-z0-9]+$/);
    const [, stem, suffix] = /^([A-Za-z]+)(\d{1,3})$/.exec(name);
    assert.ok(PROFILE_DEFAULT_NAME_CATALOG.includes(stem));
    assert.equal(suffix.length, Math.min(3, 9 - stem.length));
    names.add(name);
    catalog.add(stem);
    lengths.add(name.length);
  }
  assert.ok(names.size > PROFILE_DEFAULT_NAME_CATALOG.length);
  assert.equal(catalog.size, PROFILE_DEFAULT_NAME_CATALOG.length);
  assert.deepEqual(lengths, new Set([8, 9]));
});

test("malformed or non-wallet inputs never receive an invented identity", () => {
  for (const bad of [
    "",
    "moonpie",
    "0x123",
    ` ${account}`,
    `${account}/profile`,
  ]) {
    assert.equal(defaultProfileName(bad), undefined);
    assert.equal(
      withDefaultProfileName(bad, { displayName: "Moon" }),
      undefined,
    );
  }
});

test("the demo projection preserves custom names, avatars and legacy fields without mutating input", () => {
  const custom = Object.freeze({
    displayName: "MoonPeepCaptain",
    avatar: "data:image/png;base64,example",
    bio: "Existing bio",
  });
  assert.equal(custom.displayName.length, 15);
  assert.deepEqual(withDefaultProfileName(account, custom), custom);
  const blank = Object.freeze({ ...custom, displayName: " " });
  const projected = withDefaultProfileName(account, blank);
  assert.equal(projected.displayName, defaultProfileName(account));
  assert.equal(projected.avatar, custom.avatar);
  assert.equal(projected.bio, custom.bio);
  assert.equal(blank.displayName, " ");
  assert.ok(Object.isFrozen(projected));
  assert.deepEqual(withDefaultProfileName(account), {
    displayName: defaultProfileName(account),
  });
});
