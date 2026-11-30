import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createDemoLaunchExecutor,
  isCompletedDemoLaunch,
  launchDemoInputKey,
  launchInitialBuyUnits,
} from "../lib/launch-demo.ts";

const account = "0x1111111111111111111111111111111111111111";
const now = 1792400000000;
function input(mode = "quick") {
  return {
    chain: "assetchain",
    account,
    details: {
      mode,
      name: "Moon Test",
      symbol: "MOON",
      image: new File(["test"], "token.png", { type: "image/png" }),
      description: "Selected details",
      socialLinks: {
        website: "https://example.com",
        telegram: "",
        twitter: "",
      },
      ...(mode === "quick"
        ? { liquidityAmount: "0.000000000000000001" }
        : { percentage: "30" }),
    },
  };
}
function execute(context, options = {}) {
  const events = [];
  const controller = new AbortController();
  const promise = createDemoLaunchExecutor(options.scenario)({
    input: context,
    signal: controller.signal,
    onProgress: (event) => events.push(event),
    recovery: options.recovery,
  });
  return { events, controller, promise };
}

test("Quick and Structured retain V1 launch order without invented live identity", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now });
  for (const mode of ["quick", "structured"]) {
    const context = input(mode);
    const run = execute(context);
    t.mock.timers.tick(7000);
    const result = await run.promise;
    assert.deepEqual(
      run.events.map((event) => event.stage),
      [
        "checking-network",
        "signing-in",
        "uploading",
        "checking-access",
        "awaiting-approval",
        "deploying",
        "deployed",
        "saving-metadata",
        "completed",
      ],
    );
    assert.equal(result.source, "demo");
    assert.equal(result.deployment.account, account);
    assert.equal(result.deployment.chain, "assetchain");
    assert.equal(isCompletedDemoLaunch(result, context), true);
    assert.equal(
      isCompletedDemoLaunch(result, { ...context, chain: "bnb" }),
      false,
    );
    assert.equal(Object.isFrozen(result.deployment), true);
    assert.equal("transactionHash" in result, false);
    assert.equal("contractAddress" in result.deployment, false);
    assert.equal("tokenId" in result, false);
  }
});

test("Quick zero buy needs no payment approval while exact positive dust is retained", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  assert.equal(launchInitialBuyUnits("0.000000000000000001"), BigInt(1));
  assert.equal(launchInitialBuyUnits(".5"), BigInt("500000000000000000"));
  assert.equal(launchInitialBuyUnits("1."), BigInt("1000000000000000000"));
  assert.equal(launchInitialBuyUnits("0.0000000000000000001"), undefined);
  for (const initialBuyUnit of ["payment", "token"]) {
    const context = input();
    context.details.initialBuyUnit = initialBuyUnit;
    context.details.liquidityAmount = "";
    context.paymentBalance = "0";
    const run = execute(context);
    t.mock.timers.tick(7000);
    await run.promise;
    assert.equal(
      run.events.some((event) => event.stage === "awaiting-approval"),
      false,
    );
  }
});

test("BNB launch estimates remain unavailable before any approval or processing stage", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const mode of ["quick", "structured"]) {
    const context = { ...input(mode), chain: "bnb", paymentBalance: "0" };
    assert.ok(launchDemoInputKey(context));
    const run = execute(context);
    await assert.rejects(run.promise, { code: "configuration-unavailable" });
    t.mock.timers.tick(10000);
    assert.deepEqual(run.events, []);
  }
});

test("rejection, upload, deployment and metadata failures stay distinct", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const scenario of [
    "wallet-rejected",
    "upload-error",
    "deploy-error",
    "metadata-error",
  ]) {
    const run = execute(input(), { scenario });
    const rejected = assert.rejects(run.promise, (error) => {
      assert.equal(error.code, scenario);
      assert.equal(Boolean(error.deployment), scenario === "metadata-error");
      return true;
    });
    t.mock.timers.tick(7000);
    await rejected;
    assert.equal(
      run.events.some((event) => event.stage === "completed"),
      false,
    );
    assert.equal(
      run.events.some((event) => event.stage === "deployed"),
      scenario === "metadata-error",
    );
  }
});

