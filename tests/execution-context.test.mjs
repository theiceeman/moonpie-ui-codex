import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canExecuteContext,
  createExecutionEpoch,
  createSubmittedOperation,
  EXECUTION_MODE_STORAGE_KEY,
  EXECUTION_STORAGE_PREFIX,
  executionFingerprint,
  getStoredExecutionMode,
  markOperationUnknown,
  parseExecutionContext,
  parseExecutionDraft,
  parseExecutionMode,
  parseSubmittedOperation,
  readExecutionDraft,
  readSubmittedOperations,
  recordReceiptObservation,
  recordSubmittedOperation,
  saveExecutionDraft,
  saveExecutionMode,
  TESTNET_CHAIN_ID,
  TESTNET_FACTORY,
} from "../lib/execution-context.ts";

const account = "0x1234567890123456789012345678901234567890";
const otherAccount = "0x2234567890123456789012345678901234567890";
const txHash = `0x${"ab".repeat(32)}`;
const otherHash = `0x${"cd".repeat(32)}`;
const blockHash = `0x${"ef".repeat(32)}`;
const context = {
  mode: "testnet",
  chainId: TESTNET_CHAIN_ID,
  deployment: TESTNET_FACTORY,
  providerId: "okx:announced-01",
  account,
  sourceId: "enugu-v3:approved-candidate",
};
const intent = { kind: "create", to: TESTNET_FACTORY, amount: "0" };
function memory(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}
function pending(hash = txHash) {
  return createSubmittedOperation(
    context,
    hash,
    intent,
    1_793_383_000_000 + (hash === txHash ? 0 : 1),
  );
}
function receipt(status = "0x1", patch = {}) {
  return {
    transactionHash: txHash,
    from: account,
    to: TESTNET_FACTORY,
    blockNumber: "0x1234",
    blockHash,
    status,
    ...patch,
  };
}

test("restoration defaults to Testnet without saving a choice or importing wallet state", () => {
  const storage = memory({
    "moonpie:selected-wallet": "okx",
    "moonpie:demo-session": "financial-fixture",
  });
  for (const value of [undefined, null, "production", "TESTNET", {}, 42421])
    assert.equal(parseExecutionMode(value), "testnet");
  assert.equal(getStoredExecutionMode(), "testnet");
  assert.equal(
    getStoredExecutionMode({
      getItem() {
        throw Error("denied");
      },
    }),
    "testnet",
  );
  assert.equal(getStoredExecutionMode(storage), "testnet");
  assert.equal(storage.values.has(EXECUTION_MODE_STORAGE_KEY), false);
  assert.equal(saveExecutionMode(storage, "demo").status, "ok");
  assert.equal(getStoredExecutionMode(storage), "demo");
  assert.equal(saveExecutionMode(storage, "testnet").status, "ok");
  assert.equal(getStoredExecutionMode(storage), "testnet");
  assert.equal(storage.values.get("moonpie:selected-wallet"), "okx");
  assert.equal(storage.values.get("moonpie:demo-session"), "financial-fixture");
  assert.equal(EXECUTION_MODE_STORAGE_KEY, `${EXECUTION_STORAGE_PREFIX}:mode`);
  assert.equal(saveExecutionMode(storage, "mainnet").status, "ok");
  assert.equal(getStoredExecutionMode(storage), "mainnet");
  assert.equal(canExecuteContext({ ...context, mode: "mainnet" }), false);
});

test("a real execution fingerprint pins chain, deployment, source, provider and account", () => {
  const fingerprint = executionFingerprint(context);
  assert.ok(fingerprint);
  assert.equal(
    fingerprint,
    executionFingerprint({
      ...context,
      account: account.toUpperCase().replace("0X", "0x"),
    }),
  );
  for (const patch of [
    { chainId: 42420 },
    { deployment: account },
    { mode: "mainnet" },
    { mode: "unexpected" },
    { account: "0x0" },
    { providerId: "__proto__" },
    { sourceId: "../../production" },
  ]) {
    assert.equal(executionFingerprint({ ...context, ...patch }), undefined);
    assert.equal(canExecuteContext({ ...context, ...patch }), false);
  }
  for (const patch of [
    { account: otherAccount },
    { providerId: "metamask:announced-02" },
    { sourceId: "enugu-v3:changed-source" },
    { mode: "demo" },
  ])
    assert.notEqual(
      executionFingerprint({ ...context, ...patch }),
      fingerprint,
    );
  assert.equal(
    parseExecutionContext(Object.assign(Object.create(context), {})),
    undefined,
  );
  assert.equal(Object.isFrozen(parseExecutionContext(context)), true);
});

