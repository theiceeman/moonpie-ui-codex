import assert from "node:assert/strict";
import { test } from "node:test";
import {
  indexedTokenChartData,
  indexedTokenChartValue,
  layoutTokenTradeMarkers,
  mergeTokenChartObservations,
  observedTokenChartData,
  sparseTestnetAreaPoints,
  tokenObservationBucket,
  tokenObservedTimeLabel,
} from "../lib/token-chart-observations.ts";

const minute = 1_800_000_000_000;
const obs = (time, value, id = String(time)) => ({
  id,
  createdAt: time,
  marketCap: value * 1e9,
  priceUsd: value,
});
const trade = (index, extra = {}) => ({
  id: `trade${index}`,
  tokenKey: "bnb:token",
  createdAt: minute + index * 1000,
  side: index % 2 ? "sell" : "buy",
  priceUsd: 1,
  account: "sample",
  avatarSrc: "avatar",
  quantity: "10",
  x: 100,
  y: 200,
  ...extra,
});
test("one-minute and five-minute candles aggregate actual trades and preserve empty buckets", () => {
  const source = [
    obs(minute, 1),
    obs(minute + 10_000, 2),
    obs(minute + 50_000, 0.5),
    obs(minute + 65_000, 1.5),
    obs(minute + 600_000, 3),
  ];
  const one = observedTokenChartData(source, "1m", "price");
  assert.equal(one.candles.length, 3);
  assert.deepEqual(one.candles[0], {
    time: minute / 1000,
    open: 1,
    high: 2,
    low: 0.5,
    close: 0.5,
  });
  assert.equal(one.candles[1].open, 0.5);
  assert.equal(observedTokenChartData(source, "5m", "price").candles.length, 2);
  assert.equal(tokenObservationBucket(minute + 50_000, "1m"), minute / 1000);
});
test("personal buys and sells survive public retention and stay token scoped", () => {
  const trades = Array.from({ length: 40 }, (_, index) => trade(index));
  const result = mergeTokenChartObservations(
    [],
    [...trades, trade(50, { tokenKey: "other" })],
    "bnb:token",
    1e9,
  );
  assert.equal(result.length, 40);
  assert.ok(
    result.every((point, index) => point.createdAt === trades[index].createdAt),
  );
});

test("indexed payment charts exclude USD-only observations and keep actual quote values", () => {
  const history = [
    obs(minute - 60_000, 90),
    { ...obs(minute, 2), paymentPrice: 4 },
    obs(minute + 10_000, 6),
    { ...obs(minute + 20_000, 12), paymentPrice: 5 },
    { ...obs(minute + 130_000, 18), paymentPrice: 9 },
  ];
  const result = indexedTokenChartData(history, "1m", "price", "payment");
  assert.deepEqual(
    result.points.map((point) => point.value),
    [4, 5, 9],
  );
  assert.deepEqual(
    result.candles.map(({ time, open, low, high, close }) => [
      time,
      open,
      low,
      high,
      close,
    ]),
    [
      [minute / 1000, 4, 4, 5, 5],
      [minute / 1000 + 120, 9, 9, 9, 9],
    ],
  );
});

test("indexed market cap charts use the opening mark and FDV instead of circulating valuation", () => {
  const history = [
    { ...obs(minute, 0.0000045), marketCapUsd: 0 },
    { ...obs(minute + 20_000, 0.000005), marketCapUsd: 50.31, fdvUsd: 5000 },
  ];
  const chart = indexedTokenChartData(
    history,
    "1h",
    "market-cap",
    "usd",
    "1000000000",
  );
  assert.deepEqual(
    chart.points.map((point) => point.value),
    [4500, 5000],
  );
  assert.equal(chart.candles[0].open, 4500);
  assert.equal(chart.candles[0].close, 5000);
  assert.deepEqual(sparseTestnetAreaPoints(chart), chart.points);
  assert.equal(
    indexedTokenChartValue(history[0], "market-cap", "usd"),
    undefined,
  );
  assert.equal(indexedTokenChartValue(history[1], "market-cap", "usd"), 5000);
});

test("testnet area fallback retains exact observed seconds and requires two distinct timestamps", () => {
  const close = minute + 20_900;
  const current = [obs(minute, 1), obs(close - 400, 2), obs(close, 3)];
  const data = indexedTokenChartData(current, "1h", "price", "usd");
  assert.deepEqual(sparseTestnetAreaPoints(data), [
    { time: minute / 1000, value: 1 },
    { time: Math.floor(close / 1000), value: 3 },
  ]);
  const oneSecond = indexedTokenChartData(
    current.slice(1),
    "1h",
    "price",
    "usd",
  );
  assert.equal(sparseTestnetAreaPoints(oneSecond), undefined);
});

test("Testnet monthly bars use UTC calendar boundaries and show the month on the axis", () => {
  const november = Date.UTC(2026, 10, 1);
  const december = Date.UTC(2026, 11, 1);
  const data = indexedTokenChartData(
    [obs(november + 1, 1), obs(december - 1, 2), obs(december, 3)],
    "1M",
    "price",
    "usd",
  );

  assert.deepEqual(
    data.candles.map((point) => [point.time, point.open, point.close]),
    [
      [november / 1000, 1, 2],
      [december / 1000, 3, 3],
    ],
  );
  assert.deepEqual(
    data.candles.map(({ time }) =>
      tokenObservedTimeLabel(time, false, "en", true),
    ),
    ["Nov 26", "Dec 26"],
  );
});

test("zoom-collapsed trades stack with accessible overflow while separated trades retain their own coordinates", () => {
  const trades = Array.from({ length: 25 }, (_, index) => trade(index));
  const stacked = layoutTokenTradeMarkers(trades, 400, 300);
  assert.equal(stacked.markers.length + stacked.overflow[0].trades.length, 25);
  assert.equal(
    new Set(stacked.markers.map((marker) => marker.y)).size,
    stacked.markers.length,
  );
  const separated = layoutTokenTradeMarkers(
    trades.slice(0, 3).map((item, index) => ({ ...item, x: 40 + index * 100 })),
    400,
    300,
  );
  assert.equal(separated.markers.length, 3);
  assert.equal(separated.overflow.length, 0);
  assert.deepEqual(
    separated.markers.map((marker) => marker.x),
    [40, 140, 240],
  );
});
