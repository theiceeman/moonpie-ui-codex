import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import { sampleTokenMovement } from "../features/explore/token-history-demo.ts";
import {
  aggregateTokenChartCandles,
  TOKEN_CHART_INTERVALS,
  tokenChartHour,
  tokenChartPricePrecision,
  tokenChartTimeLabel,
  tokenChartViewportRange,
  tokenChartViewportShift,
  tokenMarketCapHistory,
  tokenPriceHistory,
} from "../lib/token-chart-data.ts";

const projected = (movement, extra = {}) => ({
  id: "demo-market-1",
  chain: "assetchain",
  marketCap: movement.at(-1)?.movement ?? 1,
  marketPreview: {
    chain: "assetchain",
    movement,
  },
  ...extra,
});
const points = (...values) =>
  values.map((value, index) => ({ time: index * 3600, value }));

test("five and fifteen minute buckets retain observed extrema and leave gaps empty", () => {
  assert.deepEqual(TOKEN_CHART_INTERVALS, [
    "1m",
    "3m",
    "5m",
    "15m",
    "30m",
    "45m",
    "1h",
    "2h",
    "4h",
    "6h",
    "12h",
    "1d",
    "3d",
    "4d",
    "1w",
    "1M",
  ]);
  const observations = [
    { time: 0, value: 10 },
    { time: 299, value: 14 },
    { time: 300, value: 9 },
    { time: 899, value: 12 },
    { time: 900, value: 11 },
    { time: 1800, value: 13 },
  ];
  assert.deepEqual(aggregateTokenChartCandles(observations, "5m"), [
    { time: 0, open: 10, high: 14, low: 10, close: 14 },
    { time: 300, open: 14, high: 14, low: 9, close: 9 },
    { time: 899, open: 9, high: 12, low: 9, close: 12 },
    { time: 900, open: 12, high: 12, low: 11, close: 11 },
    { time: 1800, open: 11, high: 13, low: 11, close: 13 },
  ]);
  assert.deepEqual(aggregateTokenChartCandles(observations, "15m"), [
    { time: 0, open: 10, high: 14, low: 9, close: 12 },
    { time: 900, open: 12, high: 12, low: 11, close: 11 },
    { time: 1800, open: 11, high: 13, low: 11, close: 13 },
  ]);
  const sparse = points(10, 12);
  assert.deepEqual(aggregateTokenChartCandles(sparse, "5m"), [
    { time: 0, open: 10, high: 10, low: 10, close: 10 },
    { time: 3600, open: 10, high: 12, low: 10, close: 12 },
  ]);
  assert.deepEqual(
    aggregateTokenChartCandles(sparse, "15m"),
    aggregateTokenChartCandles(sparse, "5m"),
  );
  assert.equal(tokenChartHour(3900), "1:05");
  assert.equal(tokenChartTimeLabel(3900), "1h 5m");
  assert.equal(tokenChartHour(900), "0:15");
  assert.equal(tokenChartTimeLabel(3600), "Hour 1");
  assert.deepEqual(
    aggregateTokenChartCandles(
      [
        { time: 0, value: 4 },
        { time: 59, value: 8 },
        { time: 60, value: 2 },
      ],
      "1m",
    ),
    [
      { time: 0, open: 4, high: 8, low: 4, close: 8 },
      { time: 60, open: 8, high: 8, low: 2, close: 2 },
    ],
  );
});

