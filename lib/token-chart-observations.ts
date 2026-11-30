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
}>;

export type TokenChartTrade = Readonly<{
  id: string;
  tokenKey: string;
  createdAt: number;
  side: "buy" | "sell";
  priceUsd: number;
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
): Readonly<{
  points: readonly TokenChartPoint[];
  candles: readonly TokenChartCandle[];
}> {
  const points: TokenChartPoint[] = [];
  const candles: TokenChartCandle[] = [];
  let current: TokenChartCandle | undefined;
  let previousTime = -1;
  for (const observation of observations) {
    const bucket = tokenObservationBucket(observation.createdAt, interval);
    const value =
      metric === "market-cap"
        ? observation.marketCap
        : observation.priceUsd / paymentUsd;
    if (
      bucket === undefined ||
      observation.createdAt < previousTime ||
      !Number.isFinite(value) ||
      value <= 0
    )
      return Object.freeze({
        points: Object.freeze([]),
        candles: Object.freeze([]),
      });
    previousTime = observation.createdAt;
    points.push(Object.freeze({ time: observation.createdAt / 1000, value }));
    if (!current || current.time !== bucket) {
      const open = current?.close ?? value;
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
  { clock: Intl.DateTimeFormat; dateTime: Intl.DateTimeFormat }
>();

export function tokenObservedTimeLabel(
  time: number,
  detailed = false,
  locale: Locale = "en",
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
    };
    timeFormatters.set(locale, formatters);
  }
  return (detailed ? formatters.dateTime : formatters.clock).format(
    new Date(time * 1000),
  );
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
