import assert from "node:assert/strict";
import { test } from "node:test";
import { createCarouselClock } from "../components/layout/carousel-clock.ts";

function harness() {
  let state = { paused: false, blocked: false, native: false };
  let frameId = 0;
  let wallTime = 0;
  const frames = new Map();
  const animations = [];
  const clock = createCarouselClock({
    read: () => state,
    create: (width, duration) => {
      const item = {
        width,
        duration,
        time: 0,
        rate: 1,
        playing: false,
        cancelled: false,
        seeks: 0,
        retimes: 0,
      };
      animations.push(item);
      return {
        time: () => item.time,
        seek: (time) => {
          item.time = time;
          item.seeks++;
        },
        retime: (nextWidth, nextDuration) => {
          item.width = nextWidth;
          item.duration = nextDuration;
          item.retimes++;
        },
        rate: (value) => {
          item.rate = value;
        },
        play: () => {
          item.playing = true;
        },
        pause: () => {
          item.playing = false;
        },
        cancel: () => {
          item.cancelled = true;
          item.playing = false;
        },
      };
    },
    request: (callback) => {
      frames.set(++frameId, callback);
      return frameId;
    },
    cancel: (id) => frames.delete(id),
  });
  const advance = (nextTime, runJavaScript = true) => {
    for (const item of animations)
      if (item.playing && !item.cancelled)
        item.time += (nextTime - wallTime) * item.rate;
    wallTime = nextTime;
    if (runJavaScript) {
      const callbacks = [...frames.values()];
      frames.clear();
      for (const callback of callbacks) callback(nextTime);
    }
  };
  clock.setGeometry(600, 32, 0);
  clock.sync();
  return {
    clock,
    animations,
    advance,
    get queued() {
      return frames.size;
    },
    get wallTime() {
      return wallTime;
    },
    update(next) {
      state = { ...state, ...next };
      clock.sync();
    },
    settle() {
      for (let index = 0; index < 150 && frames.size; index++)
        advance(wallTime + 16);
      assert.equal(frames.size, 0);
    },
  };
}

test("steady compositor motion has no JS RAF loop and continues between deliveries", () => {
  const view = harness();
  view.settle();
  const native = view.animations[0];
  assert.equal(native.playing, true);
  assert.equal(native.rate, 1);
  const start = view.clock.readOffset();
  const seeks = native.seeks;
  for (const interval of [1500, 3000, 1500, 3000, 1500]) {
    view.advance(view.wallTime + interval, false);
    const phase = view.clock.readOffset();
    view.clock.setGeometry(600, 32, phase);
    view.clock.sync();
    assert.equal(view.queued, 0);
    assert.equal(view.animations.length, 1);
    assert.equal(
      native.seeks,
      seeks,
      "unchanged geometry does not restart the phase",
    );
  }
  assert.ok(Math.abs(view.clock.readOffset() - ((start + 336) % 600)) < 1e-6);
});

test("width/speed changes retain the anchored pixel phase with duration at constant speed", () => {
  const view = harness();
  view.settle();
  view.clock.setGeometry(600, 32, 200);
  view.clock.setGeometry(900, 32, 300);
  assert.equal(view.animations.length, 1);
  assert.equal(view.animations[0].duration, 28125);
  assert.equal(view.clock.readOffset(), 300);
  assert.equal(200 - 200, 300 - view.clock.readOffset());
  view.clock.setGeometry(900, 24, 300);
  view.clock.sync();
  assert.equal(view.animations[0].duration, 37500);
  assert.equal(view.clock.readOffset(), 300);
  assert.equal(view.queued, 0);
  view.advance(view.wallTime + 1000, false);
  assert.equal(view.clock.readOffset(), 324);
});

test("hover eases to pause then resumes without a steady background RAF", () => {
  const view = harness();
  view.settle();
  const native = view.animations[0];
  view.update({ paused: true });
  assert.equal(native.playing, true);
  view.advance(view.wallTime + 16);
  view.advance(view.wallTime + 16);
  assert.ok(native.rate > 0 && native.rate < 1);
  view.settle();
  assert.equal(native.playing, false);
  assert.equal(native.rate, 0);
  const position = view.clock.readOffset();
  view.advance(view.wallTime + 60000, false);
  assert.equal(view.clock.readOffset(), position);
  view.update({ paused: false });
  view.settle();
  assert.equal(native.playing, true);
  assert.equal(native.rate, 1);
  assert.equal(view.animations.length, 1);
});

test("hidden/offscreen pause preserves phase without catch-up on return", () => {
  const view = harness();
  view.settle();
  const before = view.clock.readOffset();
  view.update({ blocked: true });
  assert.equal(view.animations[0].playing, false);
  assert.equal(view.queued, 0);
  view.advance(view.wallTime + 60000, false);
  view.update({ blocked: false });
  assert.equal(view.clock.readOffset(), before);
  assert.equal(view.queued, 0);
  view.advance(view.wallTime + 1000, false);
  assert.ok(Math.abs(view.clock.readOffset() - before - 32) < 1e-6);
});

test("native focus/manual removes the transform effect and resumes from actual scroll", () => {
  const view = harness();
  view.settle();
  view.update({ native: true });
  assert.equal(view.animations[0].cancelled, true);
  assert.equal(view.queued, 0);
  view.clock.setGeometry(600, 32, 125);
  assert.equal(view.clock.readOffset(), 125);
  view.update({ native: false });
  assert.equal(view.animations.length, 2);
  assert.equal(view.clock.readOffset(), 125);
  view.settle();
  assert.equal(view.animations[1].playing, true);
  view.clock.dispose();
  assert.equal(view.animations[1].cancelled, true);
  assert.equal(view.queued, 0);
  view.clock.sync();
  assert.equal(view.queued, 0);
});
