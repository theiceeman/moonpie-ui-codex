import type { Locale } from "./i18n/locale.ts";
import type {
  TokenChartCandle,
  TokenChartInterval,
  TokenChartPoint,
} from "./token-chart-data.ts";

/** Numeric chart projections only. Exact settlement amounts remain in the ledger. */
export type TokenChartObservation = Readonly<{
  id: string;
  createdAt: number;
  marketCap: number;
  priceUsd: number;
  paymentUsd?: number;
}>;

export type TokenChartTrade = Readonly<{
  id: string;
  tokenKey: string;
  createdAt: number;
  side: "buy" | "sell";
  priceUsd: number;
  paymentUsd?: number;
  avatarSrc: string;
  account: string;
  quantity: string;
}>;

const seconds: Record<Exclude<TokenChartInterval, "1M">, number> = {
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
const maximumTime = 8_640_000_000_000_000;

export function tokenObservationBucket(
  createdAt: number,
  interval: TokenChartInterval,
): number | undefined {
  if (
    !Number.isSafeInteger(createdAt) ||
    createdAt < 0 ||
    createdAt > maximumTime
  )
    return;
  if (interval === "1M") {
    const date = new Date(createdAt);
    date.setUTCDate(1);
    date.setUTCHours(0, 0, 0, 0);
    return date.getTime() / 1000;
  }
  if (!Object.hasOwn(seconds, interval)) return;
  return Math.floor(createdAt / (seconds[interval] * 1000)) * seconds[interval];
}

/** Keep every confirmed private receipt when the bounded public feed rolls. */
export function mergeTokenChartObservations(
  observations: readonly TokenChartObservation[],
  trades: readonly TokenChartTrade[],
  tokenKey: string,
  totalSupply: number,
): readonly TokenChartObservation[] {
  const retained = new Map<string, TokenChartObservation>();
  for (const observation of observations) {
    if (
      !observation.id ||
      !Number.isSafeInteger(observation.createdAt) ||
      observation.createdAt < 0 ||
      observation.createdAt > maximumTime ||
      !Number.isFinite(observation.marketCap) ||
      observation.marketCap <= 0 ||
      !Number.isFinite(observation.priceUsd) ||
      observation.priceUsd <= 0
    )
      continue;
    if (!retained.has(observation.id))
      retained.set(observation.id, observation);
  }
  if (Number.isFinite(totalSupply) && totalSupply > 0) {
    for (const trade of trades) {
      if (
        trade.tokenKey !== tokenKey ||
        !trade.id ||
        (trade.side !== "buy" && trade.side !== "sell") ||
        !Number.isSafeInteger(trade.createdAt) ||
        trade.createdAt < 0 ||
        trade.createdAt > maximumTime ||
        !Number.isFinite(trade.priceUsd) ||
        trade.priceUsd <= 0 ||
        !Number.isFinite(trade.priceUsd * totalSupply)
      )
        continue;
      if (!retained.has(trade.id))
        retained.set(
          trade.id,
          Object.freeze({
            id: trade.id,
            createdAt: trade.createdAt,
            priceUsd: trade.priceUsd,
            marketCap: trade.priceUsd * totalSupply,
          }),
        );
    }
  }
  // Stable ordering preserves actual event order when two settlements share a ms.
  return Object.freeze(
    [...retained.values()].sort((a, b) => a.createdAt - b.createdAt),
  );
}

/** Aggregate actual millisecond observations before reducing SDK times to seconds. */
export function observedTokenChartData(
  observations: readonly TokenChartObservation[],
  interval: TokenChartInterval,
  metric: "price" | "market-cap",
  paymentUsd = 1,
): ObservedChartData {
  return aggregateObservations(
    observations.map((observation) => ({
      createdAt: observation.createdAt,
      value:
        metric === "market-cap"
          ? observation.marketCap
          : observation.priceUsd / paymentUsd,
    })),
    interval,
    metric,
    true,
  );
}

type ChartMetric = "price" | "market-cap";
type PriceUnit = "usd" | "payment";
type ObservedChartData = Readonly<{
  points: readonly TokenChartPoint[];
  candles: readonly TokenChartCandle[];
}>;

export function tokenSupplyValuation(
  priceUsd: number | undefined,
  totalSupply: string | number | undefined,
) {
  const supply = Number(totalSupply);
  if (
    priceUsd === undefined ||
    !Number.isFinite(priceUsd) ||
    priceUsd <= 0 ||
    !Number.isFinite(supply) ||
    supply <= 0
  )
    return;
  const valuation = priceUsd * supply;
  return Number.isFinite(valuation) ? valuation : undefined;
}

export type IndexedTokenChartObservation = Readonly<{
  id: string;
  createdAt: number;
  priceUsd: number;
  paymentPrice?: number;
  fdvUsd?: number;
}>;

export function indexedTokenChartValue(
  point: IndexedTokenChartObservation,
  metric: ChartMetric,
  unit: PriceUnit,
  valuationSupply?: string,
): number | undefined {
  const value =
    metric === "market-cap"
      ? (point.fdvUsd ?? tokenSupplyValuation(point.priceUsd, valuationSupply))
      : unit === "payment"
        ? point.paymentPrice
        : point.priceUsd;
  return value !== undefined && Number.isFinite(value) && value > 0
    ? value
    : undefined;
}

export function indexedTokenChartData(
  history: readonly IndexedTokenChartObservation[],
  interval: TokenChartInterval,
  metric: ChartMetric,
  unit: PriceUnit,
  valuationSupply?: string,
): ObservedChartData {
  const values = new Map<number, { createdAt: number; value: number }>();
  for (const point of history) {
    const { createdAt } = point;
    const value = indexedTokenChartValue(point, metric, unit, valuationSupply);
    if (
      value !== undefined &&
      tokenObservationBucket(createdAt, interval) !== undefined
    ) {
      values.set(createdAt, { createdAt, value });
    }
  }
  return aggregateObservations(
    [...values.values()].sort((a, b) => a.createdAt - b.createdAt),
    interval,
    metric,
    false,
  );
}

/** Keep real observation times visible in an area chart with one interval of data. */
export function sparseTestnetAreaPoints({
  points,
  candles,
}: ObservedChartData): readonly TokenChartPoint[] | undefined {
  if (candles.length !== 1 || points.length < 2) return;
  const bySecond = new Map<number, TokenChartPoint>();
  for (const point of points) {
    const time = Math.floor(point.time);
    bySecond.set(time, { time, value: point.value });
  }
  if (bySecond.size > 1) return [...bySecond.values()];
}

function aggregateObservations(
  observations: readonly { createdAt: number; value: number }[],
  interval: TokenChartInterval,
  metric: ChartMetric,
  carryPreviousClose: boolean,
): ObservedChartData {
  const points: TokenChartPoint[] = [];
  const candles: TokenChartCandle[] = [];
  let current: TokenChartCandle | undefined;
  let previousTime = -1;
  for (const { createdAt, value } of observations) {
    const bucket = tokenObservationBucket(createdAt, interval);
    if (
      bucket === undefined ||
      createdAt < previousTime ||
      !Number.isFinite(value) ||
      (metric === "market-cap" ? value < 0 : value <= 0)
    )
      return Object.freeze({
        points: Object.freeze([]),
        candles: Object.freeze([]),
      });
    previousTime = createdAt;
    points.push(Object.freeze({ time: createdAt / 1000, value }));
    if (!current || current.time !== bucket) {
      const open = carryPreviousClose ? (current?.close ?? value) : value;
      if (current) candles.push(Object.freeze(current));
      current = {
        time: bucket,
        open,
        high: Math.max(open, value),
        low: Math.min(open, value),
        close: value,
      };
    } else {
      current = {
        ...current,
        high: Math.max(current.high, value),
        low: Math.min(current.low, value),
        close: value,
      };
    }
  }
  if (current) candles.push(Object.freeze(current));
  return Object.freeze({
    points: Object.freeze(points),
    candles: Object.freeze(candles),
  });
}

const timeFormatters = new Map<
  Locale,
  {
    clock: Intl.DateTimeFormat;
    dateTime: Intl.DateTimeFormat;
    month: Intl.DateTimeFormat;
  }
>();

export function tokenObservedTimeLabel(
  time: number,
  detailed = false,
  locale: Locale = "en",
  calendarMonth = false,
): string {
  let formatters = timeFormatters.get(locale);
  if (!formatters) {
    formatters = {
      clock: new Intl.DateTimeFormat(locale, {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      }),
      dateTime: new Intl.DateTimeFormat(locale, {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }),
      month: new Intl.DateTimeFormat(locale, {
        month: "short",
        year: "2-digit",
        timeZone: "UTC",
      }),
    };
    timeFormatters.set(locale, formatters);
  }
  const formatter = calendarMonth
    ? formatters.month
    : detailed
      ? formatters.dateTime
      : formatters.clock;
  return formatter.format(new Date(time * 1000));
}

export type ProjectedTokenTrade = TokenChartTrade & { x: number; y: number };
export type TokenTradeMarkerOverflow = Readonly<{
  id: string;
  x: number;
  y: number;
  trades: readonly TokenChartTrade[];
}>;

/** Recompute only for data/viewport changes, never for ordinary crosshair movement. */
export function layoutTokenTradeMarkers(
  projected: readonly ProjectedTokenTrade[],
  width: number,
  height: number,
): Readonly<{
  markers: readonly ProjectedTokenTrade[];
  overflow: readonly TokenTradeMarkerOverflow[];
}> {
  const markers: ProjectedTokenTrade[] = [];
  const overflow: TokenTradeMarkerOverflow[] = [];
  if (width <= 0 || height < 44) return { markers, overflow };
  const visible = projected
    .filter(
      (trade) =>
        Number.isFinite(trade.x) &&
        Number.isFinite(trade.y) &&
        trade.x >= 0 &&
        trade.x <= width &&
        trade.y >= 0 &&
        trade.y <= height,
    )
    .sort((a, b) => a.x - b.x || a.createdAt - b.createdAt);
  const groups: ProjectedTokenTrade[][] = [];
  for (const trade of visible) {
    const last = groups.at(-1);
    if (last && trade.x - last[0].x < 36) last.push(trade);
    else groups.push([trade]);
  }
  const spacing = 34;
  const capacity = Math.max(1, Math.floor((height - 44) / spacing) + 1);
  for (const group of groups) {
    group.sort((a, b) => a.createdAt - b.createdAt);
    const count = Math.min(group.length, capacity);
    const hiddenCount =
      group.length > capacity ? group.length - capacity + 1 : 0;
    const shown = hiddenCount ? group.slice(hiddenCount) : group;
    const x = Math.max(22, Math.min(width - 22, group[0].x));
    const desiredBottom = Math.max(...group.map((trade) => trade.y));
    const bottom = Math.max(
      22 + (count - 1) * spacing,
      Math.min(height - 22, desiredBottom),
    );
    let slot = 0;
    if (hiddenCount) {
      overflow.push({
        id: group[0].id,
        x,
        y: bottom,
        trades: Object.freeze(group.slice(0, hiddenCount)),
      });
      slot++;
    }
    for (const trade of shown) {
      markers.push({ ...trade, x, y: bottom - slot * spacing });
      slot++;
    }
  }
  return { markers, overflow };
}
