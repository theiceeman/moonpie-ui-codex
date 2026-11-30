import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bridgeAmountError,
  formatBridgeBalance,
} from "../lib/bridge-amount.ts";

test("bridge amount compares exact units without floating point loss", () => {
  const balance = "0.125000000000000001";
  assert.equal(bridgeAmountError(balance, balance, 18), undefined);
  assert.match(
    bridgeAmountError("0.125000000000000002", balance, 18),
    /exceeds/,
  );
  assert.equal(bridgeAmountError("0.00000001", "0.00000001", 8), undefined);
});

test("amount validation rejects missing, malformed, zero and overprecision values", () => {
  for (const amount of [
    "",
    "0",
    "0.000000",
    "1e-6",
    "-1",
    "NaN",
    ".5",
    "1,000",
    "1.0000001",
  ]) {
    assert.ok(bridgeAmountError(amount, "10.000000", 6));
  }
  assert.equal(bridgeAmountError("01.25", "10.000000", 6), undefined);
});

test("display formatting removes only redundant zeros and never raises dust", () => {
  assert.equal(formatBridgeBalance("1250.420000"), "1,250.42");
  assert.equal(formatBridgeBalance("0.00000001"), "0.00000001");
  assert.equal(
    formatBridgeBalance("0.125000000000000001"),
    "0.125000000000000001",
  );
});