test("scoped drafts preserve incomplete input while discarding authority and secrets", () => {
  const storage = memory({ "MoonPie-launch-drafts": "original-demo-draft" });
  const draft = {
    version: 1,
    context,
    savedAt: 1_793_383_000_000,
    fields: {
      name: "In progress",
      amount: ".",
      symbol: "$",
      privateKey: "do-not-copy",
      allowance: "approved",
      provider: {},
    },
    session: "never-copy",
  };
  assert.equal(saveExecutionDraft(storage, draft).status, "ok");
  assert.deepEqual(readExecutionDraft(storage, context).value.fields, {
    name: "In progress",
    symbol: "$",
    amount: ".",
  });
  assert.equal(
    readExecutionDraft(storage, { ...context, account: otherAccount }).status,
    "empty",
  );
  assert.equal(
    readExecutionDraft(storage, { ...context, providerId: "rabby" }).status,
    "empty",
  );
  assert.equal(
    readExecutionDraft(storage, { ...context, mode: "demo" }).status,
    "empty",
  );
  assert.equal(
    storage.values.get("MoonPie-launch-drafts"),
    "original-demo-draft",
  );
  const encoded = [...storage.values]
    .filter(([key]) => key.startsWith(EXECUTION_STORAGE_PREFIX))
    .map(([, value]) => value)
    .join("");
  for (const text of ["privateKey", "do-not-copy", "allowance", "session"])
    assert.equal(encoded.includes(text), false);
  assert.equal(
    parseExecutionDraft({
      ...draft,
      fields: { description: "x".repeat(10_001) },
    }),
    undefined,
  );
});

test("a draft stored under a different embedded context is rejected, not migrated", () => {
  const storage = memory();
  saveExecutionDraft(storage, {
    version: 1,
    context,
    savedAt: 1,
    fields: { name: "Own draft" },
  });
  const key = [...storage.values.keys()][0];
  storage.setItem(
    key,
    JSON.stringify({
      version: 1,
      context: { ...context, account: otherAccount },
      savedAt: 1,
      fields: { name: "Other wallet" },
    }),
  );
  assert.equal(readExecutionDraft(storage, context).status, "invalid");
});

test("a hash received after switching mode is checkpointed against its original context", () => {
  const storage = memory();
  const captured = parseExecutionContext(context);
  saveExecutionMode(storage, "mainnet");
  const operation = createSubmittedOperation(captured, txHash, intent, 100);
  assert.equal(recordSubmittedOperation(storage, operation).status, "ok");
  assert.equal(
    readSubmittedOperations(storage, captured).value[0].hash,
    txHash,
  );
  assert.equal(
    readSubmittedOperations(storage, { ...context, account: otherAccount })
      .status,
    "empty",
  );
  assert.equal(
    readSubmittedOperations(storage, { ...context, mode: "mainnet" }).status,
    "invalid",
  );
  assert.equal(getStoredExecutionMode(storage), "mainnet");
  assert.equal(operation.context.mode, "testnet");
  assert.equal(Object.isFrozen(operation), true);
  assert.equal(Object.isFrozen(operation.context), true);
  assert.equal(Object.isFrozen(operation.intent), true);
});

test("journal writes are idempotent and cannot rewrite a submitted operation's intent", () => {
  const storage = memory(),
    operation = pending();
  assert.equal(recordSubmittedOperation(storage, operation).status, "ok");
  assert.equal(recordSubmittedOperation(storage, operation).status, "ok");
  assert.equal(
    recordSubmittedOperation(storage, {
      ...operation,
      intent: { ...intent, amount: "1" },
    }).status,
    "conflict",
  );
  assert.equal(
    recordSubmittedOperation(storage, {
      ...operation,
      submittedAt: operation.submittedAt + 1,
    }).status,
    "conflict",
  );
  assert.equal(readSubmittedOperations(storage, context).value.length, 1);
  assert.equal(
    readSubmittedOperations(storage, context).value[0].intent.amount,
    "0",
  );
});

test("recovering receipts requires the original hash, sender, target and mined status", () => {
  const storage = memory();
  recordSubmittedOperation(storage, pending());
  for (const patch of [
    { transactionHash: otherHash },
    { from: otherAccount },
    { to: otherAccount },
    { blockNumber: "0x00" },
    { blockHash: "0xabc" },
    { status: "0x2" },
    { from: null },
  ])
    assert.equal(
      recordReceiptObservation(storage, context, txHash, receipt("0x1", patch))
        .status,
      "invalid",
    );
  assert.equal(
    readSubmittedOperations(storage, context).value[0].status,
    "pending",
  );
  assert.equal(
    recordReceiptObservation(storage, context, txHash, receipt()).value.status,
    "confirmed",
  );
  assert.equal(
    recordSubmittedOperation(storage, pending()).value.status,
    "confirmed",
  );
  assert.equal(
    markOperationUnknown(storage, context, txHash).value.status,
    "confirmed",
  );
  assert.equal(
    recordReceiptObservation(storage, context, txHash, null).value.status,
    "confirmed",
  );
});

