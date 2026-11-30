import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_TOKEN_CHART_SHORTCUTS,
  MAX_TOKEN_CHART_SHORTCUTS,
  parseTokenChartShortcuts,
  serializeTokenChartShortcuts,
  TOKEN_CHART_SHORTCUTS_STORAGE_KEY,
  toggleTokenChartShortcut,
} from "../features/token/token-chart-interval-preferences.ts";
import { TOKEN_CHART_INTERVALS } from "../lib/token-chart-data.ts";

const stored = (shortcuts) => JSON.stringify({ version: 1, shortcuts });

test("chart shortcuts reserve three favorites and preserve the versioned storage key", () => {
  assert.deepEqual(DEFAULT_TOKEN_CHART_SHORTCUTS, ["1m", "5m", "1h"]);
  assert.equal(MAX_TOKEN_CHART_SHORTCUTS, 3);
  assert.equal(
    TOKEN_CHART_SHORTCUTS_STORAGE_KEY,
    "moonpie:token-chart-shortcuts:v1",
  );
  assert.ok(Object.isFrozen(DEFAULT_TOKEN_CHART_SHORTCUTS));
});

test("valid saved choices deduplicate into canonical order and round-trip without mutation", () => {
  const input = ["1M", "5m", "1m", "5m"];
  const before = [...input];
  const expected = ["1m", "5m", "1M"];
  const parsed = parseTokenChartShortcuts(stored(input));
  assert.deepEqual(parsed, expected);
  assert.ok(Object.isFrozen(parsed));
  const serialized = serializeTokenChartShortcuts(input);
  assert.equal(serialized, stored(expected));
  assert.deepEqual(parseTokenChartShortcuts(serialized), expected);
  assert.deepEqual(input, before);
});

test("every interval can be a favorite while oversized saved values and lists are rejected", () => {
  for (const interval of TOKEN_CHART_INTERVALS) {
    assert.deepEqual(parseTokenChartShortcuts(stored([interval])), [interval]);
    assert.equal(serializeTokenChartShortcuts([interval]), stored([interval]));
  }
  assert.equal(
    parseTokenChartShortcuts(stored([...TOKEN_CHART_INTERVALS, "1m"])),
    undefined,
  );
  assert.equal(
    serializeTokenChartShortcuts([...TOKEN_CHART_INTERVALS, "1m"]),
    undefined,
  );
  assert.equal(
    parseTokenChartShortcuts(`${" ".repeat(2049)}${stored(["1h"])}`),
    undefined,
  );
});

test("valid legacy v1 favorites migrate deterministically to three without accepting corrupt entries", () => {
  assert.deepEqual(
    parseTokenChartShortcuts(stored(["1M", "1w", "4h", "1d", "5m", "1h"])),
    ["5m", "1h", "4h"],
  );
  assert.deepEqual(
    parseTokenChartShortcuts(stored([...TOKEN_CHART_INTERVALS].reverse())),
    TOKEN_CHART_INTERVALS.slice(0, MAX_TOKEN_CHART_SHORTCUTS),
  );
  assert.equal(
    parseTokenChartShortcuts(stored(["1m", "5m", "1h", "unknown"])),
    undefined,
  );
  assert.equal(
    serializeTokenChartShortcuts(["1m", "5m", "1h", "4h"]),
    undefined,
  );
});

test("parser requires the exact v1 record and rejects corrupt or unrelated stored data", () => {
  for (const raw of [
    null,
    "",
    "{",
    "null",
    "true",
    "1",
    '"1h"',
    "[]",
    JSON.stringify({ shortcuts: ["1h"] }),
    JSON.stringify({ version: 1 }),
    JSON.stringify({ version: "1", shortcuts: ["1h"] }),
    JSON.stringify({ version: 2, shortcuts: ["1h"] }),
    JSON.stringify({ version: 1, shortcuts: "1h" }),
    JSON.stringify({ version: 1, shortcuts: ["1h"], selected: "1h" }),
    '{"version":1,"shortcuts":["1h"],"__proto__":{"polluted":true}}',
    '{"version":1,"shortcuts":["1h"],"constructor":{}}',
  ])
    assert.equal(parseTokenChartShortcuts(raw), undefined);
});

test("unknown values and prototype-property names cannot become interval shortcuts", () => {
  for (const interval of [
    "8h",
    "2M",
    "__proto__",
    "constructor",
    "toString",
    null,
    1,
    { interval: "1h" },
  ]) {
    assert.equal(parseTokenChartShortcuts(stored(["1h", interval])), undefined);
    assert.equal(serializeTokenChartShortcuts(["1h", interval]), undefined);
  }
  assert.equal(serializeTokenChartShortcuts([]), stored([]));
  assert.deepEqual(parseTokenChartShortcuts(stored([])), []);
  assert.equal(serializeTokenChartShortcuts(Array(1)), undefined);
});

test("toggle adds and removes choices in canonical order without changing the input", () => {
  const current = Object.freeze(["1d", "5m"]);
  const added = toggleTokenChartShortcut(current, "1h", true);
  assert.deepEqual(added, ["5m", "1h", "1d"]);
  assert.deepEqual(toggleTokenChartShortcut(added, "5m", false), ["1h", "1d"]);
  assert.deepEqual(toggleTokenChartShortcut(added, "1h", true), added);
  assert.deepEqual(toggleTokenChartShortcut(added, "1w", false), added);
  assert.deepEqual(toggleTokenChartShortcut(added, "1w", true), added);
  assert.deepEqual(current, ["1d", "5m"]);
  assert.ok(Object.isFrozen(added));
});

test("the final favorite can be removed and later additions stop at three", () => {
  let shortcuts = DEFAULT_TOKEN_CHART_SHORTCUTS;
  for (const interval of TOKEN_CHART_INTERVALS)
    shortcuts = toggleTokenChartShortcut(shortcuts, interval, false);
  assert.deepEqual(shortcuts, []);
  assert.deepEqual(toggleTokenChartShortcut(["1M"], "1M", false), []);
  assert.deepEqual(toggleTokenChartShortcut(shortcuts, "1M", true), ["1M"]);
  for (const interval of TOKEN_CHART_INTERVALS)
    shortcuts = toggleTokenChartShortcut(shortcuts, interval, true);
  assert.deepEqual(shortcuts, TOKEN_CHART_INTERVALS.slice(0, 3));
});

test("invalid runtime toggle inputs recover valid defaults and cannot inject a choice", () => {
  assert.deepEqual(toggleTokenChartShortcut([], "1w", true), ["1w"]);
  assert.deepEqual(toggleTokenChartShortcut(["1h"], "__proto__", true), ["1h"]);
  assert.deepEqual(toggleTokenChartShortcut(["1h"], "1d", "true"), ["1h"]);
  assert.deepEqual(toggleTokenChartShortcut(["unknown"], "1m", false), [
    "5m",
    "1h",
  ]);
});
