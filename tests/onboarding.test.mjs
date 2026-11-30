import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hasCompletedOnboarding,
  ONBOARDING_VERSION,
  onboardingCompletionRecord,
  onboardingSection,
} from "../lib/onboarding.ts";

test("only an explicit completion record for the current welcome version suppresses first visit", () => {
  assert.equal(hasCompletedOnboarding(null), false);
  assert.equal(hasCompletedOnboarding("true"), false);
  assert.equal(hasCompletedOnboarding("not json"), false);
  assert.equal(
    hasCompletedOnboarding(JSON.stringify({ version: ONBOARDING_VERSION })),
    false,
  );
  assert.equal(
    hasCompletedOnboarding(
      JSON.stringify({ version: "previous", completedAt: 1 }),
    ),
    false,
  );
  assert.equal(
    hasCompletedOnboarding(
      JSON.stringify({ version: ONBOARDING_VERSION, completedAt: -1 }),
    ),
    false,
  );
  assert.equal(
    hasCompletedOnboarding(onboardingCompletionRecord(172800)),
    true,
  );
});

test("a completion never accepts an invalid clock and preserves its actual version", () => {
  for (const time of [-1, Infinity, NaN])
    assert.throws(() => onboardingCompletionRecord(time));
  assert.deepEqual(JSON.parse(onboardingCompletionRecord(24)), {
    version: ONBOARDING_VERSION,
    completedAt: 24,
  });
});

test("reopen requests can select only real onboarding sections", () => {
  for (const section of ["welcome", "whats-new", "get-started"])
    assert.equal(onboardingSection(section), section);
  for (const section of [null, undefined, "__proto__", "wallet", 1])
    assert.equal(onboardingSection(section), "welcome");
});