test("metadata retry reuses the accepted deployment and never re-deploys", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = input("structured");
  const run = execute(context, { scenario: "metadata-error" });
  let checkpoint;
  const rejected = assert.rejects(run.promise, (error) => {
    checkpoint = error.deployment;
    return true;
  });
  t.mock.timers.tick(7000);
  await rejected;
  const retry = execute(context, { recovery: checkpoint });
  assert.equal(retry.events[0].stage, "saving-metadata");
  t.mock.timers.tick(1400);
  const result = await retry.promise;
  assert.equal(result.deployment, checkpoint);
  assert.deepEqual(
    retry.events.map((event) => event.stage),
    ["saving-metadata", "completed"],
  );
  for (const changed of [
    { ...context, chain: "bnb" },
    { ...context, account: "0x2222222222222222222222222222222222222222" },
    { ...context, details: { ...context.details, name: "Changed" } },
    {
      ...context,
      details: {
        ...context.details,
        image: new File(["test"], "token.png", { type: "image/png" }),
      },
    },
  ]) {
    const invalid = execute(changed, { recovery: checkpoint });
    await assert.rejects(invalid.promise, { code: "invalid-input" });
    assert.deepEqual(invalid.events, []);
  }
  const forged = execute(context, { recovery: { ...checkpoint } });
  await assert.rejects(forged.promise, { code: "invalid-input" });
});

test("Quick unit semantics bind review and recovery while approvals use canonical payment cost", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = input();
  const paymentKey = launchDemoInputKey(context);
  assert.equal(
    paymentKey,
    launchDemoInputKey({
      ...context,
      details: { ...context.details, initialBuyUnit: "payment" },
    }),
  );
  assert.notEqual(
    paymentKey,
    launchDemoInputKey({
      ...context,
      details: { ...context.details, initialBuyUnit: "token" },
    }),
  );
  context.details.initialBuyUnit = "token";
  context.details.liquidityAmount = "400000";
  context.paymentBalance = "1.01";
  const run = execute(context, { scenario: "metadata-error" });
  let checkpoint;
  const failure = assert.rejects(run.promise, (error) => {
    checkpoint = error.deployment;
    return error.code === "metadata-error";
  });
  t.mock.timers.tick(7000);
  await failure;
  assert.ok(run.events.some((event) => event.stage === "awaiting-approval"));
  const changedUnit = execute(
    {
      ...context,
      details: { ...context.details, initialBuyUnit: "payment" },
    },
    { recovery: checkpoint },
  );
  await assert.rejects(changedUnit.promise, { code: "invalid-input" });
  assert.deepEqual(changedUnit.events, []);
  const tooLittle = execute({
    ...context,
    paymentBalance: "1.009999999999999999",
  });
  await assert.rejects(tooLittle.promise, { code: "insufficient-balance" });
  assert.deepEqual(tooLittle.events, []);
  const retry = execute(
    { ...context, paymentBalance: "0" },
    { recovery: checkpoint },
  );
  t.mock.timers.tick(1400);
  assert.equal((await retry.promise).deployment, checkpoint);
  assert.deepEqual(
    retry.events.map((event) => event.stage),
    ["saving-metadata", "completed"],
  );
  const bnb = execute({ ...context, chain: "bnb" });
  await assert.rejects(bnb.promise, { code: "configuration-unavailable" });
  assert.deepEqual(bnb.events, []);
});

