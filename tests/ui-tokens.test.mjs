import assert from "node:assert/strict";
import { test } from "node:test";
import { cn } from "../lib/utils.ts";

test("semantic type roles coexist with colors and font families and accept size overrides", () => {
  assert.deepEqual(
    new Set(
      cn("font-control text-ui-control", "font-sans text-white").split(" "),
    ),
    new Set(["text-ui-control", "font-control", "text-white", "font-sans"]),
  );
  assert.deepEqual(
    new Set(
      cn("font-cta text-ui-tab", "font-medium text-primary text-sm").split(" "),
    ),
    new Set(["text-sm", "font-medium", "text-primary"]),
  );
});
