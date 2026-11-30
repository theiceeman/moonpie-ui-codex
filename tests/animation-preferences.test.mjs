import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ANIMATION_PREFERENCES_KEY,
  animationAllowed,
  animationCategories,
  DEFAULT_ANIMATION_PREFERENCES,
  parseAnimationPreferences,
} from "../components/layout/animation-preferences-storage.ts";

test("saved animation choices retain independent booleans without changing defaults", () => {
  const expected = {
    carousels: false,
    entrances: true,
    updates: false,
    scrolling: false,
  };
  const parsed = parseAnimationPreferences(JSON.stringify(expected));
  assert.deepEqual(parsed, expected);
  assert.ok(Object.isFrozen(parsed));
  assert.deepEqual(DEFAULT_ANIMATION_PREFERENCES, {
    carousels: true,
    entrances: true,
    updates: true,
    scrolling: true,
  });
  assert.equal(ANIMATION_PREFERENCES_KEY, "MoonPie-animation-preferences");
  assert.deepEqual(
    parseAnimationPreferences(
      JSON.stringify({ ...expected, unrelated: "ignored" }),
    ),
    expected,
  );
});

test("malformed, incomplete and coerced storage values cannot change animation policy", () => {
  for (const stored of [
    null,
    "",
    "{",
    "null",
    "[]",
    "true",
    '"false"',
    "0",
    "{}",
    '{"carousels":false}',
    '{"carousels":"false","entrances":true,"updates":true}',
    '{"carousels":0,"entrances":true,"updates":true}',
    '{"carousels":true,"entrances":null,"updates":true}',
    '{"carousels":true,"entrances":true,"updates":true,"scrolling":"false"}',
  ])
    assert.equal(parseAnimationPreferences(stored), undefined);
});

test("device reduced motion overrides every saved category without erasing choices", () => {
  const preferences = {
    carousels: false,
    entrances: true,
    updates: true,
    scrolling: true,
  };
  const before = { ...preferences };
  for (const category of animationCategories) {
    assert.equal(
      animationAllowed(preferences, category, false),
      preferences[category],
    );
    assert.equal(animationAllowed(preferences, category, true), false);
  }
  assert.deepEqual(preferences, before);
});

test("older three-category choices migrate without losing paused animations", () => {
  assert.deepEqual(
    parseAnimationPreferences(
      '{"carousels":false,"entrances":true,"updates":false}',
    ),
    {
      carousels: false,
      entrances: true,
      updates: false,
      scrolling: true,
    },
  );
});