test("RPC failure is unresolved, null receipts stay pending and an actual reverted receipt stays reverted", () => {
  const storage = memory();
  recordSubmittedOperation(storage, pending());
  assert.equal(
    markOperationUnknown(storage, context, txHash).value.status,
    "unknown",
  );
  assert.equal(
    recordReceiptObservation(storage, context, txHash, null).value.status,
    "pending",
  );
  assert.equal(
    recordReceiptObservation(storage, context, txHash, receipt("0x0")).value
      .status,
    "reverted",
  );
  assert.equal(
    markOperationUnknown(storage, context, txHash).value.status,
    "reverted",
  );
  assert.equal(
    recordReceiptObservation(
      storage,
      { ...context, account: otherAccount },
      txHash,
      receipt(),
    ).status,
    "empty",
  );
});

test("receipt state without a receipt and malformed precision are never restored as complete", () => {
  const operation = pending();
  for (const patch of [
    { status: "confirmed" },
    { status: "reverted" },
    { hash: "0x1234" },
    { intent: { ...intent, amount: 1 } },
    { intent: { ...intent, amount: "1e18" } },
    { intent: { ...intent, amount: "1.5" } },
    { intent: { ...intent, amount: String(1n << 256n) } },
    { context: { ...context, mode: "demo" } },
    { context: { ...context, chainId: 42420 } },
  ])
    assert.equal(
      parseSubmittedOperation({ ...operation, ...patch }),
      undefined,
    );
  const exact = (1n << 256n) - 1n;
  assert.equal(
    createSubmittedOperation(context, txHash, {
      ...intent,
      amount: String(exact),
    }).intent.amount,
    String(exact),
  );
  assert.equal(
    parseSubmittedOperation({
      ...operation,
      privateKey: "no",
      intent: { ...intent, authorization: "no" },
    }).privateKey,
    undefined,
  );
});

test("storage absence, quota and corrupt journals retain a hash in the returned in-memory value", () => {
  const operation = pending(),
    denied = {
      getItem() {
        throw Error("denied");
      },
      setItem() {
        throw Error("denied");
      },
    };
  assert.equal(
    recordSubmittedOperation(undefined, operation).status,
    "unavailable",
  );
  assert.equal(
    recordSubmittedOperation(undefined, operation).value.hash,
    txHash,
  );
  assert.equal(recordSubmittedOperation(denied, operation).status, "error");
  const full = {
    getItem: () => null,
    setItem() {
      throw Error("quota");
    },
  };
  assert.equal(recordSubmittedOperation(full, operation).status, "error");
  assert.equal(recordSubmittedOperation(full, operation).value.hash, txHash);
  const storage = memory();
  recordSubmittedOperation(storage, operation);
  const key = [...storage.values.keys()][0];
  storage.setItem(key, "corrupt-json");
  assert.equal(
    recordSubmittedOperation(storage, pending(otherHash)).status,
    "invalid",
  );
  assert.equal(storage.getItem(key), "corrupt-json");
  storage.setItem(key, JSON.stringify([operation, operation]));
  assert.equal(readSubmittedOperations(storage, context).status, "invalid");
  storage.setItem(key, "x".repeat(250_001));
  assert.equal(readSubmittedOperations(storage, context).status, "invalid");
});

test("a full journal is explicit and never prunes unresolved submissions to make room", () => {
  const storage = memory();
  recordSubmittedOperation(storage, pending());
  const key = [...storage.values.keys()][0];
  const many = Array.from({ length: 200 }, (_, index) =>
    createSubmittedOperation(
      context,
      `0x${index.toString(16).padStart(64, "0")}`,
      intent,
      index,
    ),
  );
  storage.setItem(key, JSON.stringify(many));
  const result = recordSubmittedOperation(storage, pending());
  assert.equal(result.status, "full");
  assert.equal(result.value.hash, txHash);
  assert.equal(readSubmittedOperations(storage, context).value.length, 200);
});

test("freshness rejects old async work after source, provider, account or generation changes", () => {
  const epoch = createExecutionEpoch(),
    token = epoch.capture(context);
  assert.equal(epoch.isCurrent(token, context), true);
  for (const patch of [
    { account: otherAccount },
    { sourceId: "enugu-new" },
    { providerId: "metamask" },
    { mode: "demo" },
  ])
    assert.equal(epoch.isCurrent(token, { ...context, ...patch }), false);
  epoch.invalidate();
  assert.equal(epoch.isCurrent(token, context), false);
  assert.equal(
    epoch.isCurrent(epoch.capture({ ...context, mode: "mainnet" }), {
      ...context,
      mode: "mainnet",
    }),
    false,
  );
});
