import assert from "node:assert/strict";
import { test } from "node:test";
import { selectTradeReceivePreview } from "../lib/trade-receive-preview.ts";

const ready = (amount, contextKey = "sample:token1:buy") => ({
  contextKey,
  valid: true,
  status: "ready",
  amount,
});

test("a valid replacement quote keeps the last actual receive value while loading", () => {
  const first = selectTradeReceivePreview(undefined, ready("200"));
  assert.equal(first.amount, "200");
  assert.strictEqual(
    selectTradeReceivePreview(first, { ...ready("300"), status: "loading" }),
    first,
  );
  const next = selectTradeReceivePreview(first, ready("300"));
  assert.equal(next.amount, "300");
  assert.strictEqual(selectTradeReceivePreview(next, ready("300")), next);
  assert.deepEqual(Object.keys(next).sort(), ["amount", "contextKey"]);
});

test("invalid/empty input, expired/error/idle quotes and another context clear the previous display", () => {
  const previous = selectTradeReceivePreview(undefined, ready("200"));
  for (const status of ["idle", "error", "expired"])
    assert.equal(
      selectTradeReceivePreview(previous, { ...ready("200"), status }),
      undefined,
    );
  for (const status of ["loading", "ready"])
    assert.equal(
      selectTradeReceivePreview(previous, {
        ...ready("200"),
        valid: false,
        status,
      }),
      undefined,
    );
  assert.equal(
    selectTradeReceivePreview(previous, {
      ...ready("300", "other-account-or-balance"),
      status: "loading",
    }),
    undefined,
  );
  assert.equal(
    selectTradeReceivePreview(undefined, {
      ...ready("200"),
      status: "loading",
    }),
    undefined,
  );
});

test("the memory retains exact supplied quantity, rejects invalid values, and never mutates prior state", () => {
  const exact = "8662.499999999999999999";
  const previous = selectTradeReceivePreview(undefined, ready(exact));
  assert.equal(previous.amount, exact);
  for (const amount of [
    "0",
    "-1",
    "NaN",
    "1e2",
    "1.0000000000000000001",
    undefined,
  ])
    assert.equal(selectTradeReceivePreview(previous, ready(amount)), undefined);
  assert.deepEqual(previous, {
    contextKey: "sample:token1:buy",
    amount: exact,
  });
});
