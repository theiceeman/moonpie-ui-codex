import assert from "node:assert/strict";
import { test } from "node:test";
import { reconcileActivityBuffer } from "../components/layout/live-activity-buffer.ts";

const item = (id, value = id) => ({ id, value });
const keys = (records) => records.map((record) => record.id);
const reconcile = (current, incoming, visibleKeys = [], options = {}) =>
  reconcileActivityBuffer({
    current,
    incoming,
    visibleKeys,
    keyOf: (record) => record.id,
    ...options,
  });
const cycleFrom = (records, first) => {
  const index = records.findIndex((record) => record.id === first);
  return keys([...records.slice(index), ...records.slice(0, index)]);
};

test("new feed events enter beyond the rightmost visible record without replacing the screen window", () => {
  const current = ["a", "b", "c", "d", "e"].map((id) => item(id));
  const incoming = [item("x"), item("y"), ...current];
  const next = reconcile(current, incoming, ["b", "c"]);
  assert.deepEqual(keys(next), ["a", "b", "c", "x", "y", "d", "e"]);
  assert.deepEqual(cycleFrom(next, "b").slice(0, 4), ["b", "c", "x", "y"]);
  assert.equal(next[1], current[1]);
  assert.equal(next[2], current[2]);
  assert.deepEqual(keys(current), ["a", "b", "c", "d", "e"]);
});

test("1.5s and 3s feed updates preserve visible evicted events until they leave the viewport", () => {
  let current = [item("a"), item("b"), item("c")];
  for (const [elapsed, visible, incoming] of [
    [1500, ["a", "b"], [item("d"), item("c"), item("b")]],
    [3000, ["a", "b"], [item("e"), item("d"), item("c")]],
    [4500, ["b", "e"], [item("f"), item("e"), item("d")]],
  ]) {
    const next = reconcile(current, incoming, visible);
    for (const key of visible)
      assert.ok(keys(next).includes(key), `${key} survives at ${elapsed}ms`);
    const newIds = incoming
      .filter((record) => !keys(current).includes(record.id))
      .map((record) => record.id);
    const fromVisible = cycleFrom(next, visible[0]);
    const lastVisibleIndex = fromVisible.indexOf(visible.at(-1));
    assert.deepEqual(
      fromVisible.slice(
        lastVisibleIndex + 1,
        lastVisibleIndex + 1 + newIds.length,
      ),
      newIds,
    );
    current = next;
  }
  assert.equal(
    keys(current).includes("a"),
    false,
    "departed obsolete records are removed",
  );
});

test("loop-seam visible order stays intact and arrivals follow the rightmost prefix record", () => {
  const current = ["a", "b", "c", "d", "e"].map((id) => item(id));
  const next = reconcile(
    current,
    [item("x"), item("y"), ...current],
    ["d", "e", "a"],
  );
  assert.deepEqual(keys(next), ["a", "x", "y", "b", "c", "d", "e"]);
  assert.deepEqual(cycleFrom(next, "d"), ["d", "e", "a", "x", "y", "b", "c"]);
});

test("retained records refresh from incoming data and duplicate keys have one stable position", () => {
  const current = [item("a", "old"), item("b"), item("a", "duplicate")];
  const latest = item("a", "latest");
  const next = reconcile(
    current,
    [item("a", "first"), item("x"), latest, item("x", "newest-x")],
    ["a", "a"],
  );
  assert.deepEqual(keys(next), ["a", "x"]);
  assert.equal(next[0], latest);
  assert.equal(next[1].value, "newest-x");
  assert.equal(new Set(keys(next)).size, next.length);
});

test("with no visible records, retained order survives and new records append", () => {
  const current = [item("a"), item("b"), item("c")];
  const next = reconcile(current, [item("x"), current[2], current[0]], []);
  assert.deepEqual(keys(next), ["a", "c", "x"]);
  const identical = reconcile(next, [...next].reverse(), []);
  assert.equal(
    identical,
    next,
    "unchanged records and order retain state identity",
  );
});

test("limits evict offscreen records behind the left edge, preserving all visible keys", () => {
  const current = ["a", "b", "c", "d", "e"].map((id) => item(id));
  const incoming = [item("x"), item("y"), ...current];
  assert.deepEqual(
    keys(reconcile(current, incoming, ["b", "c"], { limit: 4 })),
    ["b", "c", "x", "y"],
  );
  const seam = reconcile(current, incoming, ["d", "e", "a"], { limit: 4 });
  assert.deepEqual(cycleFrom(seam, "d"), ["d", "e", "a", "x"]);
  assert.deepEqual(
    keys(reconcile(current, incoming, ["d", "e", "a"], { limit: 1 })),
    ["a", "d", "e"],
  );
  assert.deepEqual(
    keys(reconcile(current, incoming, ["b", "c"], { limit: 0 })),
    ["b", "c"],
  );
  assert.equal(reconcile(current, incoming, [], { limit: 0 }).length, 0);
});

test("offscreen limits prefer admitted arrivals without reversing feed order", () => {
  const current = [item("a"), item("b"), item("c")];
  const next = reconcile(current, [item("x"), item("y"), ...current], [], {
    limit: 4,
  });
  assert.deepEqual(keys(next), ["b", "c", "x", "y"]);
  assert.deepEqual(
    keys(
      reconcile(current, [item("x"), item("y"), ...current], [], { limit: 1 }),
    ),
    ["x"],
  );
  const many = Array.from({ length: 120 }, (_, index) => item(`n${index}`));
  for (const limit of [undefined, -1, NaN, Infinity, 1.5])
    assert.equal(reconcile([], many, [], { limit }).length, 100);
});

test("an explicit reset immediately discards previous and visible buffered activity", () => {
  const current = [item("event-old"), item("a"), item("event-visible")];
  const baseline = [item("a", "fresh"), item("b"), item("a", "latest")];
  const next = reconcile(current, baseline, ["event-visible", "event-old"], {
    reset: true,
  });
  assert.deepEqual(keys(next), ["a", "b"]);
  assert.equal(next[0].value, "latest");
  assert.equal(Object.isFrozen(next), true);
  assert.deepEqual(
    keys(
      reconcile(current, baseline, ["event-visible"], {
        reset: true,
        limit: 1,
      }),
    ),
    ["a"],
  );
});
