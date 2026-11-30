import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createPrivacyConsent,
  isAnalyticsAllowed,
  PRIVACY_CONSENT_VERSION,
  PRIVACY_STORAGE_KEY,
  parsePrivacyConsent,
  readPrivacyConsent,
  savePrivacyConsent,
} from "../lib/privacy-consent.ts";

const now = Date.UTC(2026, 9, 24, 12);

test("optional analytics starts denied unless a current explicit choice exists", () => {
  assert.equal(isAnalyticsAllowed(undefined), false);
  assert.equal(isAnalyticsAllowed(null), false);
  const essentialOnly = createPrivacyConsent(false, now);
  assert.equal(essentialOnly.essential, true);
  assert.equal(essentialOnly.version, PRIVACY_CONSENT_VERSION);
  assert.equal(isAnalyticsAllowed(essentialOnly), false);
  assert.equal(isAnalyticsAllowed(createPrivacyConsent(true, now)), true);
  assert.equal(
    isAnalyticsAllowed({ ...createPrivacyConsent(true, now), version: 0 }),
    false,
  );
  assert.equal(
    isAnalyticsAllowed({
      ...createPrivacyConsent(true, now),
      essential: false,
    }),
    false,
  );
  assert.equal(Object.isFrozen(essentialOnly), true);
});

test("malformed, stale-version and future records cannot enable analytics", () => {
  const current = createPrivacyConsent(true, now);
  for (const raw of [
    undefined,
    null,
    "",
    "{",
    "null",
    "true",
    "[]",
    JSON.stringify({ ...current, version: 0 }),
    JSON.stringify({ ...current, version: 2 }),
    JSON.stringify({ ...current, essential: false }),
    JSON.stringify({ ...current, analytics: "true" }),
    JSON.stringify({ ...current, analytics: 1 }),
    JSON.stringify({ ...current, updatedAt: 0 }),
    JSON.stringify({ ...current, updatedAt: "2026-10-24" }),
    JSON.stringify({ ...current, updatedAt: now + 6 * 60_000 }),
    JSON.stringify({ ...current, unexpected: true }),
    JSON.stringify({ version: 1, essential: true, updatedAt: now }),
  ]) {
    assert.equal(parsePrivacyConsent(raw, now), undefined, String(raw));
  }
  assert.deepEqual(parsePrivacyConsent(JSON.stringify(current), now), current);
});

test("saving, reload and revocation use the same strict preference model", () => {
  const entries = new Map();
  const storage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  };
  assert.equal(readPrivacyConsent(storage, now), undefined);
  const granted = savePrivacyConsent(storage, true, now);
  assert.equal(granted.persisted, true);
  assert.equal(isAnalyticsAllowed(readPrivacyConsent(storage, now)), true);
  assert.equal(entries.has(PRIVACY_STORAGE_KEY), true);
  const revoked = savePrivacyConsent(storage, false, now + 1000);
  assert.equal(revoked.persisted, true);
  assert.equal(
    isAnalyticsAllowed(readPrivacyConsent(storage, now + 1000)),
    false,
  );
  entries.delete(PRIVACY_STORAGE_KEY);
  assert.equal(isAnalyticsAllowed(readPrivacyConsent(storage, now)), false);
});

test("blocked storage fails closed on read but retains an explicit current-tab choice", () => {
  const storage = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("quota");
    },
  };
  assert.equal(readPrivacyConsent(storage, now), undefined);
  const granted = savePrivacyConsent(storage, true, now);
  assert.equal(granted.persisted, false);
  assert.equal(isAnalyticsAllowed(granted.consent), true);
  const revoked = savePrivacyConsent(storage, false, now + 1);
  assert.equal(revoked.persisted, false);
  assert.equal(isAnalyticsAllowed(revoked.consent), false);
  assert.equal(readPrivacyConsent(storage, now), undefined);
});

test("a quota-failed revocation removes an old grant before it can return on reload", () => {
  const entries = new Map([
    [PRIVACY_STORAGE_KEY, JSON.stringify(createPrivacyConsent(true, now))],
  ]);
  const storage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem() {
      throw new Error("quota");
    },
    removeItem: (key) => entries.delete(key),
  };
  assert.equal(isAnalyticsAllowed(readPrivacyConsent(storage, now)), true);
  const revoked = savePrivacyConsent(storage, false, now + 1000);
  assert.equal(revoked.persisted, false);
  assert.equal(isAnalyticsAllowed(revoked.consent), false);
  assert.equal(readPrivacyConsent(storage, now + 1000), undefined);
});
