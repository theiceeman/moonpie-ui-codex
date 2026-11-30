import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chainIdFromHex,
  firstAccount,
  identifyWallet,
  WALLET_OPTIONS,
  walletErrorMessage,
} from "../lib/wallet/provider.ts";

const provider = (flags = {}) => ({ request: async () => [], ...flags });
const account = "0x1234567890123456789012345678901234567890";

test("Brave and OKX identities take precedence over MetaMask compatibility flags", () => {
  assert.equal(
    identifyWallet(provider({ isMetaMask: true, isBraveWallet: true })),
    "brave",
  );
  assert.equal(
    identifyWallet(provider({ isMetaMask: true, isOkxWallet: true })),
    "okx",
  );
  assert.equal(identifyWallet(provider({ isMetaMask: true })), "metamask");
  assert.equal(
    identifyWallet(provider(), { name: "OKX Wallet", rdns: "com.okx.wallet" }),
    "okx",
  );
  assert.equal(
    identifyWallet(provider(), { name: "Unknown", rdns: "example.org" }),
    undefined,
  );
});

test("expanded EVM wallets keep their identity when advertising MetaMask compatibility", () => {
  for (const [id, flag, rdns] of [
    ["trust", "isTrust", "com.trustwallet.app"],
    ["uniswap", "isUniswapWallet", "org.uniswap.app"],
    ["rabby", "isRabby", "io.rabby"],
    ["coinbase", "isCoinbaseWallet", "com.coinbase.wallet"],
  ]) {
    assert.equal(
      identifyWallet(provider({ isMetaMask: true, [flag]: true })),
      id,
    );
    assert.equal(identifyWallet(provider(), { name: id, rdns }), id);
  }
  assert.deepEqual(
    WALLET_OPTIONS.slice(0, 3).map((wallet) => wallet.id),
    ["okx", "metamask", "brave"],
  );
});

test("only a valid full account and chain ID can become connected state", () => {
  assert.equal(firstAccount([account]), account);
  assert.equal(firstAccount([]), undefined);
  assert.equal(firstAccount(["0x123"]), undefined);
  assert.equal(chainIdFromHex("0xa5b4"), 42420);
  assert.equal(chainIdFromHex("0x38"), 56);
  assert.equal(chainIdFromHex("0x0"), undefined);
  assert.equal(chainIdFromHex("not-a-chain"), undefined);
});

test("wallet rejection and disconnection have actionable messages", () => {
  assert.match(walletErrorMessage({ code: 4001 }), /cancelled/);
  assert.match(walletErrorMessage({ code: 4900 }), /disconnected/);
});