test("hourly close observations create rising and falling bodies while genuine flat data stays flat", () => {
  const observed = points(10, 14, 9, 9, 12);
  const candles = aggregateTokenChartCandles(observed, "1h");
  assert.deepEqual(candles, [
    { time: 0, open: 10, high: 10, low: 10, close: 10 },
    { time: 3600, open: 10, high: 14, low: 10, close: 14 },
    { time: 7200, open: 14, high: 14, low: 9, close: 9 },
    { time: 10800, open: 9, high: 9, low: 9, close: 9 },
    { time: 14400, open: 9, high: 12, low: 9, close: 12 },
  ]);
  assert.ok(candles.some((candle) => candle.close > candle.open));
  assert.ok(candles.some((candle) => candle.close < candle.open));
  assert.deepEqual(
    candles.map((candle) => candle.close),
    [10, 14, 9, 9, 12],
  );
  for (const interval of TOKEN_CHART_INTERVALS) {
    const buckets = aggregateTokenChartCandles(observed, interval);
    assert.equal(buckets[0].open, observed[0].value);
    for (let index = 1; index < buckets.length; index++)
      assert.equal(buckets[index].open, buckets[index - 1].close);
  }
  for (const candle of aggregateTokenChartCandles(points(7, 7, 7), "1h"))
    assert.deepEqual(
      [candle.open, candle.high, candle.low, candle.close],
      [7, 7, 7, 7],
    );
  assert.deepEqual(
    aggregateTokenChartCandles([{ time: 3600, value: 7 }], "1h"),
    [{ time: 3600, open: 7, high: 7, low: 7, close: 7 }],
  );
});

test("candle wicks contain the carried open and actual bucket observations without extra volatility", () => {
  const observed = [
    { time: 0, value: 10 },
    { time: 60, value: 16 },
    { time: 120, value: 12 },
    { time: 3600, value: 11 },
    { time: 3660, value: 18 },
    { time: 3720, value: 8 },
    { time: 3780, value: 14 },
    { time: 7200, value: 9 },
    { time: 7260, value: 7 },
    { time: 7320, value: 10 },
  ];
  const before = structuredClone(observed);
  assert.deepEqual(aggregateTokenChartCandles(observed, "1h"), [
    { time: 0, open: 10, high: 16, low: 10, close: 12 },
    { time: 3600, open: 12, high: 18, low: 8, close: 14 },
    { time: 7200, open: 14, high: 14, low: 7, close: 10 },
  ]);
  assert.deepEqual(observed, before);
});

test("monthly candles follow UTC calendar boundaries, including leap February, without fillers", () => {
  const utc = (value) => Date.parse(value) / 1000;
  const observations = [
    { time: utc("2024-01-31T23:59:58Z"), value: 10 },
    { time: utc("2024-01-31T23:59:59Z"), value: 14 },
    { time: utc("2024-02-01T00:00:00Z"), value: 9 },
    { time: utc("2024-02-28T23:59:59Z"), value: 12 },
    { time: utc("2024-02-29T23:59:59Z"), value: 8 },
    { time: utc("2024-03-01T00:00:00Z"), value: 11 },
  ];
  const before = structuredClone(observations);
  assert.deepEqual(aggregateTokenChartCandles(observations, "1M"), [
    { time: observations[0].time, open: 10, high: 14, low: 10, close: 14 },
    { time: observations[2].time, open: 14, high: 14, low: 8, close: 8 },
    { time: observations[5].time, open: 8, high: 11, low: 8, close: 11 },
  ]);
  // Months across years remain distinct, and missing intervening months
  // cannot acquire invented observations or month-start timestamps.
  const sparse = [
    { time: utc("2024-01-15T12:34:56Z"), value: 5 },
    { time: utc("2025-01-25T18:00:00Z"), value: 8 },
  ];
  assert.deepEqual(aggregateTokenChartCandles(sparse, "1M"), [
    { time: sparse[0].time, open: 5, high: 5, low: 5, close: 5 },
    { time: sparse[1].time, open: 5, high: 8, low: 5, close: 8 },
  ]);
  const candles = aggregateTokenChartCandles(observations, "1M");
  assert.ok(Object.isFrozen(candles) && candles.every(Object.isFrozen));
  assert.deepEqual(observations, before);
});

test("calendar candles reject invalid, unordered and out-of-Date-range timestamps", () => {
  for (const time of [
    -1,
    0.5,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER,
    8640000000001,
  ]) {
    assert.deepEqual(
      aggregateTokenChartCandles([{ time, value: 1 }], "1M"),
      [],
    );
    assert.deepEqual(
      aggregateTokenChartCandles([{ time, value: 1 }], "1h"),
      [],
    );
  }
  assert.deepEqual(
    aggregateTokenChartCandles(
      [
        { time: 1, value: 1 },
        { time: 0, value: 2 },
      ],
      "1M",
    ),
    [],
  );
  assert.deepEqual(
    aggregateTokenChartCandles(
      [
        { time: 0, value: 1 },
        { time: 0, value: 2 },
      ],
      "1M",
    ),
    [],
  );
  assert.deepEqual(
    aggregateTokenChartCandles([{ time: 8640000000000, value: 1 }], "1M"),
    [{ time: 8640000000000, open: 1, high: 1, low: 1, close: 1 }],
  );
});

