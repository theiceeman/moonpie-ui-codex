import assert from "node:assert/strict";
import { test } from "node:test";
import {
  layoutTokenTradeMarkers,
  mergeTokenChartObservations,
  observedTokenChartData,
  tokenObservationBucket,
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
