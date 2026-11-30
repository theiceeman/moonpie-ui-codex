import assert from "node:assert/strict";
import { test } from "node:test";

const account = `0x${"1".repeat(40)}`;
const other = `0x${"2".repeat(40)}`;
const address = `0x${"3".repeat(40)}`;
function record(index, chain = "assetchain", owner = account, action = "buy") {
  return {
    mode: "testnet",
    action,
    hash: `0x${index.toString(16).padStart(64, "0")}`,
    context: {
      chain,
      chainId: chain === "bnb" ? 97 : 42421,
      account: owner,
      exchange: address,
      token: address,
      paymentToken: address,
      direction: "buy",
      amount: "1",
    },
    to: address,
    data: "0x3610724e",
    submittedAt: index,
  };
}
let moduleId = 0;
const fresh = () =>
  import(`../lib/testnet/trade-journal.ts?journal=${++moduleId}`);

test("session recovery retains the original hash before failing writes and reads, preserving previous stored records", async () => {
  const { recordTestnetTradeSubmission: write, readTestnetTradeJournal: read } =
    await fresh();
  const previous = record(1);
  let disk = JSON.stringify([previous]);
  let unreadable = false;
  const storage = {
    getItem() {
      if (unreadable) throw Error("Storage blocked");
      return disk;
    },
    setItem() {
      throw Error("Quota exceeded");
    },
  };
  const pending = { ...record(2), factory: address };
  assert.equal(write(pending, storage).persistent, false);
  pending.context.account = other;
  pending.hash = record(99).hash;
  unreadable = true;
  const recovered = read(storage);
  assert.equal(recovered.unavailable, true);
  assert.deepEqual(
    recovered.records.map((item) => item.hash),
    [previous.hash, record(2).hash],
  );
  assert.equal(recovered.records[1].context.account, account);
  assert.equal(recovered.records[0].factory, undefined);
  assert.equal(recovered.records[1].factory, address);
  assert.equal(disk, JSON.stringify([previous]));
  assert.equal(read().records.length, 2);
  disk = "[]";
});

test("wallet/account changes never alias original hashes across chains, accounts or approval actions", async () => {
  const { recordTestnetTradeSubmission: write, readTestnetTradeJournal: read } =
    await fresh();
  const entries = [
    record(5),
    record(5, "bnb"),
    record(5, "assetchain", other),
    record(5, "assetchain", account, "approve"),
  ];
  for (const item of entries) write(item);
  const retained = read().records;
  assert.equal(retained.length, 4);
  assert.equal(
    retained.filter((item) => item.context.account === other).length,
    1,
  );
  assert.equal(
    retained.filter((item) => item.context.chainId === 97).length,
    1,
  );
  assert.equal(retained.filter((item) => item.action === "approve").length, 1);
  write(record(5));
  assert.equal(read().records.length, 4);
});

test("protected trades retain their route and original factory across reloads", async () => {
  const { recordTestnetTradeSubmission: write } = await fresh();
  let disk = "[]";
  const storage = {
    getItem: () => disk,
    setItem: (_key, value) => {
      disk = value;
    },
  };
  const pending = {
    ...record(2, "bnb"),
    route: "protected-curve",
    factory: address,
    context: { ...record(2, "bnb").context, factory: address },
  };
  assert.equal(write(pending, storage).persistent, true);
  const { readTestnetTradeJournal: read } = await fresh();
  assert.deepEqual(read(storage).records, [pending]);
  assert.equal(
    write({ ...pending, factory: other }, storage).persistent,
    false,
  );
});

test("merged persistence deduplicates and retains the newest fifty while rejecting malformed storage", async () => {
  const { recordTestnetTradeSubmission: write, readTestnetTradeJournal: read } =
    await fresh();
  let disk = JSON.stringify([record(1)]);
  const storage = {
    getItem: () => disk,
    setItem: (_key, value) => {
      disk = value;
    },
  };
  for (let index = 2; index <= 61; index++)
    assert.equal(write(record(index), storage).persistent, true);
  const retained = read(storage);
  assert.equal(retained.unavailable, false);
  assert.equal(retained.records.length, 50);
  assert.equal(retained.records[0].submittedAt, 12);
  assert.equal(retained.records[49].submittedAt, 61);
  assert.equal(JSON.parse(disk).length, 50);
  disk = "invalid JSON";
  assert.equal(read(storage).unavailable, true);
  assert.equal(read(storage).records.length, 50);
  assert.equal(write(record(62), storage).persistent, false);
  assert.equal(disk, "invalid JSON");
});
