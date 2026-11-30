import type { Token } from "../constants/types.ts";
import { sampleTokenMovement } from "../features/explore/token-history-demo.ts";
import { demoTokenDetails } from "./token-detail-data.ts";
import { englishTimeLabel, type TimeLabelTranslator } from "./trade-time.ts";

export const TOKEN_CHART_INTERVALS = [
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
] as const;
export type TokenChartInterval = (typeof TOKEN_CHART_INTERVALS)[number];
export type TokenChartPoint = Readonly<{ time: number; value: number }>;
export type TokenChartCandle = Readonly<{
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
}>;

const secondsPerHour = 3600;
const maxTimestampSeconds = 8_640_000_000_000;
const intervalSeconds: Record<Exclude<TokenChartInterval, "1M">, number> = {
  "1m": 60,
  "3m": 180,
  "5m": 300,
  "15m": 900,
  "30m": 1800,
  "45m": 2700,
  "1h": 3600,
  "2h": 7200,
  "4h": 14400,
  "6h": 21600,
  "12h": 43200,
  "1d": 86400,
  "3d": 259200,
  "4d": 345600,
  "1w": 604800,
};

/** Sample hour indexes are not calendar timestamps or a live price feed. */
export function tokenMarketCapHistory(
  token: Pick<Token, "id" | "chain" | "marketPreview" | "marketCap">,
): readonly TokenChartPoint[] | undefined {
  if (!Number.isFinite(token.marketCap) || token.marketCap <= 0) return;
  const movement = sampleTokenMovement(token);
  const latest = movement?.at(-1)?.movement;
  if (!movement || !latest || latest <= 0) return;
  const projected = token.marketPreview !== undefined;
  if (
    projected &&
    Math.abs(latest - token.marketCap) > Math.max(0.01, token.marketCap * 1e-9)
  )
    return;
  const points: TokenChartPoint[] = [];
  for (const point of movement) {
    const time = point.step * secondsPerHour;
    const value = projected
      ? point.movement
      : (point.movement / latest) * token.marketCap;
    if (
      !Number.isSafeInteger(time) ||
      time > maxTimestampSeconds ||
      !Number.isFinite(value) ||
      value <= 0
    )
      return;
    points.push(Object.freeze({ time, value }));
  }
  return Object.freeze(points);
}

/** Price uses only the explicit demo supply; unknown/live supply stays unavailable. */
export function tokenPriceHistory(
  token: Token,
  unit: "usd" | "payment" = "usd",
): readonly TokenChartPoint[] | undefined {
  if (unit !== "usd" && unit !== "payment") return;
  const details = demoTokenDetails(token);
  if (!details?.priceUsdExact) return;
  const history = tokenMarketCapHistory(token);
  if (!history) return;
  const supply =
    Number(details.totalSupply) *
    (unit === "payment" ? Number(details.paymentUsdExact) : 1);
  return Object.freeze(
    history.map((point) =>
      Object.freeze({
        time: point.time,
        value: point.value / supply,
      }),
    ),
  );
}

export function tokenChartPricePrecision(value: number | undefined): number {
  return value && Number.isFinite(value) && value > 0
    ? Math.max(2, Math.min(18, 4 - Math.floor(Math.log10(value))))
    : 2;
}

/** Demo close observations carry into the next open; this is not verified OHLC. */
export function aggregateTokenChartCandles(
  points: readonly TokenChartPoint[],
  interval: TokenChartInterval,
): readonly TokenChartCandle[] {
  if (interval !== "1M" && !Object.hasOwn(intervalSeconds, interval)) return [];
  const candles: TokenChartCandle[] = [];
  let current: TokenChartCandle | undefined;
  let bucket = -1;
  let previousTime = -1;
  for (const point of points) {
    if (
      !Number.isSafeInteger(point.time) ||
      point.time < 0 ||
      point.time > maxTimestampSeconds ||
      point.time <= previousTime ||
      !Number.isFinite(point.value) ||
      point.value <= 0
    )
      return [];
    previousTime = point.time;
    // Calendar months vary in length. Relative demo time uses the UTC epoch
    // only as its bucketing origin; this does not create calendar/live data.
    let nextBucket: number;
    if (interval === "1M") {
      const date = new Date(point.time * 1000);
      nextBucket = date.getUTCFullYear() * 12 + date.getUTCMonth();
    } else nextBucket = Math.floor(point.time / intervalSeconds[interval]);
    if (!current || nextBucket !== bucket) {
      const open = current?.close ?? point.value;
      if (current) candles.push(Object.freeze(current));
      bucket = nextBucket;
      current = {
        time: point.time,
        open,
        high: Math.max(open, point.value),
        low: Math.min(open, point.value),
        close: point.value,
      };
    } else {
      current = {
        ...current,
        high: Math.max(current.high, point.value),
        low: Math.min(current.low, point.value),
        close: point.value,
      };
    }
  }
  if (current) candles.push(Object.freeze(current));
  return Object.freeze(candles);
}

/** Keep a retained observation in the same viewport position as a window rolls. */
export function tokenChartViewportShift(
  previous: readonly { time: number }[],
  next: readonly { time: number }[],
): number | undefined {
  if (!previous.length || !next.length) return;
  const nextIndexes = new Map(next.map((point, index) => [point.time, index]));
  for (let index = 0; index < previous.length; index++) {
    const nextIndex = nextIndexes.get(previous[index].time);
    if (nextIndex !== undefined) return nextIndex - index;
  }
}

/** Follow the newest bar only while it is visible; retain zoom and right padding. */
export function tokenChartViewportRange(
  previous: readonly { time: number }[],
  next: readonly { time: number }[],
  range: Readonly<{ from: number; to: number }> | null,
): Readonly<{ from: number; to: number }> | undefined {
  const shift = tokenChartViewportShift(previous, next);
  if (
    shift === undefined ||
    !range ||
    !Number.isFinite(range.from) ||
    !Number.isFinite(range.to) ||
    range.to <= range.from
  )
    return;
  const span = range.to - range.from;
  if (range.to >= previous.length - 1) {
    const rightOffset = range.to - (previous.length - 1);
    const to = next.length - 1 + rightOffset;
    return { from: to - span, to };
  }
  const from = range.from + shift;
  const to = range.to + shift;
  // A bounded source may have discarded every bar the user was inspecting.
  // Keep their zoom and show the nearest retained observations instead of blank space.
  if (to < 0) return { from: -0.5, to: span - 0.5 };
  return { from, to };
}

export function tokenChartHour(
  time: number,
  t: TimeLabelTranslator = englishTimeLabel,
): string {
  const hours = Math.floor(time / secondsPerHour);
  const minutes = Math.floor((time % secondsPerHour) / 60);
  return minutes
    ? `${hours}:${String(minutes).padStart(2, "0")}`
    : t("{hours}h", { hours });
}

export function tokenChartTimeLabel(
  time: number,
  t: TimeLabelTranslator = englishTimeLabel,
): string {
  const minutes = Math.floor((time % secondsPerHour) / 60);
  const hours = Math.floor(time / secondsPerHour);
  return minutes
    ? t("{hours}h {minutes}m", { hours, minutes })
    : t("Hour {hours}", { hours });
}
