import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isProfileAvatar,
  PROFILE_AVATAR_MAX_BYTES,
  PROFILE_DISPLAY_NAME_MAX_LENGTH,
  parseStoredProfileIdentity,
  profileIdentityKey,
  serializeProfileIdentity,
} from "../lib/profile-identity.ts";

const account = "0xAbCdEf1234567890123456789012345678901234";
const other = "0x1111111111111111111111111111111111111111";
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const avatar = `data:image/png;base64,${png.toString("base64")}`;

test("identity storage is case-insensitive and bound to the exact wallet address", () => {
  const key = profileIdentityKey(account);
  assert.equal(key, profileIdentityKey(account.toLowerCase()));
  assert.notEqual(key, profileIdentityKey(other));
  for (const bad of ["", "moonpie", "0x123", ` ${account}`, `${account}/other`])
    assert.equal(profileIdentityKey(bad), undefined);
  const raw = serializeProfileIdentity(account, {
    displayName: "Moon baker",
    avatar,
    bio: "Building on MoonPie.",
  });
  assert.deepEqual(parseStoredProfileIdentity(raw, account.toLowerCase()), {
    displayName: "Moon baker",
    avatar,
    bio: "Building on MoonPie.",
  });
  assert.equal(parseStoredProfileIdentity(raw, other), undefined);
});

test("only public editable fields persist and blank edits restore address defaults", () => {
  const raw = serializeProfileIdentity(account, {
    displayName: "  Moon baker  ",
    bio: " First line\nSecond line ",
    avatar,
    wallet: "never-persist",
    authenticated: true,
    balance: "12345",
    transaction: { hash: "not-profile-data" },
  });
  assert.deepEqual(JSON.parse(raw), {
    version: 1,
    address: account.toLowerCase(),
    displayName: "Moon baker",
    avatar,
    bio: "First line\nSecond line",
  });
  assert.deepEqual(
    parseStoredProfileIdentity(
      serializeProfileIdentity(account, { displayName: " ", bio: "\n" }),
      account,
    ),
    {},
  );
});

test("corrupt, unsupported and oversized stored records stay unavailable", () => {
  const valid = JSON.parse(
    serializeProfileIdentity(account, { displayName: "Moon" }),
  );
  for (const value of [
    null,
    [],
    { ...valid, version: 2 },
    { ...valid, address: other },
    { ...valid, displayName: "x".repeat(41) },
    { ...valid, bio: "x".repeat(161) },
    { ...valid, displayName: "New\nname" },
    { ...valid, bio: "hello\u0000world" },
    { ...valid, displayName: 123 },
    { ...valid, authenticated: true },
    { ...valid, avatar: "https://example.com/avatar.png" },
    { ...valid, avatar: "blob:local-untrusted" },
  ])
    assert.equal(
      parseStoredProfileIdentity(JSON.stringify(value), account),
      undefined,
    );
  assert.equal(parseStoredProfileIdentity("{bad json", account), undefined);
  assert.equal(
    parseStoredProfileIdentity(" ".repeat(3 * 1024 * 1024), account),
    undefined,
  );
  assert.equal(
    serializeProfileIdentity(account, {
      displayName: "x".repeat(PROFILE_DISPLAY_NAME_MAX_LENGTH + 1),
    }),
    undefined,
  );
  assert.equal(
    serializeProfileIdentity(account, { bio: "x".repeat(161) }),
    undefined,
  );
});

test("new saves cap names at 15 while bounded legacy names preserve the rest of the identity", () => {
  assert.equal(PROFILE_DISPLAY_NAME_MAX_LENGTH, 15);
  const accepted = "x".repeat(PROFILE_DISPLAY_NAME_MAX_LENGTH);
  assert.equal(
    parseStoredProfileIdentity(
      serializeProfileIdentity(account, { displayName: accepted }),
      account,
    ).displayName,
    accepted,
  );
  for (const name of ["x".repeat(16), "x".repeat(20), "x".repeat(40)]) {
    assert.equal(
      serializeProfileIdentity(account, { displayName: name }),
      undefined,
    );
    const legacy = JSON.stringify({
      version: 1,
      address: account,
      displayName: name,
      avatar,
      bio: "Still here",
    });
    const migrated = parseStoredProfileIdentity(legacy, account);
    assert.deepEqual(migrated, {
      displayName: accepted,
      avatar,
      bio: "Still here",
    });
    assert.equal(
      JSON.parse(serializeProfileIdentity(account, migrated)).displayName
        .length,
      PROFILE_DISPLAY_NAME_MAX_LENGTH,
    );
  }
  const emojiBoundary = JSON.stringify({
    version: 1,
    address: account,
    displayName: `${"x".repeat(PROFILE_DISPLAY_NAME_MAX_LENGTH - 1)}😀 tail`,
    avatar,
    bio: "Keep me",
  });
  assert.deepEqual(parseStoredProfileIdentity(emojiBoundary, account), {
    displayName: "x".repeat(PROFILE_DISPLAY_NAME_MAX_LENGTH - 1),
    avatar,
    bio: "Keep me",
  });
});

test("avatar policy accepts only bounded base64 raster data with matching signatures", () => {
  assert.equal(isProfileAvatar(avatar), true);
  assert.equal(
    isProfileAvatar(
      `data:image/jpeg;base64,${Buffer.from([255, 216, 255, 224]).toString("base64")}`,
    ),
    true,
  );
  assert.equal(
    isProfileAvatar(
      `data:image/webp;base64,${Buffer.from("RIFF1234WEBP").toString("base64")}`,
    ),
    true,
  );
  for (const bad of [
    "https://example.com/avatar.png",
    "javascript:alert(1)",
    "data:image/svg+xml;base64,PHN2Zy8+",
    "data:image/png;base64,PHN2Zy8+",
    "data:image/jpeg;base64,iVBORw0KGgo=",
    "data:image/png;base64,",
    `${avatar}!`,
    `${avatar}\n`,
    "data:image/png;base64,iVBORw0KGgo",
    "data:image/png;base64,iVBORw0KGgo===",
    "data:image/png;base64,====",
  ])
    assert.equal(isProfileAvatar(bad), false);
  const exact = Buffer.alloc(PROFILE_AVATAR_MAX_BYTES);
  png.copy(exact);
  assert.equal(
    isProfileAvatar(`data:image/png;base64,${exact.toString("base64")}`),
    true,
  );
  const large = Buffer.concat([exact, Buffer.from([0])]);
  assert.equal(
    isProfileAvatar(`data:image/png;base64,${large.toString("base64")}`),
    false,
  );
});
