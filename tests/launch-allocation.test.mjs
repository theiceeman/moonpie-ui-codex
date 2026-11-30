import assert from "node:assert/strict";
import { test } from "node:test";
import { launchAllocationQuantity } from "../features/create/launch-allocation.ts";
import { estimateDemoLaunch } from "../lib/launch-estimate-demo.ts";

test("selected allocation shows the exact acquired share of the fixed billion supply", () => {
  for (const [percentage, quantity] of [
    ["10", "100000000"],
    ["20", "200000000"],
    ["30", "300000000"],
    ["40", "400000000"],
    ["50", "500000000"],
  ]) {
    assert.equal(launchAllocationQuantity(percentage), quantity);
    assert.equal(
      launchAllocationQuantity(percentage),
      estimateDemoLaunch({ mode: "structured", percentage }).tokenAmount,
    );
  }
});

test("a missing or unsupported choice cannot invent a displayed allocation", () => {
  for (const percentage of [
    undefined,
    "",
    "0",
    "15",
    "40.5",
    "-10",
    "100",
    "4e1",
    " 40 ",
  ])
    assert.equal(launchAllocationQuantity(percentage), undefined);
});
