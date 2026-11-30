import assert from "node:assert/strict";
import { test } from "node:test";
import { observedTradeAge, tradeAgeLabel } from "../lib/trade-time.ts";

test("trade rows consistently use compact relative time from just now through days", () => {
  const cases = [
    [0, "Just now"],
    [59, "Just now"],
    [60, "1m ago"],
    [3599, "59m ago"],
    [3600, "1h ago"],
    [86399, "23h ago"],
    [86400, "1d ago"],
    [172800, "2d ago"],
  ];
  for (const [seconds, label] of cases)
    assert.equal(tradeAgeLabel(seconds), label);
  assert.equal(observedTradeAge(1000, 61_000), "1m ago");
  assert.equal(observedTradeAge(1000, 121_000), "2m ago");
  for (const seconds of [-1, NaN, Infinity])
    assert.equal(tradeAgeLabel(seconds), undefined);
  assert.equal(observedTradeAge(1000, 999), undefined);
});
