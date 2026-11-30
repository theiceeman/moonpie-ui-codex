import assert from "node:assert/strict";
import { test } from "node:test";
import { createDemoLaunchExecutor } from "../lib/launch-demo.ts";
import { createDemoLaunchToken } from "../lib/launch-local-token.ts";
import { sampleLaunchDetails } from "../lib/launch-sample.ts";

const account = "0x2222222222222222222222222222222222222222";
function sample(mode = "quick", nonce = 1) {
  return sampleLaunchDetails(
    new File(["sample-image"], "sample.jpg", { type: "image/jpeg" }),
    mode,
    nonce,
  );
}
function run(details, scenario = "success", recovery) {
  const events = [];
  const pending = createDemoLaunchExecutor(scenario)({
    input: { chain: "assetchain", details, account },
    recovery,
    signal: new AbortController().signal,
    onProgress: (event) => events.push(event),
  });
  return { events, pending };
}

test("sample fill supplies valid image, required fields, and the current launch mode", () => {
  const quick = sample();
  const structured = sample("structured", 2);
  assert.equal(quick.mode, "quick");
  assert.equal(quick.liquidityAmount, "1");
  assert.equal(quick.image.type, "image/jpeg");
  assert.ok(quick.image.size > 0);
  assert.equal(structured.mode, "structured");
  assert.equal(structured.percentage, "10");
  assert.notEqual(quick.name, structured.name);
  assert.notEqual(quick.symbol, structured.symbol);
  assert.throws(() =>
    sampleLaunchDetails(
      new File([], "empty.jpg", { type: "image/jpeg" }),
      "quick",
      1,
    ),
  );
  assert.throws(() => sampleLaunchDetails(quick.image, "quick", 0));
});

test("only a completed launch creates a correctly bound local record with no invented market value", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1792400000000 });
  const details = sample();
  const launch = run(details);
  t.mock.timers.tick(7000);
  const result = await launch.pending;
  const record = createDemoLaunchToken(details, result, "blob:local-sample");
  assert.equal(record.id, result.deployment.id);
  assert.equal(record.chain, "assetchain");
  assert.equal(record.chain, result.deployment.chain);
  assert.match(record.id, /^demo-launch-/);
  assert.equal(record.name, details.name);
  assert.equal(record.symbol, details.symbol);
  assert.equal(record.owner, account);
  assert.equal(record.description, details.description);
  assert.equal(record.image, "blob:local-sample");
  assert.equal(record.marketCap, 0);
  assert.equal(record.bonded, 0);
  assert.equal(record.verified, false);
  assert.equal(record.featured, false);
  assert.equal(record.createdAt, new Date(result.completedAt).toISOString());
  assert.equal(record.demoDetails.source, "demo-launch");
  assert.equal(record.demoDetails.checkpointId, result.deployment.id);
  assert.equal(record.demoDetails.mode, details.mode);
  assert.equal(record.demoDetails.creatorAllocationPercent, 0);
  assert.deepEqual(record.demoDetails.socialLinks, details.socialLinks);
  assert.equal(Object.isFrozen(record.demoDetails), true);
  assert.equal(Object.isFrozen(record.demoDetails.socialLinks), true);
  assert.equal(Object.isFrozen(record), true);
  assert.throws(() =>
    createDemoLaunchToken(
      { ...details, symbol: "CHANGED" },
      result,
      "blob:local-sample",
    ),
  );
  assert.throws(() =>
    createDemoLaunchToken(
      { ...details, initialBuyUnit: "token" },
      result,
      "blob:local-sample",
    ),
  );
  assert.throws(() =>
    createDemoLaunchToken(details, { ...result }, "blob:local-sample"),
  );
  assert.throws(() =>
    createDemoLaunchToken(
      details,
      { ...result, deployment: { ...result.deployment, chain: "bnb" } },
      "blob:local-sample",
    ),
  );
  assert.throws(() =>
    createDemoLaunchToken(
      details,
      result,
      "https://untrusted.example/image.jpg",
    ),
  );
  assert.equal("contractAddress" in record, false);
  assert.equal("transactionHash" in record, false);
});

test("failed metadata has no discoverable record; recovery retains the same stable deployment identity", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const details = sample("structured");
  const launch = run(details, "metadata-error");
  let checkpoint;
  const failure = assert.rejects(launch.pending, (error) => {
    checkpoint = error.deployment;
    return error.code === "metadata-error";
  });
  t.mock.timers.tick(7000);
  await failure;
  const fabricated = {
    source: "demo",
    deployment: checkpoint,
    completedAt: Date.now(),
  };
  assert.throws(() =>
    createDemoLaunchToken(details, fabricated, "blob:local-sample"),
  );
  const retry = run(details, "success", checkpoint);
  t.mock.timers.tick(1400);
  const result = await retry.pending;
  const first = createDemoLaunchToken(details, result, "blob:local-sample");
  const again = createDemoLaunchToken(details, result, "blob:local-sample");
  assert.equal(first.id, checkpoint.id);
  assert.equal(again.id, first.id);
  assert.deepEqual(
    retry.events.map((event) => event.stage),
    ["saving-metadata", "completed"],
  );
});
