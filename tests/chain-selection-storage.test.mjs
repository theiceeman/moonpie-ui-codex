import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseChainSelection,
  resolveInitialChainSelection,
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
