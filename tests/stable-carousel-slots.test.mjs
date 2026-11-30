import assert from "node:assert/strict";
import { test } from "node:test";
import { stableCarouselSlots } from "../components/layout/stable-carousel-slots.ts";

const keyOf = (record) => `${record.chain}:${record.id}`;
const records = (...ids) => ids.map((id) => ({ id, chain: "assetchain" }));
const keys = (items) => items.map(keyOf);

test("initial slots follow rank, while rank-only reshuffles retain visual identities and latest values", () => {
  const initial = records("a", "b", "c");
  assert.deepEqual(stableCarouselSlots([], initial, keyOf), initial);
  const ranked = [
    { ...initial[2], volume: 300 },
    { ...initial[0], volume: 200 },
    { ...initial[1], volume: 100 },
  ];
  const previousKeys = keys(initial);
  const before = structuredClone(ranked);
  const slots = stableCarouselSlots(previousKeys, ranked, keyOf);
  assert.deepEqual(keys(slots), keys(initial));
  assert.equal(slots[0], ranked[1]);
  assert.equal(slots[0].volume, 200);
  assert.equal(slots[1], ranked[2]);
  assert.equal(slots[2], ranked[0]);
  assert.deepEqual(previousKeys, keys(initial));
  assert.deepEqual(ranked, before);
});

test("new members fill departed slots in current rank order without reshuffling retained tokens", () => {
  const initial = records("a", "b", "c", "d");
  const ranked = records("new-high", "d", "new-low", "a");
  assert.deepEqual(
    keys(stableCarouselSlots(keys(initial), ranked, keyOf)),
    keys(records("a", "new-high", "new-low", "d")),
  );
});

test("growth appends incoming ranks, shrink compacts departures, and an empty collection clears all slots", () => {
  const initial = records("a", "b", "c", "d");
  const shrunk = stableCarouselSlots(keys(initial), records("d", "b"), keyOf);
  assert.deepEqual(keys(shrunk), keys(records("b", "d")));
  assert.deepEqual(
    keys(stableCarouselSlots(keys(shrunk), records("e", "d", "b", "f"), keyOf)),
    keys(records("b", "d", "e", "f")),
  );
  assert.deepEqual(stableCarouselSlots(keys(initial), [], keyOf), []);
  assert.deepEqual(
    stableCarouselSlots([], records("f", "e"), keyOf),
    records("f", "e"),
  );
});

test("chain identity and duplicate inputs cannot merge or duplicate physical slots", () => {
  const asset = { id: "same", chain: "assetchain", volume: 100 };
  const bnb = { id: "same", chain: "bnb", volume: 200 };
  assert.deepEqual(
    stableCarouselSlots([keyOf(asset), keyOf(asset)], [bnb, asset, bnb], keyOf),
    [asset, bnb],
  );
  assert.deepEqual(stableCarouselSlots([keyOf(asset)], [bnb], keyOf), [bnb]);
});
