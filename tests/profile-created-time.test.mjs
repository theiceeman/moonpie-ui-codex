import assert from "node:assert/strict";
import { test } from "node:test";
import { profileCreationAge } from "../lib/profile-created-time.ts";

const createdAt = "2026-10-20T12:00:00.000Z";
const created = Date.parse(createdAt);

test("actual creation time overrides an accelerated simulated market age", () => {
  assert.equal(
    profileCreationAge({ createdAt, illustrativeAge: 3600 }, created + 3000),
    3,
  );
  assert.equal(profileCreationAge({ createdAt }, created + 3999), 3);
  assert.equal(
    profileCreationAge({ createdAt, illustrativeAge: -1 }, created),
    0,
  );
});

test("present invalid, noncanonical and future timestamps cannot fall back to illustrative age", () => {
  for (const value of [
    "",
    "invalid",
    "2026-10-20",
    "2026-10-20T12:00:00Z",
    "2026-10-20T12:00:00.000+00:00",
    "2026-02-30T12:00:00.000Z",
    "2026-10-20T12:00:01.000Z",
    null,
  ])
    assert.equal(
      profileCreationAge({ createdAt: value, illustrativeAge: 3600 }, created),
      undefined,
      String(value),
    );
  for (const now of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ])
    assert.equal(
      profileCreationAge({ createdAt, illustrativeAge: 3600 }, now),
      undefined,
    );
});

test("only an absent timestamp permits finite nonnegative whole-second fixture ages", () => {
  assert.equal(profileCreationAge({ illustrativeAge: 0 }), 0);
  assert.equal(profileCreationAge({ illustrativeAge: 3600 }), 3600);
  assert.equal(
    profileCreationAge({ createdAt: undefined, illustrativeAge: 900 }),
    900,
  );
  for (const illustrativeAge of [
    undefined,
    -1,
    0.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    "3600",
    null,
  ])
    assert.equal(profileCreationAge({ illustrativeAge }), undefined);
  assert.equal(profileCreationAge({}), undefined);
});
