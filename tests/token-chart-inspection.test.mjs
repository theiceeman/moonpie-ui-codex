import assert from "node:assert/strict";
import { test } from "node:test";
import { subscribeChartInspectionExit } from "../features/token/token-chart-inspection.ts";

function leave(pointerType) {
  const event = new Event("pointerleave");
  if (pointerType !== undefined)
    Object.defineProperty(event, "pointerType", { value: pointerType });
  return event;
}

test("lifting a touch pointer preserves the SDK's selected inspection until it exits", () => {
  const host = new EventTarget();
  const windowTarget = new EventTarget();
  let inspection = { time: 57, value: 0.21 };
  const stop = subscribeChartInspectionExit(host, windowTarget, () => {
    inspection = undefined;
  });
  // A non-hover pointer emits leave after finger lift. The SDK's default
  // OnNextTap tracking mode still owns this selected observation at that point.
  host.dispatchEvent(leave("touch"));
  assert.deepEqual(inspection, { time: 57, value: 0.21 });
  inspection = { time: 58, value: 0.22 };
  host.dispatchEvent(leave("touch"));
  assert.deepEqual(inspection, { time: 58, value: 0.22 });
  windowTarget.dispatchEvent(new Event("blur"));
  assert.equal(inspection, undefined);
  stop();
});

test("mouse, pen and untyped pointer exits still clear inspection", () => {
  const host = new EventTarget();
  const windowTarget = new EventTarget();
  let clears = 0;
  const stop = subscribeChartInspectionExit(host, windowTarget, () => clears++);
  for (const pointerType of ["mouse", "pen", "", undefined])
    host.dispatchEvent(leave(pointerType));
  assert.equal(clears, 4);
  stop();
});

test("repeated chart mounts remove both boundary listeners without accumulating callbacks", () => {
  const host = new EventTarget();
  const windowTarget = new EventTarget();
  let clears = 0;
  for (let index = 0; index < 30; index++) {
    const stop = subscribeChartInspectionExit(
      host,
      windowTarget,
      () => clears++,
    );
    host.dispatchEvent(leave("mouse"));
    windowTarget.dispatchEvent(new Event("blur"));
    assert.equal(clears, (index + 1) * 2);
    stop();
    host.dispatchEvent(leave("mouse"));
    windowTarget.dispatchEvent(new Event("blur"));
    assert.equal(clears, (index + 1) * 2);
  }
});
