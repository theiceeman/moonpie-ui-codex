import assert from "node:assert/strict";
import { test } from "node:test";
import {
  sampleTokenChange,
  sampleTokenMovement,
  sampleTokenPeriods,
  tokenChangeDirection,
  tokenDisplayMovement,
  tokenMovementChange,
} from "../features/explore/token-history-demo.ts";

test("indexed graphs retain observed prices after the change and volume windows roll over", () => {
  const hour = 3_600_000;
  const firstTrade = Date.UTC(2026, 10, 13, 6, 22);
  const data = [
    { createdAt: firstTrade, priceUsd: 0.003 },
    { createdAt: firstTrade + 30_000, priceUsd: 0.004 },
  ];
  const token = { id: "live", testnet: { history: { status: "ready", data } } };
  const initial = tokenDisplayMovement(token, firstTrade + hour);
  assert.deepEqual(initial, [
    { step: firstTrade, movement: 0.003 },
    { step: firstTrade + 30_000, movement: 0.004 },
  ]);
  const later = firstTrade + 48 * hour;
  assert.deepEqual(tokenDisplayMovement(token, later), initial);
  assert.equal(sampleTokenChange(token, "24h", later), undefined);
  assert.equal(
    tokenDisplayMovement({ ...token, testnet: {} }, later),
    undefined,
  );
});

test("original preview tokens keep stable, distinct illustrative movement", () => {
  const series = Array.from({ length: 12 }, (_, index) => {
    const id = String(index + 1);
    const points = sampleTokenMovement({ id });
    assert.strictEqual(
      sampleTokenMovement({ id, chain: "assetchain" }),
      points,
    );
    assert.equal(points.length, 25);
    assert.ok(Object.isFrozen(points));
    for (const [step, point] of points.entries()) {
      assert.equal(point.step, step);
      assert.ok(Number.isFinite(point.movement));
      assert.ok(Object.isFrozen(point));
    }
    return points;
  });
  assert.equal(
    new Set(series.map((points) => JSON.stringify(points))).size,
    12,
  );
  assert.ok(
    series.some((points) => points.at(-1).movement > points[0].movement),
  );
  assert.ok(
    series.some((points) => points.at(-1).movement < points[0].movement),
  );
});

function projectedToken(points, id = "demo-market-1") {
  return {
    id,
    chain: "assetchain",
    marketPreview: {
      movement: points,
      athMarketCap: 1200,
      ageSeconds: 0,
      transactions: 0,
      volume24h: 0,
    },
  };
}

test("projected history uses absolute simulated hours and never falls back to baseline points", () => {
  const points = Array.from({ length: 25 }, (_, index) => ({
    step: 48 + index,
    movement: 100 + index,
  }));
  const token = projectedToken(points, "1");
  assert.strictEqual(sampleTokenMovement(token), points);
  for (const period of sampleTokenPeriods) {
    const hours = Number.parseInt(period, 10);
    assert.equal(
      sampleTokenChange(token, period),
      ((124 - (124 - hours)) / (124 - hours)) * 100,
    );
  }
  assert.equal(sampleTokenMovement({ ...token, chain: "bnb" }), undefined);
  assert.equal(
    sampleTokenMovement({ ...token, id: "demo-launch-1" }),
    undefined,
  );
  for (const movement of [
    [],
    [
      { step: 48, movement: 100 },
      { step: 50, movement: 110 },
    ],
    [
      { step: 49, movement: 100 },
      { step: 48, movement: 110 },
    ],
    [{ step: 48.5, movement: 100 }],
    [{ step: -1, movement: 100 }],
    [{ step: 48, movement: Number.NaN }],
    [{ step: 48, movement: -1 }],
    Array.from({ length: 26 }, (_, step) => ({ step, movement: 100 })),
  ]) {
    const invalid = projectedToken(movement, "1");
    assert.equal(sampleTokenMovement(invalid), undefined);
    for (const period of sampleTokenPeriods)
      assert.equal(sampleTokenChange(invalid, period), undefined);
  }
});

test("new simulated arrivals earn period history one tick at a time", () => {
  const points = Array.from({ length: 25 }, (_, index) => ({
    step: 900 + index,
    movement: 100 + index * 2,
  }));
  const newborn = projectedToken(points.slice(0, 1));
  assert.equal(sampleTokenMovement(newborn).length, 1);
  for (const period of sampleTokenPeriods)
    assert.equal(sampleTokenChange(newborn, period), undefined);
  for (const [period, hours] of [
    ["1h", 1],
    ["4h", 4],
    ["6h", 6],
    ["24h", 24],
  ]) {
    assert.equal(
      sampleTokenChange(projectedToken(points.slice(0, hours)), period),
      undefined,
    );
    assert.equal(
      sampleTokenChange(projectedToken(points.slice(0, hours + 1)), period),
      hours * 2,
    );
  }
});

