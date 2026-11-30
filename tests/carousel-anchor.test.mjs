import assert from "node:assert/strict";
import { test } from "node:test";
import {
  anchoredCarouselOffset,
  carouselItemMotion,
  visibleCarouselKeys,
} from "../components/layout/carousel-anchor.ts";

const positions = (keys, width = 100) =>
  keys.map((key, index) => ({ key, left: index * width, width }));

test("visible identity order follows the actual viewport across a loop seam", () => {
  const items = positions(["a", "b", "c", "d"]);
  assert.deepEqual(visibleCarouselKeys(items, 350, 180, 400, true), [
    "d",
    "a",
    "b",
  ]);
  assert.deepEqual(visibleCarouselKeys(items, 100, 100, 400, true), ["b"]);
  assert.deepEqual(visibleCarouselKeys(items, 0, 800, 400, true), [
    "a",
    "b",
    "c",
    "d",
  ]);
  assert.deepEqual(visibleCarouselKeys(items, 350, 180, 400, false), ["d"]);
  assert.deepEqual(visibleCarouselKeys(items, Number.NaN, 180, 400, true), []);
});

test("prepend and live reordering retain the visible item's screen position", () => {
  const old = positions(["a", "b", "c", "d"]);
  assert.equal(
    anchoredCarouselOffset(
      old,
      positions(["new", "a", "b", "c", "d"]),
      125,
      150,
      500,
      true,
    ),
    225,
  );
  assert.equal(
    anchoredCarouselOffset(
      old,
      positions(["b", "a", "c", "d"]),
      125,
      150,
      400,
      true,
    ),
    25,
  );
  assert.equal(100 - 125, 0 - 25);
});

test("removing old events or changing item widths does not move a retained anchor", () => {
  const old = positions(["a", "b", "c", "d"]);
  assert.equal(
    anchoredCarouselOffset(
      old,
      positions(["b", "c", "d"]),
      125,
      150,
      300,
      true,
    ),
    25,
  );
  assert.equal(
    anchoredCarouselOffset(
      old,
      positions(["a", "b", "c", "d"], 120),
      125,
      150,
      480,
      true,
    ),
    145,
  );
});

test("manual lists clamp at their edges while looping tracks preserve a seam anchor", () => {
  const old = positions(["a", "b", "c", "d"]);
  const next = positions(["b", "c", "d", "a"]);
  assert.equal(anchoredCarouselOffset(old, next, 25, 150, 400, true), 325);
  assert.equal(anchoredCarouselOffset(old, next, 25, 150, 400, false), 250);
  assert.equal(anchoredCarouselOffset(old, [], 125, 150, 0, true), 0);
  assert.equal(
    anchoredCarouselOffset([], positions(["a"]), 125, 150, 100, false),
    0,
  );
});

test("an item in the duplicate track remains anchored across the loop gap", () => {
  const old = [
    { key: "a", left: 0, width: 80 },
    { key: "b", left: 100, width: 80 },
  ];
  const next = [
    { key: "new", left: 0, width: 80 },
    { key: "a", left: 100, width: 80 },
    { key: "b", left: 200, width: 80 },
  ];
  assert.equal(anchoredCarouselOffset(old, next, 190, 100, 300, true, 200), 90);
  assert.equal(200 - 190, 100 - 90);
});

test("a retained visible focused item takes priority over the first visible item", () => {
  const old = positions(["a", "b", "c", "d"]);
  const next = positions(["a", "c", "b", "d"]);

  assert.equal(anchoredCarouselOffset(old, next, 125, 150, 400, true), 225);
  const focusedOffset = anchoredCarouselOffset(
    old,
    next,
    125,
    150,
    400,
    true,
    400,
    "c",
  );
  assert.equal(focusedOffset, 25);
  assert.equal(old[2].left - 125, next[1].left - focusedOffset);

  for (const key of ["missing", "a"]) {
    assert.equal(
      anchoredCarouselOffset(old, next, 125, 150, 400, true, 400, key),
      225,
      "a missing or offscreen preferred key falls back to the visible anchor",
    );
  }
  assert.equal(
    anchoredCarouselOffset(
      old,
      positions(["a", "b", "d"]),
      125,
      150,
      300,
      true,
      400,
      "c",
    ),
    125,
    "a removed focused item cannot anchor the next layout",
  );
});

test("neighbor reordering produces opposite item shifts without moving the viewport", () => {
  const old = positions(["a", "b", "c", "d"]);
  const next = positions(["a", "c", "b", "d"]);

  assert.deepEqual(
    carouselItemMotion(old[1], next[2], 125, 125, 400, 400, true, 150),
    { shift: -100, previousCopy: 0 },
  );
  assert.deepEqual(
    carouselItemMotion(old[2], next[1], 125, 125, 400, 400, true, 150),
    { shift: 100, previousCopy: 0 },
  );
  assert.equal(
    carouselItemMotion(old[1], next[2], 125, 125, 400, 400, true, 150, 1),
    undefined,
  );
});

test("item shifts account for the viewport's anchor compensation", () => {
  const old = positions(["a", "b", "c", "d", "e"]);
  const next = positions(["a", "c", "b", "d", "e"]);
  const nextOffset = anchoredCarouselOffset(old, next, 125, 150, 500, false);

  assert.equal(nextOffset, 225);
  assert.deepEqual(
    carouselItemMotion(old[1], next[2], 125, nextOffset, 500, 500, false, 150),
    { shift: 0, previousCopy: 0 },
  );
  assert.deepEqual(
    carouselItemMotion(old[2], next[1], 125, nextOffset, 500, 500, false, 150),
    { shift: 200, previousCopy: 0 },
  );
});

