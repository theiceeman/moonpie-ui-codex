import assert from "node:assert/strict";
import test from "node:test";
import {
  bridgeReceiptUrl,
  formatBridgeRecipient,
} from "../lib/bridge-receipt.ts";

test("bridge recipient shows 0x plus four digits and the final four", () => {
  assert.equal(
    formatBridgeRecipient(`0x1234${"a".repeat(32)}abcd`),
    "0x1234…abcd",
  );
  assert.equal(formatBridgeRecipient(), "Wallet not connected");
  assert.equal(formatBridgeRecipient("0x1234"), "Wallet not connected");
});

test("receipt links require a real-shaped hash and an explicit destination environment", () => {
  const hash = `0x${"a".repeat(64)}`;
  assert.equal(
    bridgeReceiptUrl({ network: "assetchain", environment: "mainnet", hash }),
    `https://scan.assetchain.org/tx/${hash}`,
  );
  assert.equal(
    bridgeReceiptUrl({ network: "assetchain", environment: "testnet", hash }),
    `https://scan-testnet.assetchain.org/tx/${hash}`,
  );
  for (const reference of [
    undefined,
    { hash },
    { network: "other", environment: "mainnet", hash },
    { network: "assetchain", environment: "unknown", hash },
    { network: "assetchain", environment: "mainnet", hash: "0x1234" },
    {
      network: "assetchain",
      environment: "mainnet",
      hash: "javascript:alert(1)",
    },
  ]) {
    assert.equal(bridgeReceiptUrl(reference), undefined);
  }
});
