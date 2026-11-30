import assert from "node:assert/strict";
import { test } from "node:test";
import {
  adoptLaunchDraft,
  captureLaunchDraft,
  clearLaunchDraft,
  launchDraftStorageKey,
  memoryLaunchDraft,
  saveLaunchDraft,
} from "../features/create/launch-draft-storage.ts";
import {
  launchDraftSourceOnConnect,
  launchExecutionDraftScope,
  launchExecutionNotice,
} from "../features/create/launch-execution-policy.ts";

const account = "0x1111111111111111111111111111111111111111";
const deployment = "0x2222222222222222222222222222222222222222";
const context = {
  mode: "testnet",
  chain: "assetchain",
  chainId: 42421,
  providerId: "metamask",
  account,
  deployment,
};

test("real launch draft scopes include mode, selected chain, provider, account and deployment", () => {
  assert.equal(
    launchExecutionDraftScope({ ...context, mode: "demo" }),
    undefined,
  );
  const scope = launchExecutionDraftScope(context);
  assert.equal(launchDraftStorageKey("quick"), "quick");
  assert.notEqual(launchDraftStorageKey("quick", scope), "quick");
  assert.equal(
    scope,
    launchExecutionDraftScope({
      ...context,
      account: account.toUpperCase(),
      deployment: deployment.toUpperCase(),
    }),
  );
  for (const changed of [
    { mode: "mainnet" },
    { chain: "bnb" },
    { chainId: 97 },
    { providerId: "okx" },
    { account: "0x3333333333333333333333333333333333333333" },
    { deployment: "0x4444444444444444444444444444444444444444" },
    { account: undefined },
    { deployment: undefined },
  ])
    assert.notEqual(
      scope,
      launchExecutionDraftScope({ ...context, ...changed }),
    );
  assert.notEqual(
    launchDraftStorageKey("quick", scope),
    launchDraftStorageKey("structured", scope),
  );
});

test("real draft save and clear cannot replace the retained Demo draft even when persistent storage fails", async () => {
  const value = (name) =>
    captureLaunchDraft({
      mode: "quick",
      name,
      symbol: "",
      description: "",
      socialLinks: {},
      liquidityAmount: "",
      initialBuyUnit: "payment",
    }).draft;
  const scope = launchExecutionDraftScope(context);
  await saveLaunchDraft(value("Demo draft"), undefined).catch(() => {});
  await saveLaunchDraft(value("Testnet draft"), undefined, scope).catch(
    () => {},
  );
  assert.equal(memoryLaunchDraft("quick").values.name, "Demo draft");
  assert.equal(memoryLaunchDraft("quick", scope).values.name, "Testnet draft");
  await clearLaunchDraft("quick", scope).catch(() => {});
  assert.equal(memoryLaunchDraft("quick", scope), undefined);
  assert.equal(memoryLaunchDraft("quick").values.name, "Demo draft");
});

test("approved Testnet keeps the normal form while Mainnet retains its execution notice", () => {
  assert.equal(launchExecutionNotice("demo", "assetchain"), undefined);
  assert.equal(
    launchExecutionNotice("mainnet", "assetchain"),
    "Mainnet execution is disabled.",
  );
  assert.equal(launchExecutionNotice("testnet", "bnb"), undefined);
  assert.equal(launchExecutionNotice("testnet", "assetchain"), undefined);
  assert.throws(() => launchDraftStorageKey("quick", ""));
  assert.throws(() => launchDraftStorageKey("quick", "x".repeat(769)));
  assert.throws(() => launchDraftStorageKey("quick", "unsafe\nnamespace"));
});

test("first connection adopts only the immediately preceding anonymous Testnet launch scope", () => {
  for (const target of [context, { ...context, chain: "bnb", chainId: 97 }]) {
    const anonymous = launchExecutionDraftScope({
      mode: "testnet",
      chain: target.chain,
      deployment: target.deployment,
    });
    assert.equal(launchDraftSourceOnConnect(anonymous, target), anonymous);
    for (const different of [
      { account: undefined },
      { chain: target.chain === "bnb" ? "assetchain" : "bnb" },
      { deployment: "0x3333333333333333333333333333333333333333" },
      { mode: "mainnet" },
      { mode: "demo" },
    ])
      assert.equal(
        launchDraftSourceOnConnect(anonymous, { ...target, ...different }),
        undefined,
      );
    assert.equal(
      launchDraftSourceOnConnect(launchExecutionDraftScope(target), {
        ...target,
        account: "0x3333333333333333333333333333333333333333",
      }),
      undefined,
    );
  }
});

test("adoption preserves editable fields and image only in the connected draft slot", async () => {
  const target = launchExecutionDraftScope({
    ...context,
    chain: "bnb",
    chainId: 97,
  });
  const source = launchExecutionDraftScope({
    mode: "testnet",
    chain: "bnb",
    deployment,
  });
  const other = launchExecutionDraftScope({
    ...context,
    chain: "bnb",
    chainId: 97,
    account: "0x3333333333333333333333333333333333333333",
  });
  const image = new File(["sample"], "token.png", {
    type: "image/png",
    lastModified: 1,
  });
  for (const mode of ["quick", "structured"]) {
    const { draft } = captureLaunchDraft({
      mode,
      image,
      name: "Before wallet",
      symbol: "BEFORE",
      description: "A pre-wallet draft",
      socialLinks: { website: "https://example.com" },
      ...(mode === "quick"
        ? { liquidityAmount: "", initialBuyUnit: "payment" }
        : { percentage: "" }),
    });
    const saving = saveLaunchDraft(draft, image, source).catch(() => {});
    const adopting = adoptLaunchDraft(draft, image, source, target).catch(
      () => {},
    );
    await Promise.all([saving, adopting]);
    const accepted = memoryLaunchDraft(mode, target);
    assert.equal(accepted.values.name, "Before wallet");
    assert.equal(accepted.values.symbol, "BEFORE");
    assert.equal(accepted.values.description, "A pre-wallet draft");
    assert.equal(accepted.values.socialLinks.website, "https://example.com");
    assert.equal(accepted.values.image, image);
    assert.equal(memoryLaunchDraft(mode, source), undefined);
    assert.equal(memoryLaunchDraft(mode, other), undefined);
  }
});
