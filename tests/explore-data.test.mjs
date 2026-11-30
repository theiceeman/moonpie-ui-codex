import assert from "node:assert/strict";
import { test } from "node:test";
import {
  defaultRefinements,
  exploreRefinementError,
  refineExploreTokens,
} from "../features/explore/explore-data.ts";

const tokens = [
  { id: "1", marketCap: 24.5, bonded: 100, verified: true },
  { id: "2", marketCap: 120, bonded: 70, verified: true },
  { id: "3", marketCap: 24.5, bonded: 100, verified: false },
];

test("Explore refinements compose verified, bonded and inclusive market-cap bounds", () => {
  const filters = {
    verifiedOnly: true,
    bondedOnly: true,
    minimum: "24.5",
    maximum: "24.5",
  };
  assert.deepEqual(
    refineExploreTokens(tokens, filters).map(({ id }) => id),
    ["1"],
  );
  assert.deepEqual(
    refineExploreTokens(tokens, { ...defaultRefinements, minimum: "25" }).map(
      ({ id }) => id,
    ),
    ["2"],
  );
  assert.deepEqual(
    refineExploreTokens(tokens, { ...defaultRefinements, maximum: "0" }),
    [],
  );
  assert.deepEqual(
    tokens.map(({ id }) => id),
    ["1", "2", "3"],
  );
});

test("invalid market-cap bounds cannot silently hide records", () => {
  for (const bounds of [
    { minimum: "-1" },
    { maximum: "1e3" },
    { minimum: "NaN" },
    { minimum: "20", maximum: "10" },
  ]) {
    const filters = { ...defaultRefinements, ...bounds };
    assert.ok(exploreRefinementError(filters));
    assert.deepEqual(refineExploreTokens(tokens, filters), tokens);
  }
  assert.equal(
    exploreRefinementError({ ...defaultRefinements, minimum: ".5" }),
    undefined,
  );
});
