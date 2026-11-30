import assert from "node:assert/strict";
import { test } from "node:test";
import {
  advanceBottomNavScroll,
  createBottomNavScroll,
} from "../components/layout/bottom-nav-scroll.ts";

test("downward scrolling hides and deliberate upward scrolling reveals", () => {
  let state = createBottomNavScroll(120);
  state = advanceBottomNavScroll(state, 129);
  assert.equal(state.visible, true);
  state = advanceBottomNavScroll(state, 141);
  assert.equal(state.visible, false);
  state = advanceBottomNavScroll(state, 137);
  assert.equal(state.visible, false);
  state = advanceBottomNavScroll(state, 129);
  assert.equal(state.visible, true);
});

test("top and overscroll always reveal without hiding during near-top travel", () => {
  let state = advanceBottomNavScroll(createBottomNavScroll(150), 200);
  assert.equal(state.visible, false);
  state = advanceBottomNavScroll(state, -10);
  assert.equal(state.visible, true);
  assert.equal(state.lastY, 0);
  state = advanceBottomNavScroll(state, 80);
  assert.equal(state.visible, true);
  state = advanceBottomNavScroll(state, 110);
  assert.equal(state.visible, false);
  assert.equal(advanceBottomNavScroll(state, 24).visible, true);
});

test("tiny direction reversals do not flicker or mutate the prior scroll state", () => {
  const initial = createBottomNavScroll(200);
  const before = { ...initial };
  let state = initial;
  for (const y of [203, 201, 204, 202, 205, 203])
    state = advanceBottomNavScroll(state, y);
  assert.equal(state.visible, true);
  state = advanceBottomNavScroll(state, 230);
  for (const y of [228, 231, 229, 232])
    state = advanceBottomNavScroll(state, y);
  assert.equal(state.visible, false);
  assert.strictEqual(advanceBottomNavScroll(state, Number.NaN), state);
  assert.deepEqual(initial, before);
  assert.equal(createBottomNavScroll(Infinity).visible, true);
});
