import assert from "node:assert/strict";
import { test } from "node:test";
import { profileWalletExplorerHref } from "../lib/profile-wallet-explorer.ts";

const address = "0xAbCdEF0123456789aBcDEF0123456789aBCdeF01";

test("selected named mainnets produce address links and preserve address case", () => {
  assert.equal(
    profileWalletExplorerHref({ address, chain: "assetchain" }),
    `https://scan.assetchain.org/address/${address}`,
  );
  assert.equal(
    profileWalletExplorerHref({ address, chain: "bnb" }),
    `https://bscscan.com/address/${address}`,
  );
  const zeroAddress = `0x${"0".repeat(40)}`;
  assert.equal(
    profileWalletExplorerHref({ address: zeroAddress, chain: "bnb" }),
    `https://bscscan.com/address/${zeroAddress}`,
  );
});

test("All, testnets and unsupported chains never fall back to a mainnet", () => {
  for (const chain of [
    "all",
    undefined,
    "",
    "BNB",
    "ethereum",
    "opbnb",
    "bnb-testnet",
    "assetchain-testnet",
    "robinhood",
    "toString",
    "__proto__",
  ])
    assert.equal(profileWalletExplorerHref({ address, chain }), undefined);
});

test("the explicit Testnet adapter uses the selected testnet explorer and All remains ambiguous", () => {
  assert.equal(
    profileWalletExplorerHref({ address, chain: "assetchain", testnet: true }),
    `https://scan-testnet.assetchain.org/address/${address}`,
  );
  assert.equal(
    profileWalletExplorerHref({ address, chain: "bnb", testnet: true }),
    `https://testnet.bscscan.com/address/${address}`,
  );
  assert.equal(
    profileWalletExplorerHref({ address, chain: "all", testnet: true }),
    undefined,
  );
});

test("only a complete untrimmed 20-byte hex address can enter the URL path", () => {
  for (const invalid of [
    undefined,
    "",
    address.slice(2),
    address.slice(0, -1),
    `${address}0`,
    `0x${"g".repeat(40)}`,
    ` ${address}`,
    `${address} `,
    `${address}\n`,
    `${address}?network=testnet`,
    `${address}#fragment`,
    `${address}/tokens`,
    `https://other.example/${address}`,
    `0X${address.slice(2)}`,
  ]) {
    for (const chain of ["assetchain", "bnb"])
      assert.equal(
        profileWalletExplorerHref({ address: invalid, chain }),
        undefined,
      );
  }
});