test("chart and badge direction preserve the sign of small nonzero price moves", () => {
  for (const change of [undefined, Number.NaN, Number.POSITIVE_INFINITY, 0, -0])
    assert.equal(tokenChangeDirection(change), "flat");
  assert.equal(tokenChangeDirection(0.005), "up");
  assert.equal(tokenChangeDirection(-0.005), "down");
  assert.equal(tokenChangeDirection(0.0000035), "up");
  assert.equal(tokenChangeDirection(-0.0000035), "down");
  const token = projectedToken(
    Array.from({ length: 25 }, (_, step) => ({
      step,
      movement: step === 24 ? 110 : 100 + step,
    })),
  );
  assert.equal(tokenChangeDirection(sampleTokenChange(token, "24h")), "up");
  assert.equal(tokenChangeDirection(sampleTokenChange(token, "1h")), "down");
  assert.equal(
    tokenChangeDirection(
      sampleTokenChange(
        projectedToken(token.marketPreview.movement.slice(-2)),
        "24h",
      ),
    ),
    "flat",
  );
});

test("new local launches and unrecognized records cannot acquire invented history", () => {
  for (const id of [
    "demo-launch-1",
    "demo-launch-12",
    "13",
    "01",
    "",
    "unknown",
  ]) {
    assert.equal(sampleTokenMovement({ id }), undefined);
    for (const period of sampleTokenPeriods)
      assert.equal(sampleTokenChange({ id }, period), undefined);
  }
});

test("hourly period changes use the matching earlier point in the same fixture", () => {
  const token = { id: "1", chain: "assetchain" };
  const points = sampleTokenMovement(token);
  for (const period of sampleTokenPeriods) {
    const hours = Number.parseInt(period, 10);
    const reference = points[24 - hours].movement;
    assert.equal(
      sampleTokenChange(token, period),
      ((points[24].movement - reference) / reference) * 100,
    );
    assert.equal(
      sampleTokenChange(token, period),
      sampleTokenChange(token, period),
    );
  }
  assert.notEqual(
    sampleTokenChange(token, "1h"),
    sampleTokenChange(token, "24h"),
  );
});

test("a token with the same ID on another chain cannot inherit Asset Chain history", () => {
  assert.ok(sampleTokenMovement({ id: "1", chain: "assetchain" }));
  assert.equal(sampleTokenMovement({ id: "1", chain: "bnb" }), undefined);
  for (const period of sampleTokenPeriods)
    assert.equal(
      sampleTokenChange({ id: "1", chain: "bnb" }, period),
      undefined,
    );
});

test("movement changes reject missing, zero and nonfinite references instead of fabricating returns", () => {
  assert.equal(tokenMovementChange([], "1h"), undefined);
  assert.equal(
    tokenMovementChange([{ step: 24, movement: 20 }], "24h"),
    undefined,
  );
  for (const movement of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(
      tokenMovementChange(
        [
          { step: 0, movement },
          { step: 24, movement: 20 },
        ],
        "24h",
      ),
      undefined,
    );
  }
  assert.equal(
    tokenMovementChange(
      [
        { step: 0, movement: 50 },
        { step: 24, movement: Number.NaN },
      ],
      "24h",
    ),
    undefined,
  );
  assert.equal(
    tokenMovementChange(
      [
        { step: 0, movement: 50 },
        { step: 24, movement: 75 },
      ],
      "24h",
    ),
    50,
  );
  assert.equal(
    tokenMovementChange(
      [
        { step: 0, movement: 50 },
        { step: 24, movement: 25 },
      ],
      "24h",
    ),
    -50,
  );
  assert.equal(
    tokenMovementChange(
      [
        { step: 0, movement: 50 },
        { step: 24, movement: 50 },
      ],
      "24h",
    ),
    0,
  );
});

test("malformed path interiors cannot create backward chart segments or valid change badges", () => {
  for (const points of [
    [
      { step: 0, movement: 100 },
      { step: 1, movement: 105 },
      { step: 1, movement: 110 },
    ],
    [
      { step: 0, movement: 100 },
      { step: 2, movement: 105 },
      { step: 1, movement: 110 },
    ],
    [
      { step: 0, movement: 100 },
      { step: 1, movement: NaN },
      { step: 2, movement: 110 },
    ],
    [
      { step: 0, movement: 100 },
      { step: 1, movement: -1 },
      { step: 2, movement: 110 },
    ],
  ]) {
    assert.equal(tokenMovementChange(points, "1h"), undefined);
    assert.equal(
      sampleTokenMovement({ id: "1", marketPreview: { movement: points } }),
      undefined,
    );
  }
});
