import assert from "node:assert/strict";
import { test } from "node:test";
import { interpolateSparkline } from "../features/explore/sparkline-animation.ts";

const point = (step, x, y) => ({ x, y, payload: { step } });
const matched = (prev, next) => ({ status: "matched", prev, next });

test("a new rolling-window endpoint starts at the old endpoint, not a vertical tail", () => {
  const items = [
    { status: "removed", prev: point(0, 0, 10) },
    matched(point(1, 50, 20), point(1, 0, 15)),
    matched(point(2, 100, 30), point(2, 50, 25)),
    { status: "added", next: point(3, 100, 0) },
  ];
  const initial = interpolateSparkline(items, 0);
  assert.deepEqual(
    initial.map(({ payload }) => payload.step),
    [1, 2, 3],
  );
  assert.deepEqual(
    initial.slice(-2).map(({ x, y }) => [x, y]),
    [
      [100, 30],
      [100, 30],
    ],
  );
  for (let frame = 0; frame <= 20; frame++) {
    const points = interpolateSparkline(items, frame / 20);
    assert.ok(
      points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)),
    );
    assert.ok(
      points.every((item, index) => !index || item.x >= points[index - 1].x),
    );
    assert.equal(points.length, 3);
  }
  assert.deepEqual(
    interpolateSparkline(items, 1),
    items.slice(1).map((item) => item.next),
  );
});

test("batched append, prepend and interrupted frames preserve sample order and all live payloads", () => {
  const items = [
    { status: "added", next: point(1, 0, 15) },
    matched(point(2, 0, 20), point(2, 25, 22)),
    matched(point(3, 100, 30), point(3, 50, 40)),
    { status: "added", next: point(4, 75, 5) },
    { status: "added", next: point(5, 100, 18) },
  ];
  for (let frame = 0; frame <= 30; frame++) {
    const points = interpolateSparkline(items, frame / 30);
    assert.deepEqual(
      points.map(({ payload }) => payload.step),
      [1, 2, 3, 4, 5],
    );
    assert.ok(
      points.every((item, index) => !index || item.x >= points[index - 1].x),
    );
  }
  const midway = interpolateSparkline(items, 0.4);
  const resumed = midway.map((prev, index) => matched(prev, items[index].next));
  assert.deepEqual(interpolateSparkline(resumed, 0), midway);
});

test("initial or disjoint histories show their actual samples without manufacturing old points", () => {
  const items = [
    { status: "removed", prev: point(1, 0, 20) },
    { status: "added", next: point(50, 0, 10) },
    { status: "added", next: point(51, 100, 30) },
  ];
  assert.deepEqual(
    interpolateSparkline(items, 0.5),
    items.slice(1).map((item) => item.next),
  );
  assert.deepEqual(interpolateSparkline(null, 0), []);
  assert.deepEqual(
    interpolateSparkline(items, Number.NaN),
    items.slice(1).map((item) => item.next),
  );
  assert.deepEqual(
    interpolateSparkline(items, 2),
    items.slice(1).map((item) => item.next),
  );
});
