import assert from "node:assert/strict";
import { test } from "node:test";
import { BNB_TOKEN_FIXTURES } from "../constants/bnb-token-fixtures.ts";
import { ASSET_TOKEN_FIXTURES, Tokens } from "../constants/index.ts";
import { BRIDGE_NETWORKS } from "../lib/bridge-networks.ts";
import {
  filterTokensByChain,
  getTokenChain,
  resolveHeaderChainSelection,
  TOKEN_CHAIN_IDS,
  TOKEN_CHAINS,
  tokenChainKey,
  tokenChainSelectionFromQuery,
} from "../lib/token-chains.ts";

test("shared discovery scope accepts explicit supported URL values only", () => {
  for (const value of ["all", "assetchain", "bnb"])
    assert.equal(tokenChainSelectionFromQuery(value), value);
  for (const value of [null, "", "robinhood", "ethereum", "BNB"])
    assert.equal(tokenChainSelectionFromQuery(value), undefined);
});

test("token deployment chain overrides an unrelated URL or saved discovery filter", () => {
  for (const selected of ["all", "assetchain", "bnb"])
    for (const query of [null, "all", "assetchain", "bnb", "unsupported"])
      for (const tokenChain of TOKEN_CHAIN_IDS)
        assert.equal(
          resolveHeaderChainSelection(selected, query, tokenChain),
          tokenChain,
        );
  assert.equal(resolveHeaderChainSelection("bnb", "assetchain"), "assetchain");
  assert.equal(resolveHeaderChainSelection("bnb", null), "bnb");
  assert.equal(
    resolveHeaderChainSelection("all", null, undefined, true),
    "assetchain",
  );
  assert.equal(resolveHeaderChainSelection("all", "all", "bnb", true), "bnb");
});

test("original Asset records stay intact beside separate explicit BNB examples", () => {
  assert.equal(ASSET_TOKEN_FIXTURES.length, 12);
  for (const token of ASSET_TOKEN_FIXTURES)
    assert.equal(getTokenChain(token), "assetchain");
  assert.deepEqual(Tokens.slice(0, 12), ASSET_TOKEN_FIXTURES);
  assert.deepEqual(
    filterTokensByChain(Tokens, "assetchain"),
    ASSET_TOKEN_FIXTURES,
  );
  assert.deepEqual(filterTokensByChain(Tokens, "bnb"), BNB_TOKEN_FIXTURES);
  assert.equal(getTokenChain({ id: "demo-launch-unscoped" }), undefined);
  assert.equal(getTokenChain({ id: "unknown" }), undefined);
  assert.equal(getTokenChain({ id: "01" }), undefined);
});

test("chain filters compose only explicit metadata and retain stable source order", () => {
  const tokens = [
    { id: "same", chain: "bnb", symbol: "SAME" },
    { id: "same", chain: "assetchain", symbol: "SAME" },
    { id: "unknown", symbol: "SAME" },
    { id: "1" },
  ];
  const before = structuredClone(tokens);
  assert.deepEqual(filterTokensByChain(tokens, "bnb"), [tokens[0]]);
  assert.deepEqual(filterTokensByChain(tokens, "assetchain"), [
    tokens[1],
    tokens[3],
  ]);
  const all = filterTokensByChain(tokens, "all");
  assert.deepEqual(all, tokens);
  assert.notEqual(all, tokens);
  assert.deepEqual(tokens, before);
  assert.equal(getTokenChain({ id: "1", chain: "bnb" }), "bnb");
  assert.equal(getTokenChain({ id: "1", chain: "ethereum" }), undefined);
  assert.equal(getTokenChain({ id: "1", chain: "robinhood" }), undefined);
});

test("favorite identity separates the same source ID on different chains", () => {
  assert.equal(tokenChainKey({ id: "1" }), "assetchain:1");
  assert.equal(tokenChainKey({ id: "1", chain: "bnb" }), "bnb:1");
  assert.notEqual(
    tokenChainKey({ id: "same", chain: "assetchain" }),
    tokenChainKey({ id: "same", chain: "bnb" }),
  );
  assert.equal(tokenChainKey({ id: "unmapped" }), "unknown:unmapped");
});

test("launchpad metadata preserves supported networks and uses its own BNB color asset", () => {
  assert.deepEqual(TOKEN_CHAIN_IDS, ["assetchain", "bnb"]);
  for (const id of TOKEN_CHAIN_IDS) {
    const network = BRIDGE_NETWORKS.find((item) => item.id === id);
    assert.deepEqual(TOKEN_CHAINS[id], {
      id,
      name: network.name,
      icon: id === "bnb" ? "/assets/chains/bnb-symbol-black.svg" : network.icon,
      paymentSymbol: id === "bnb" ? "USDT" : "xRWA",
      paymentIcon:
        id === "bnb"
          ? "/assets/bridge/tokens/usdt.svg"
          : "/assets/icons/xRwa.png",
    });
  }
});