test("sample market caps project fixture ratios without inventing token prices", () => {
  const token = Tokens[0];
  const before = structuredClone(token);
  const movement = sampleTokenMovement(token);
  const data = tokenMarketCapHistory(token);
  assert.equal(data.length, movement.length);
  assert.equal(data.at(-1).value, token.marketCap);
  assert.equal(
    data[0].value / data.at(-1).value,
    movement[0].movement / movement.at(-1).movement,
  );
  assert.ok(
    data.every((point, index) => point.time === movement[index].step * 3600),
  );
  assert.ok(data.every((point) => Object.isFrozen(point)));
  assert.ok(Object.isFrozen(data));
  assert.deepEqual(token, before);
  assert.equal(data[0].price, undefined);
  assert.equal(data[0].volume, undefined);
});

test("observed market previews retain exact absolute caps and reject inconsistent latest values", () => {
  const movement = [
    { step: 101, movement: 12345.67 },
    { step: 102, movement: 11234.56 },
    { step: 103, movement: 12999.99 },
  ];
  assert.deepEqual(tokenMarketCapHistory(projected(movement)), [
    { time: 101 * 3600, value: 12345.67 },
    { time: 102 * 3600, value: 11234.56 },
    { time: 103 * 3600, value: 12999.99 },
  ]);
  assert.equal(
    tokenMarketCapHistory(projected(movement, { marketCap: 99999 })),
    undefined,
  );
});

test("unknown, invalid, cross-chain and local-launch histories stay unavailable", () => {
  assert.equal(
    tokenMarketCapHistory({
      id: "unknown",
      chain: "assetchain",
      marketCap: 10,
    }),
    undefined,
  );
  assert.equal(
    tokenMarketCapHistory({
      id: "demo-launch-1",
      chain: "assetchain",
      marketCap: 10,
    }),
    undefined,
  );
  for (const marketCap of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(tokenMarketCapHistory({ ...Tokens[0], marketCap }), undefined);
  }
  assert.equal(
    tokenMarketCapHistory(
      projected([{ step: 0, movement: 1 }], { chain: "bnb" }),
    ),
    undefined,
  );
  for (const movement of [
    [
      { step: 0, movement: 0 },
      { step: 1, movement: 1 },
    ],
    [
      { step: 0, movement: 1 },
      { step: 0, movement: 2 },
    ],
    [{ step: Number.MAX_SAFE_INTEGER, movement: 1 }],
    [{ step: 10_000_000_000, movement: 1 }],
  ])
    assert.equal(tokenMarketCapHistory(projected(movement)), undefined);
});

test("new arrivals expose only their one observed point", () => {
  const data = tokenMarketCapHistory(projected([{ step: 88, movement: 5000 }]));
  assert.deepEqual(data, [{ time: 88 * 3600, value: 5000 }]);
  assert.deepEqual(aggregateTokenChartCandles(data, "1d"), [
    { time: 88 * 3600, open: 5000, high: 5000, low: 5000, close: 5000 },
  ]);
});

test("four-hour and daily candles use observed closes only, including partial buckets", () => {
  const hourly = points(10, 14, 9, 12, 11, 13);
  assert.deepEqual(aggregateTokenChartCandles(hourly, "4h"), [
    { time: 0, open: 10, high: 14, low: 9, close: 12 },
    { time: 14400, open: 12, high: 13, low: 11, close: 13 },
  ]);
  assert.deepEqual(aggregateTokenChartCandles(hourly, "1d"), [
    { time: 0, open: 10, high: 14, low: 9, close: 13 },
  ]);
  assert.deepEqual(
    aggregateTokenChartCandles(
      [
        { time: 25 * 3600, value: 5 },
        { time: 100 * 3600, value: 8 },
      ],
      "1d",
    ),
    [
      { time: 25 * 3600, open: 5, high: 5, low: 5, close: 5 },
      { time: 100 * 3600, open: 5, high: 8, low: 5, close: 8 },
    ],
  );
  assert.deepEqual(aggregateTokenChartCandles([...hourly].reverse(), "4h"), []);
  assert.deepEqual(
    aggregateTokenChartCandles([{ time: 0, value: -1 }], "1h"),
    [],
  );
  assert.deepEqual(aggregateTokenChartCandles(hourly, "bad"), []);
  assert.deepEqual(aggregateTokenChartCandles(hourly, "__proto__"), []);
});

