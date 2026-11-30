import assert from "node:assert/strict";
import { test } from "node:test";
import {
  captureLaunchDraft,
  draftImageNeedsWrite,
  isEmptyLaunchDraft,
  matchesSavedLaunchDraft,
  parseStoredLaunchDraft,
  restoreLaunchDraft,
} from "../features/create/launch-draft-storage.ts";

function values(mode = "quick") {
  return {
    mode,
    name: "",
    symbol: "",
    description: "",
    socialLinks: { telegram: "", twitter: "", website: "" },
    ...(mode === "quick"
      ? { liquidityAmount: "", initialBuyUnit: "payment" }
      : { percentage: "" }),
  };
}

test("incomplete public drafts retain exact text and both raw amount units", () => {
  const captured = captureLaunchDraft(
    {
      ...values(),
      name: "Still typing?",
      symbol: "$",
      liquidityAmount: ".",
      initialBuyUnit: "token",
      socialLinks: { website: "https://", telegram: "t.me/" },
    },
    { payment: "1.", token: "." },
  );
  assert.ok(captured);
  const restored = restoreLaunchDraft(captured.draft);
  assert.equal(restored.values.name, "Still typing?");
  assert.equal(restored.values.liquidityAmount, ".");
  assert.equal(restored.values.initialBuyUnit, "token");
  assert.equal(restored.values.socialLinks.website, "https://");
  assert.deepEqual(restored.unitDrafts, { payment: "1.", token: "." });
});

test("storage projects only allowlisted fields, never wallet or execution state", () => {
  const captured = captureLaunchDraft({
    ...values(),
    name: "Public draft",
    wallet: "0xprivate-context",
    provider: { request: "permission" },
    reviewed: { amount: "20" },
    acceptedDeployment: "do-not-resume",
    socialLinks: { website: "example", auth: "secret" },
  });
  assert.ok(captured);
  const encoded = JSON.stringify(captured.draft);
  for (const forbidden of [
    "wallet",
    "provider",
    "reviewed",
    "acceptedDeployment",
    "auth",
    "secret",
    "0xprivate-context",
  ]) {
    assert.equal(encoded.includes(forbidden), false);
  }
  assert.equal(captured.draft.fields.name, "Public draft");
});

test("version, mode, unit and bounded field validation rejects corrupt drafts", () => {
  const draft = captureLaunchDraft(values()).draft;
  for (const bad of [
    { ...draft, version: 2 },
    { ...draft, mode: "bridge" },
    { ...draft, fields: [] },
    { ...draft, fields: { ...draft.fields, initialBuyUnit: "USD" } },
    { ...draft, fields: { ...draft.fields, name: "x".repeat(31) } },
    { ...draft, fields: { ...draft.fields, description: "x".repeat(10_001) } },
    { ...draft, unitDrafts: { token: "0".repeat(257) } },
    {
      ...draft,
      fields: { ...draft.fields, socialLinks: { website: "x".repeat(2049) } },
    },
  ])
    assert.equal(parseStoredLaunchDraft(bad), undefined);
  const legacy = {
    ...draft,
    fields: { ...draft.fields, initialBuyUnit: undefined },
  };
  assert.equal(parseStoredLaunchDraft(legacy).fields.initialBuyUnit, "payment");
});

test("mode drafts stay separate and a clean reset is recognized without losing allocation edits", () => {
  const quick = captureLaunchDraft(values()).draft;
  const structured = captureLaunchDraft(values("structured")).draft;
  assert.equal(isEmptyLaunchDraft(quick), true);
  assert.equal(isEmptyLaunchDraft(structured), true);
  assert.equal(
    isEmptyLaunchDraft(
      captureLaunchDraft({ ...values("structured"), percentage: "30" }).draft,
    ),
    false,
  );
  assert.equal(
    isEmptyLaunchDraft(captureLaunchDraft(values(), { token: "400" }).draft),
    false,
  );
  assert.equal(
    parseStoredLaunchDraft({
      ...structured,
      fields: { ...structured.fields, percentage: "90" },
    }),
    undefined,
  );
  assert.equal(restoreLaunchDraft(structured).values.mode, "structured");
});

