import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseChainSelection,
  resolveInitialChainSelection,
  resolveLaunchpadRouteChain,
  serializeChainSelection,
} from "../features/explore/chain-selection-storage.ts";

test("public discovery choices round-trip with a version and retain All", () => {
  for (const chain of ["all", "assetchain", "bnb"]) {
    const stored = serializeChainSelection(chain);
    assert.deepEqual(JSON.parse(stored), { version: 1, chain });
    assert.equal(parseChainSelection(stored), chain);
  }
});

test("malformed or unsupported saved chains cannot introduce a selection", () => {
  for (const stored of [
    null,
    "",
    "{",
    "null",
    "[]",
    '"bnb"',
    '{"version":2,"chain":"bnb"}',
    '{"version":"1","chain":"bnb"}',
    '{"version":1,"chain":"BNB"}',
    '{"version":1,"chain":"robinhood"}',
    '{"version":1,"chain":true}',
    '{"version":1}',
    '{"chain":"assetchain"}',
  ])
    assert.equal(parseChainSelection(stored), undefined);
});

test("explicit supported URLs override persistence, including an explicit All", () => {
  const saved = serializeChainSelection("bnb");
  assert.equal(resolveInitialChainSelection(saved, "assetchain"), "assetchain");
  assert.equal(resolveInitialChainSelection(saved, "all"), "all");
  assert.equal(resolveInitialChainSelection(saved, null), "bnb");
  assert.equal(resolveInitialChainSelection(saved, "unsupported"), "bnb");
  assert.equal(resolveInitialChainSelection(null, "bnb"), "bnb");
  assert.equal(resolveInitialChainSelection("{", "unsupported"), "all");
});

test("a token's deployment keeps its own chain when another tab changes discovery", () => {
  const asset = `/token/assetchain:0x${"a".repeat(40)}`;
  const bnb = `/token/bnb%3A0x${"b".repeat(40)}`;
  for (const saved of ["all", "assetchain", "bnb"]) {
    assert.equal(resolveLaunchpadRouteChain(asset, "bnb", saved), "assetchain");
    assert.equal(resolveLaunchpadRouteChain(bnb, "assetchain", saved), "bnb");
  }
});

test("discovery and product forms apply their own chain scope", () => {
  assert.equal(resolveLaunchpadRouteChain("/", null, "bnb"), "bnb");
  assert.equal(resolveLaunchpadRouteChain("/", "all", "bnb"), "all");
  assert.equal(resolveLaunchpadRouteChain("/", "unsupported", "bnb"), "bnb");
  assert.equal(
    resolveLaunchpadRouteChain("/create", null, "all"),
    "assetchain",
  );
  assert.equal(resolveLaunchpadRouteChain("/create", "bnb", "all"), "bnb");
  assert.equal(
    resolveLaunchpadRouteChain("/reward", "bnb", "bnb"),
    "assetchain",
  );
});