test("variable item widths and duplicate track growth retain their actual displacement", () => {
  const old = positions(["a", "b", "c", "d"]);
  const next = positions(["a", "b", "c", "d"], 120);
  const nextOffset = anchoredCarouselOffset(
    old,
    next,
    125,
    150,
    480,
    true,
    400,
  );

  assert.equal(nextOffset, 145);
  assert.deepEqual(
    carouselItemMotion(old[1], next[1], 125, nextOffset, 400, 480, true, 150),
    { shift: 0, previousCopy: 0 },
  );
  assert.deepEqual(
    carouselItemMotion(old[2], next[2], 125, nextOffset, 400, 480, true, 150),
    { shift: -20, previousCopy: 0 },
  );
  assert.deepEqual(
    carouselItemMotion(
      old[1],
      next[1],
      125,
      nextOffset,
      400,
      480,
      true,
      500,
      1,
    ),
    { shift: -80, previousCopy: 1 },
  );
});

test("a far rank drop retains the visible copy instead of wrapping it offscreen", () => {
  const before = { key: "b", left: 300, width: 300 };
  const after = { key: "b", left: 2700, width: 300 };
  const motion = carouselItemMotion(
    before,
    after,
    100,
    100,
    3000,
    3000,
    true,
    900,
  );

  assert.deepEqual(motion, { shift: -2400, previousCopy: 0 });
  assert.equal(after.left - 100 + motion.shift, before.left - 100);
  assert.equal(
    carouselItemMotion(before, after, 100, 100, 3000, 3000, true, 900, 1),
    undefined,
    "the unseen duplicate must not animate through the viewport",
  );
  assert.deepEqual(
    carouselItemMotion(after, before, 100, 100, 3000, 3000, true, 900),
    { shift: 2400, previousCopy: 0 },
    "a newly visible item starts at its actual previous position",
  );
});

test("native lists use one actual copy and ignore pairs with neither endpoint visible", () => {
  const before = { key: "a", left: 0, width: 80 };
  const after = { key: "a", left: 350, width: 80 };

  assert.deepEqual(
    carouselItemMotion(before, after, 0, 0, 400, 400, false, 150),
    { shift: -350, previousCopy: 0 },
  );
  assert.deepEqual(
    carouselItemMotion(after, before, 0, 0, 400, 400, false, 150),
    { shift: 350, previousCopy: 0 },
  );
  assert.equal(
    carouselItemMotion(before, after, 0, 0, 400, 400, false, 150, 1),
    undefined,
  );
  assert.equal(
    carouselItemMotion(
      after,
      { ...after, left: 700 },
      0,
      0,
      800,
      800,
      false,
      150,
    ),
    undefined,
  );
});

test("a focused duplicate near the seam remains fixed when the loop grows", () => {
  const old = [
    { key: "a", left: 0, width: 80 },
    { key: "b", left: 100, width: 80 },
  ];
  const next = [
    { key: "new", left: 0, width: 80 },
    { key: "a", left: 100, width: 80 },
    { key: "b", left: 200, width: 80 },
  ];
  assert.equal(
    anchoredCarouselOffset(old, next, 170, 180, 300, true, 200),
    270,
  );
  const nextOffset = anchoredCarouselOffset(
    old,
    next,
    170,
    180,
    300,
    true,
    200,
    "a",
  );

  assert.equal(nextOffset, 70);
  assert.equal(old[0].left + 200 - 170, next[1].left - nextOffset);
  assert.deepEqual(
    carouselItemMotion(old[0], next[1], 170, nextOffset, 200, 300, true, 180),
    { shift: 0, previousCopy: 1 },
  );
  assert.equal(
    carouselItemMotion(
      old[0],
      next[1],
      170,
      nextOffset,
      200,
      300,
      true,
      180,
      1,
    ),
    undefined,
  );
});

test("focused anchoring remains still when variable-width neighbors reorder", () => {
  const old = [
    { key: "a", left: 0, width: 80 },
    { key: "b", left: 100, width: 120 },
    { key: "c", left: 240, width: 160 },
  ];
  const next = [
    { key: "a", left: 0, width: 100 },
    { key: "c", left: 120, width: 180 },
    { key: "b", left: 320, width: 140 },
  ];
  const nextOffset = anchoredCarouselOffset(
    old,
    next,
    180,
    200,
    480,
    true,
    420,
    "c",
  );

  assert.equal(nextOffset, 60);
  assert.deepEqual(
    carouselItemMotion(old[2], next[1], 180, nextOffset, 420, 480, true, 200),
    { shift: 0, previousCopy: 0 },
  );
  assert.deepEqual(
    carouselItemMotion(old[1], next[2], 180, nextOffset, 420, 480, true, 200),
    { shift: -340, previousCopy: 0 },
  );
});

test("offscreen loop copies and invalid geometry never create a motion", () => {
  const before = { key: "a", left: 500, width: 80 };
  const after = { key: "a", left: 700, width: 80 };
  for (const copy of [0, 1]) {
    assert.equal(
      carouselItemMotion(before, after, 0, 0, 1000, 1000, true, 150, copy),
      undefined,
    );
  }
  assert.equal(
    carouselItemMotion(before, after, 0, 0, 1000, 1000, true, 0),
    undefined,
  );
  assert.equal(
    carouselItemMotion(before, after, Number.NaN, 0, 1000, 1000, true, 150),
    undefined,
  );
});
