import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseLaunchMode,
  serializeLaunchMode,
} from "../features/create/launch-mode-storage.ts";

test("both public launch modes round-trip without form or account data", () => {
  for (const mode of ["quick-launch", "structured-launch"]) {
    const stored = serializeLaunchMode(mode);
    assert.deepEqual(JSON.parse(stored), { version: 1, mode });
    assert.equal(parseLaunchMode(stored), mode);
  }
});

test("invalid, oversized, and incompatible saved modes are ignored", () => {
  for (const stored of [
    null,
    "",
    "{",
    "null",
    "[]",
    '"structured-launch"',
    '{"version":2,"mode":"structured-launch"}',
    '{"version":"1","mode":"structured-launch"}',
    '{"version":1,"mode":"quick"}',
    '{"version":1,"mode":true}',
    '{"version":1}',
    '{"mode":"structured-launch"}',
    `${" ".repeat(257)}{"version":1,"mode":"structured-launch"}`,
  ])
    assert.equal(parseLaunchMode(stored), undefined);
});