test("unfinished Structured allocation restores blank while explicit saved choices are retained", () => {
  const blank = captureLaunchDraft(values("structured")).draft;
  assert.equal(blank.fields.percentage, "");
  assert.equal(restoreLaunchDraft(blank).values.percentage, "");
  assert.equal(isEmptyLaunchDraft(blank), true);

  const missing = { ...blank, fields: { ...blank.fields } };
  delete missing.fields.percentage;
  const parsedMissing = parseStoredLaunchDraft(missing);
  assert.equal(parsedMissing.fields.percentage, "");
  assert.equal(restoreLaunchDraft(parsedMissing).values.percentage, "");
  assert.equal(isEmptyLaunchDraft(parsedMissing), true);

  for (const percentage of ["10", "20", "30", "40", "50"]) {
    const old = { ...blank, fields: { ...blank.fields, percentage } };
    const preserved = parseStoredLaunchDraft(old);
    assert.equal(preserved.fields.percentage, percentage);
    assert.equal(restoreLaunchDraft(preserved).values.percentage, percentage);
    assert.equal(isEmptyLaunchDraft(preserved), false);
  }
});

test("image Blob restoration preserves filename, MIME and bytes using the existing image guard", async () => {
  const image = new File(["saved-photo"], "my-token.png", {
    type: "image/png",
    lastModified: 1234,
  });
  const captured = captureLaunchDraft({ ...values(), image });
  assert.ok(captured);
  assert.equal(captured.image, image);
  assert.equal(isEmptyLaunchDraft(captured.draft), false);
  const restored = restoreLaunchDraft(
    captured.draft,
    new Blob([await image.arrayBuffer()], { type: image.type }),
  );
  assert.ok(restored.values.image instanceof File);
  assert.equal(restored.values.image.name, "my-token.png");
  assert.equal(restored.values.image.lastModified, 1234);
  assert.equal(await restored.values.image.text(), "saved-photo");
  assert.equal(
    restoreLaunchDraft(
      captured.draft,
      new Blob(["bad"], { type: "text/plain" }),
    ).values.image,
    undefined,
  );
  assert.equal(
    captureLaunchDraft({
      ...values(),
      image: new File(["html"], "bad.html", { type: "text/html" }),
    }),
    undefined,
  );
});

test("oversize or invalid image metadata cannot bypass the shared 10MB/MIME boundary", () => {
  const base = captureLaunchDraft(values()).draft;
  const valid = {
    name: "image.png",
    type: "image/png",
    size: 1,
    lastModified: 0,
  };
  for (const image of [
    { ...valid, size: 10 * 1024 * 1024 + 1 },
    { ...valid, size: 0 },
    { ...valid, type: "image/webp" },
    { ...valid, lastModified: -1 },
    { ...valid, name: "x".repeat(256) },
  ])
    assert.equal(parseStoredLaunchDraft({ ...base, image }), undefined);
  assert.deepEqual(
    parseStoredLaunchDraft({ ...base, image: valid }).image,
    valid,
  );
});

test("interleaved tab metadata saves recheck the committed image revision atomically", () => {
  const image = new File(["image-a"], "token.png", { type: "image/png" });
  const draft = captureLaunchDraft({ ...values(), image }).draft;
  const tabA = {
    ...draft,
    image: { ...draft.image, revision: "tab-a-image-0001" },
  };
  const tabB = {
    ...draft,
    image: { ...draft.image, revision: "tab-b-image-0002" },
  };
  assert.equal(draftImageNeedsWrite(tabA, "tab-a-image-0001"), false);
  // Same name/MIME/length is insufficient: another tab's different bytes must
  // be replaced before tab A can commit metadata that describes image A.
  assert.equal(draftImageNeedsWrite(tabB, "tab-a-image-0001"), true);
  assert.equal(draftImageNeedsWrite(undefined, "tab-a-image-0001"), true);
  assert.equal(draftImageNeedsWrite(tabA, undefined), true);
  assert.equal(
    draftImageNeedsWrite(captureLaunchDraft(values()).draft, undefined),
    false,
  );
});

test("launch completion matches the saved draft without clearing another tab's changes", () => {
  const image = new File(["art"], "token.png", { type: "image/png" });
  const draft = captureLaunchDraft({ ...values(), name: "First", image }).draft;
  const saved = {
    ...draft,
    image: { ...draft.image, revision: "test-image-0001" },
  };
  assert.equal(matchesSavedLaunchDraft(structuredClone(saved), saved), true);
  assert.equal(matchesSavedLaunchDraft(undefined, saved), false);
  assert.equal(
    matchesSavedLaunchDraft(
      { ...saved, fields: { ...saved.fields, name: "Second" } },
      saved,
    ),
    false,
  );
  assert.equal(
    matchesSavedLaunchDraft({ ...saved, unitDrafts: { token: "5" } }, saved),
    false,
  );
  assert.equal(
    matchesSavedLaunchDraft(
      { ...saved, image: { ...saved.image, revision: "test-image-0002" } },
      saved,
    ),
    false,
  );
});
