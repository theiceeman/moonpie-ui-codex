import assert from "node:assert/strict";
import { test } from "node:test";
import {
  carouselEdges,
  carouselStep,
} from "../components/layout/carousel-navigation.ts";

test("edge controls remain absent before movement and at the source-list boundary", () => {
  assert.deepEqual(carouselEdges(0, 1000, 300), {
    previous: false,
    next: true,
  });
  assert.deepEqual(carouselEdges(100, 1000, 300), {
    previous: true,
    next: true,
  });
  assert.deepEqual(carouselEdges(700, 1000, 300), {
    previous: true,
    next: false,
  });
  assert.deepEqual(carouselEdges(970, 1000, 300), {
    previous: true,
    next: false,
  });
  assert.deepEqual(carouselEdges(0, 200, 300), {
    previous: false,
    next: false,
  });
});

test("manual navigation cannot overshoot either end, including a duplicated-loop phase", () => {
  assert.equal(carouselStep(0, -1, 300, 1000, 300), 0);
  assert.equal(carouselStep(600, 1, 300, 1000, 300), 700);
  assert.equal(carouselStep(970, -1, 300, 1000, 300), 670);
  assert.equal(carouselStep(100, 1, 300, 200, 300), 0);
});