test("rolling observations preserve the inspected viewport anchor instead of refitting", () => {
  const before = points(10, 11, 12, 13, 14);
  const next = [...before.slice(1), { time: 5 * 3600, value: 15 }];
  assert.equal(tokenChartViewportShift(before, next), -1);
  const oldIndex = 3;
  const newIndex = oldIndex + tokenChartViewportShift(before, next);
  assert.equal(before[oldIndex].time, next[newIndex].time);
  assert.equal(
    tokenChartViewportShift(before, [...before, { time: 5 * 3600, value: 15 }]),
    0,
  );
  assert.equal(
    tokenChartViewportShift(before, [{ time: 9 * 3600, value: 19 }]),
    undefined,
  );
  assert.equal(tokenChartViewportShift([], next), undefined);
  assert.equal(tokenChartHour(101 * 3600), "101h");
});

test("a latest-following viewport stays populated through repeated window rolls", () => {
  let before = points(...Array.from({ length: 25 }, (_, index) => index + 1));
  let range = { from: -0.5, to: 26 };
  for (let hour = 25; hour < 100; hour++) {
    const next = [...before.slice(1), { time: hour * 3600, value: hour + 1 }];
    const nextRange = tokenChartViewportRange(before, next, range);
    assert.deepEqual(nextRange, { from: -0.5, to: 26 });
    assert.ok(nextRange.from < next.length - 1);
    assert.ok(nextRange.to >= next.length - 1);
    before = next;
    range = nextRange;
  }
});

test("following preserves a zoomed span and right padding, while a panned view retains its time anchor", () => {
  const before = points(...Array.from({ length: 25 }, (_, index) => index + 1));
  const next = [...before.slice(1), { time: 25 * 3600, value: 26 }];
  const zoomed = { from: 17, to: 26 };
  assert.deepEqual(tokenChartViewportRange(before, next, zoomed), zoomed);
  const appended = [...before, { time: 25 * 3600, value: 26 }];
  assert.deepEqual(tokenChartViewportRange(before, appended, zoomed), {
    from: 18,
    to: 27,
  });
  const panned = tokenChartViewportRange(before, next, { from: 4, to: 14 });
  assert.deepEqual(panned, { from: 3, to: 13 });
  assert.equal(before[4].time, next[panned.from].time);
  assert.deepEqual(
    tokenChartViewportRange(before, next, { from: -5, to: -0.5 }),
    { from: -0.5, to: 4 },
  );
  assert.equal(tokenChartViewportRange(before, next, null), undefined);
  assert.equal(
    tokenChartViewportRange(before, next, { from: Number.NaN, to: 5 }),
    undefined,
  );
});

test("price chart values reconcile with market caps and supported payment units without zero rounding", () => {
  for (const token of Tokens) {
    const cap = tokenMarketCapHistory(token);
    const price = tokenPriceHistory(token);
    const payment = tokenPriceHistory(token, "payment");
    assert.equal(price.length, cap.length);
    assert.equal(price.at(-1).value, token.marketCap / 1e9);
    assert.equal(
      payment.at(-1).value,
      price.at(-1).value / (token.chain === "bnb" ? 1 : 0.25),
    );
    assert.ok(
      10 ** -tokenChartPricePrecision(price.at(-1).value) < price.at(-1).value,
    );
  }
  assert.equal(tokenPriceHistory({ ...Tokens[0], id: "unknown" }), undefined);
  assert.equal(tokenPriceHistory(Tokens[0], "bad"), undefined);
});
