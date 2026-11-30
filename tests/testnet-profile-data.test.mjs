import assert from "node:assert/strict";
import { test } from "node:test";
import {
  testnetProfileCollections,
  testnetProfileHoldings,
} from "../features/profile/testnet-profile-data.ts";
import { knownTestnetAssets } from "../lib/testnet/wallet-assets.ts";
import { tokenChainKey } from "../lib/token-chains.ts";

const account = "0x5bA6238348B436579940559095676AC39EEd54E1";
const other = "0x1234567890123456789012345678901234567890";
const snapshot = (chainId, amounts, owner = account) => ({
  account: owner,
  chainId,
  assets: knownTestnetAssets(chainId).map((asset, index) => ({
    ...asset,
    status: "ready",
    name: asset.nativeName ?? "Token",
    symbol: asset.nativeSymbol ?? "TKN",
    decimals: 18,
    balanceRaw: amounts[index] ?? 0n,
  })),
});
const state = (overrides = {}) => ({
  mode: "testnet",
  account,
  chainIds: [42421, 97],
  status: "ready",
  networks: [
    {
      chainId: 42421,
      snapshot: snapshot(42421, [3n * 10n ** 18n, 200000n * 10n ** 18n]),
    },
    {
      chainId: 97,
      snapshot: snapshot(97, [2441878500000000000n, 1000n * 10n ** 18n]),
    },
  ],
  ...overrides,
});

test("the shared Holdings table receives exact network-scoped native and TKN quantities without USD or history", () => {
  const rows = testnetProfileHoldings(state());
  assert.deepEqual(
    rows.map((row) => row.quantity),
    ["3", "200,000", "0", "2.4418785", "1,000"],
  );
  const tkn = rows.filter((row) => row.symbol === "TKN");
  assert.equal(new Set(tkn.map((row) => row.key)).size, 3);
  assert.match(
    tkn[0].explorerHref,
    /^https:\/\/scan-testnet\.assetchain\.org\/address\/0xEC848/,
  );
  assert.match(
    tkn[2].explorerHref,
    /^https:\/\/testnet\.bscscan\.com\/address\/0x0A041/,
  );
  assert.ok(
    rows.every(
      (row) =>
        !("valueUsd" in row) &&
        !("valuationHistory" in row) &&
        !("previous24hUsd" in row),
    ),
  );
});

test("large raw quantities retain every fractional digit instead of using JavaScript Number", () => {
  const value = 90071992547409931234567890123456789n;
  const rows = testnetProfileHoldings(
    state({
      chainIds: [97],
      networks: [{ chainId: 97, snapshot: snapshot(97, [0n, value]) }],
    }),
  );
  assert.equal(rows[1].quantity, "90,071,992,547,409,931.234567890123456789");
});

test("missing and stale network/account observations stay unknown rather than becoming zero", () => {
  const missing = testnetProfileHoldings(
    state({ status: "loading", networks: [] }),
  );
  assert.ok(missing.every((row) => row.quantity === undefined && row.loading));
  const failed = testnetProfileHoldings(
    state({ status: "error", networks: [] }),
  );
  assert.ok(failed.every((row) => row.quantity === undefined && !row.loading));
  const staleAccount = testnetProfileHoldings(
    state({
      networks: [{ chainId: 42421, snapshot: snapshot(42421, [99n], other) }],
    }),
  );
  assert.ok(staleAccount.every((row) => row.quantity === undefined));
  const staleChain = testnetProfileHoldings(
    state({ networks: [{ chainId: 42421, snapshot: snapshot(97, [99n]) }] }),
  );
  assert.ok(staleChain.every((row) => row.quantity === undefined));
  assert.equal(testnetProfileHoldings(state())[2].positive, false);
  assert.deepEqual(testnetProfileHoldings(state({ mode: "demo" })), []);
  assert.deepEqual(testnetProfileHoldings(state({ mode: "mainnet" })), []);
});

const feeds = {
  assetchain: { status: "ready", omitted: 0 },
  bnb: { status: "ready", omitted: 0 },
};
const assetToken = {
  id: "asset-id",
  chain: "assetchain",
  contractAddress: `0x${"1".repeat(40)}`,
  owner: account.toLowerCase(),
};
const bscToken = {
  id: "bsc-id",
  chain: "bnb",
  contractAddress: `0x${"1".repeat(40)}`,
  owner: other,
};
const collection = (overrides = {}) =>
  testnetProfileCollections({
    mode: "testnet",
    chain: "all",
    address: account,
    favoriteKeys: [tokenChainKey(bscToken)],
    tokens: [assetToken, bscToken],
    feeds,
    ...overrides,
  });

test("Created uses verified owner identity and Favorites use the scoped chain/contract key", () => {
  const result = collection();
  assert.deepEqual(result.createdTokens, [assetToken]);
  assert.deepEqual(result.favoriteTokens, [bscToken]);
  assert.equal(result.createdUnknown, false);
  assert.deepEqual(collection({ chain: "assetchain" }).favoriteTokens, []);
  assert.deepEqual(collection({ chain: "bnb" }).createdTokens, []);
  assert.deepEqual(collection({ mode: "mainnet" }).createdTokens, []);
});

test("pending, omitted, failed or ownerless market data cannot claim a verified empty Created list", () => {
  for (const feed of [
    { status: "loading", omitted: 0 },
    { status: "error", omitted: 0 },
    { status: "ready", omitted: 1 },
  ]) {
    assert.equal(
      collection({ feeds: { ...feeds, assetchain: feed } }).createdUnknown,
      true,
    );
  }
  assert.equal(
    collection({ tokens: [{ ...assetToken, owner: "" }] }).createdUnknown,
    true,
  );
  assert.equal(collection({ tokens: [] }).createdUnknown, false);
  assert.equal(
    collection({
      chain: "bnb",
      feeds: { ...feeds, assetchain: { status: "error", omitted: 0 } },
    }).createdUnknown,
    false,
  );
});
