import assert from "node:assert/strict";
import { test } from "node:test";
import {
  readWalletPreference,
  saveWalletPreference,
} from "../lib/wallet/storage.ts";

test("wallet choice is restricted to known providers and remains isolated by environment key", () => {
  const values = new Map([
    ["demo", "okx"],
    ["testnet", "metamask"],
    ["unknown", "fixture-admin"],
  ]);
  const storage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
  assert.equal(readWalletPreference(storage, "testnet"), "metamask");
  assert.equal(readWalletPreference(storage, "unknown"), undefined);
  assert.equal(saveWalletPreference(storage, "testnet"), true);
  assert.equal(readWalletPreference(storage, "testnet"), undefined);
  assert.equal(readWalletPreference(storage, "demo"), "okx");
});

test("blocked browser storage cannot throw during connection, restoration or disconnect", () => {
  const storage = {
    getItem() {
      throw Error("blocked");
    },
    setItem() {
      throw Error("quota");
    },
    removeItem() {
      throw Error("blocked");
    },
  };
  assert.equal(readWalletPreference(storage, "testnet"), undefined);
  assert.equal(saveWalletPreference(storage, "testnet", "okx"), false);
  assert.equal(saveWalletPreference(storage, "testnet"), false);
  assert.equal(readWalletPreference(undefined, "testnet"), undefined);
  assert.equal(saveWalletPreference(undefined, "testnet", "okx"), false);
});