test("invalid input rejects before progress; identities bind social data and exact amount", async () => {
  const context = input();
  for (const invalid of [
    { ...context, chain: undefined },
    { ...context, chain: "unknown" },
    { ...context, account: "not-an-account" },
    {
      ...context,
      details: { ...context.details, liquidityAmount: "0.0000000000000000001" },
    },
    {
      ...context,
      details: {
        ...context.details,
        image: new File([], "empty.png", { type: "image/png" }),
      },
    },
  ]) {
    const run = execute(invalid);
    await assert.rejects(run.promise, { code: "invalid-input" });
    assert.deepEqual(run.events, []);
  }
  const key = launchDemoInputKey(context);
  assert.notEqual(key, launchDemoInputKey({ ...context, chain: "bnb" }));
  assert.notEqual(
    key,
    launchDemoInputKey({
      ...context,
      details: { ...context.details, liquidityAmount: "0.000000000000000002" },
    }),
  );
  assert.notEqual(
    key,
    launchDemoInputKey({
      ...context,
      details: {
        ...context.details,
        socialLinks: { website: "https://other.example" },
      },
    }),
  );
});

test("cancel before or during launch emits no late completion and preserves a post-deploy checkpoint", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const after of [0, 2000, 5600]) {
    const run = execute(input());
    const rejected = assert.rejects(run.promise, { name: "AbortError" });
    t.mock.timers.tick(after);
    run.controller.abort();
    const count = run.events.length;
    t.mock.timers.tick(10000);
    await rejected;
    assert.equal(run.events.length, count);
    assert.equal(
      run.events.some((event) => event.stage === "deployed"),
      after >= 5200,
    );
    assert.equal(
      run.events.some((event) => event.stage === "completed"),
      false,
    );
  }
  const controller = new AbortController();
  controller.abort();
  const events = [];
  await assert.rejects(
    createDemoLaunchExecutor()({
      input: input(),
      signal: controller.signal,
      onProgress: (event) => events.push(event),
    }),
    { name: "AbortError" },
  );
  assert.deepEqual(events, []);
});

test("accepted details are snapshotted before asynchronous stages", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = input();
  const key = launchDemoInputKey(context);
  const run = execute(context);
  context.chain = "bnb";
  context.details.name = "Changed while pending";
  context.details.socialLinks.website = "https://changed.example";
  t.mock.timers.tick(7000);
  const result = await run.promise;
  assert.equal(result.deployment.requestKey, key);
  assert.equal(result.deployment.chain, "assetchain");
});

test("cancellation after deployment can resume metadata with the same checkpoint", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = input();
  const run = execute(context);
  const rejected = assert.rejects(run.promise, { name: "AbortError" });
  t.mock.timers.tick(5600);
  const checkpoint = run.events.find(
    (event) => event.stage === "deployed",
  ).deployment;
  run.controller.abort();
  await rejected;
  const retry = execute(context, { recovery: checkpoint });
  t.mock.timers.tick(1400);
  assert.equal((await retry.promise).deployment, checkpoint);
  assert.deepEqual(
    retry.events.map((event) => event.stage),
    ["saving-metadata", "completed"],
  );
});

test("unaffordable Quick and Structured launches reject before any processing stage", async () => {
  const contexts = [
    input(),
    input("structured"),
    { ...input(), paymentBalance: "0" },
  ];
  contexts[0].details.liquidityAmount = "1250";
  contexts[1].details.percentage = "50";
  for (const context of contexts) {
    const run = execute(context);
    await assert.rejects(run.promise, { code: "insufficient-balance" });
    assert.deepEqual(run.events, []);
  }
});

test("saving metadata for an accepted deployment does not spend or recheck the balance", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const context = input("structured");
  const run = execute(context, { scenario: "metadata-error" });
  let checkpoint;
  const rejected = assert.rejects(run.promise, (error) => {
    checkpoint = error.deployment;
    return error.code === "metadata-error";
  });
  t.mock.timers.tick(7000);
  await rejected;
  const retry = execute(
    { ...context, paymentBalance: "0" },
    { recovery: checkpoint },
  );
  t.mock.timers.tick(1400);
  assert.equal((await retry.promise).deployment, checkpoint);
  assert.deepEqual(
    retry.events.map((event) => event.stage),
    ["saving-metadata", "completed"],
  );
});
