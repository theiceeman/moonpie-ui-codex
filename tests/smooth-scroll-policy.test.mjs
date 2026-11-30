import assert from "node:assert/strict";
import { test } from "node:test";
import {
  smoothScrollTarget,
  smoothWheelIntent,
} from "../components/layout/smooth-scroll-policy.ts";

const wheel = {
  deltaX: 0,
  deltaY: 40,
  deltaMode: 0,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
  cancelable: true,
  defaultPrevented: false,
};
const viewport = { width: 800, height: 600 };
const surface = {
  overflow: "auto",
  overscroll: "auto",
  position: 50,
  scrollSize: 1000,
  clientSize: 200,
};

test("vertical wheel pixels, lines and pages normalize without consuming zoom or handled input", () => {
  assert.deepEqual(smoothWheelIntent(wheel, viewport), {
    axis: "y",
    delta: 40,
  });
  assert.deepEqual(
    smoothWheelIntent({ ...wheel, deltaY: -3, deltaMode: 1 }, viewport),
    { axis: "y", delta: -48 },
  );
  assert.deepEqual(
    smoothWheelIntent({ ...wheel, deltaY: 1, deltaMode: 2 }, viewport),
    { axis: "y", delta: 600 },
  );
  for (const change of [
    { ctrlKey: true },
    { metaKey: true },
    { altKey: true },
    { cancelable: false },
    { defaultPrevented: true },
    { deltaY: 0 },
    { deltaY: Infinity },
  ])
    assert.equal(
      smoothWheelIntent({ ...wheel, ...change }, viewport),
      undefined,
    );
});

test("the nearest eligible nested scroll surface alone receives the event", () => {
  assert.equal(smoothScrollTarget([surface, surface], 40, false), 0);
  assert.equal(
    smoothScrollTarget(
      [{ ...surface, overflow: "visible" }, surface],
      40,
      false,
    ),
    1,
  );
  assert.equal(
    smoothScrollTarget([{ ...surface, scrollSize: 200 }, surface], 40, false),
    1,
  );
});

test("nested boundaries chain only when their own overscroll policy permits it", () => {
  const bottom = { ...surface, position: 800 };
  assert.equal(smoothScrollTarget([bottom, surface], 40, false), 1);
  assert.equal(
    smoothScrollTarget(
      [{ ...bottom, overscroll: "contain" }, surface],
      40,
      false,
    ),
    "native",
  );
  assert.equal(
    smoothScrollTarget([{ ...bottom, overscroll: "none" }, surface], 40, false),
    "native",
  );
  assert.equal(
    smoothScrollTarget([{ ...surface, position: 0 }, surface], -40, false),
    1,
  );
  assert.equal(smoothScrollTarget([bottom], 40, false), "page");
});

test("modal page locks still permit inner scrolling but never select the background page", () => {
  assert.equal(smoothScrollTarget([surface], 40, true), 0);
  assert.equal(smoothScrollTarget([], 40, true), "native");
  assert.equal(
    smoothScrollTarget([{ ...surface, position: 800 }], 40, true),
    "native",
  );
  assert.equal(smoothScrollTarget([], 40, false), "page");
  assert.equal(smoothScrollTarget([], Number.NaN, false), "native");
});

test("horizontal and Shift-wheel gestures smooth tables without leaking into vertical page scroll", () => {
  assert.deepEqual(
    smoothWheelIntent({ ...wheel, deltaX: -60, deltaY: 2 }, viewport),
    { axis: "x", delta: -60 },
  );
  assert.deepEqual(smoothWheelIntent({ ...wheel, shiftKey: true }, viewport), {
    axis: "x",
    delta: 40,
  });
  assert.deepEqual(
    smoothWheelIntent(
      { ...wheel, shiftKey: true, deltaY: 1, deltaMode: 2 },
      viewport,
    ),
    { axis: "x", delta: 800 },
  );
  assert.equal(smoothScrollTarget([surface], 40, false, "x"), 0);
  assert.equal(smoothScrollTarget([], 40, false, "x"), "native");
  assert.equal(
    smoothScrollTarget([{ ...surface, position: 800 }], 40, false, "x"),
    "native",
  );
});
