"use client";

import { Popover } from "@base-ui/react/popover";
import { AltArrowDown } from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import { Star } from "@solar-icons/react-perf/category/like/BoldDuotone";
import { Tuning2 } from "@solar-icons/react-perf/category/settings/BoldDuotone";
import type {
  AreaData,
  CandlestickData,
  IChartApi,
  ISeriesApi,
  MouseEventParams,
  Time,
  UTCTimestamp,
} from "lightweight-charts";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import ImageComponent from "@/components/image-component";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InfoModal } from "@/components/ui/info-modal";
import { LoadingRegion } from "@/components/ui/page-loading";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { SlidingSegment } from "@/components/ui/sliding-segment";
import { TokenPrice } from "@/components/ui/token-price";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useWallet } from "@/features/wallet/wallet-provider";
import { useMediaQuery } from "@/hooks/use-media-query";
import { accountDisplay } from "@/lib/account-display";
import { generateWalletAvatar } from "@/lib/generate-avatar";
import { formatTokenQuantity } from "@/lib/token-amount-format";
import { TOKEN_CHAINS, tokenChainKey } from "@/lib/token-chains";
import {
  aggregateTokenChartCandles,
  TOKEN_CHART_INTERVALS,
  type TokenChartInterval,
  tokenChartHour,
  tokenChartPricePrecision,
  tokenChartTimeLabel,
  tokenChartViewportRange,
  tokenMarketCapHistory,
  tokenPriceHistory,
} from "@/lib/token-chart-data";
import {
  type IndexedTokenChartObservation,
  indexedTokenChartData,
  indexedTokenChartValue,
  layoutTokenTradeMarkers,
  mergeTokenChartObservations,
  observedTokenChartData,
  sparseTestnetAreaPoints,
  type TokenChartTrade,
  type TokenTradeMarkerOverflow,
  tokenObservationBucket,
  tokenObservedTimeLabel,
} from "@/lib/token-chart-observations";
import { tokenDetailPresentation } from "@/lib/token-detail-presentation";
import { formatTokenPrice } from "@/lib/token-price-format";
import { subscribeChartInspectionExit } from "./token-chart-inspection";
import {
  DEFAULT_TOKEN_CHART_SHORTCUTS,
  MAX_TOKEN_CHART_SHORTCUTS,
  parseTokenChartShortcuts,
  serializeTokenChartShortcuts,
  TOKEN_CHART_SHORTCUTS_STORAGE_KEY,
  toggleTokenChartShortcut,
} from "./token-chart-interval-preferences";
import { TokenChartLoading } from "./token-chart-loading";
import { useTokenData } from "./token-data-provider";
import styles from "./token-market-chart.module.css";

const emptyIndexedHistory: readonly IndexedTokenChartObservation[] = [];

const subscribeHydration = () => () => {};
const hydratedClient = () => true;
const hydratedServer = () => false;

const intervalGroups = [
  {
    label: "Minutes",
    values: TOKEN_CHART_INTERVALS.filter((item) => item.endsWith("m")),
  },
  {
    label: "Hours",
    values: TOKEN_CHART_INTERVALS.filter((item) => item.endsWith("h")),
  },
  {
    label: "Days",
    values: TOKEN_CHART_INTERVALS.filter(
      (item) => item.endsWith("d") || item.endsWith("w"),
    ),
  },
  {
    label: "Months",
    values: TOKEN_CHART_INTERVALS.filter((item) => item.endsWith("M")),
  },
] as const;

function intervalLabel(
  value: TokenChartInterval,
  tr: ReturnType<typeof useLocale>["t"],
) {
  const count = Number.parseInt(value, 10);
  if (value.endsWith("m"))
    return count === 1 ? tr("1 minute") : tr("{count} minutes", { count });
  if (value.endsWith("h"))
    return count === 1 ? tr("1 hour") : tr("{count} hours", { count });
  if (value.endsWith("M"))
    return count === 1 ? tr("1 month") : tr("{count} months", { count });
  if (value.endsWith("w"))
    return count === 1 ? tr("1 week") : tr("{count} weeks", { count });
  return count === 1 ? tr("1 day") : tr("{count} days", { count });
}

type ChartPoint = AreaData<Time> | CandlestickData<Time>;
export type TokenChartMetric = "price" | "market-cap";
type ChartRuntime = {
  chart: IChartApi;
  area: ISeriesApi<"Area">;
  candles: ISeriesApi<"Candlestick">;
  key?: string;
  points: readonly ChartPoint[];
  applyTheme: () => void;
  configure: (logarithmic: boolean, crosshair: boolean) => void;
};

type PositionedPurchase = TokenChartTrade & { x: number; y: number };

const axisMoney = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 2,
});

/** Resolve the existing CSS colors to sRGB; the canvas library cannot parse oklch. */
function chartPalette(host: HTMLElement) {
  const computed = getComputedStyle(host);
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  const color = (property: string, fallback: string, alpha = 1) => {
    if (!context) return fallback;
    context.clearRect(0, 0, 1, 1);
    context.fillStyle = fallback;
    context.fillStyle = computed.getPropertyValue(property).trim() || fallback;
    context.fillRect(0, 0, 1, 1);
    const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
    return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
  };
  return {
    background: color("--card", "#171616"),
    text: color("--muted-foreground", "#aaaaaa"),
    border: color("--border", "#292828"),
    grid: color("--border", "#292828", 0.55),
    primary: color("--primary", "#ffd43b"),
    fill: color("--primary", "#ffd43b", 0.16),
    transparent: color("--primary", "#ffd43b", 0),
    success: color("--success-text", "#4ab284"),
    loss: color("--loss-text", "#e75b5b"),
    font: computed.fontFamily,
  };
}

function samePoint(first: ChartPoint, second: ChartPoint) {
  if (first.time !== second.time) return false;
  if ("value" in first && "value" in second)
    return first.value === second.value;
  return (
    "close" in first &&
    "close" in second &&
    first.open === second.open &&
    first.high === second.high &&
    first.low === second.low &&
    first.close === second.close
  );
}

function ChartIntervalControl({
  interval,
  shortcuts,
  onIntervalChange,
  onShortcutChange,
  nested = false,
}: {
  interval: TokenChartInterval;
  shortcuts: readonly TokenChartInterval[];
  onIntervalChange: (value: TokenChartInterval) => void;
  onShortcutChange: (value: TokenChartInterval, checked: boolean) => void;
  nested?: boolean;
}) {
  const { t: tr } = useLocale();

  const animation = useOptionalAnimationPreferences();
  const [intervalMenuOpen, setIntervalMenuOpen] = useState(false);
  const intervalMenu = useRef<HTMLDivElement>(null);
  return (
    <div className={styles.timeControl}>
      {shortcuts.length > 0 && (
        <SlidingSegment
          label={tr("Chart interval")}
          onValueChange={onIntervalChange}
          optionClassName={styles.interval}
          options={shortcuts.map((item) => ({
            value: item,
            label: item,
          }))}
          value={interval}
        />
      )}
      <Popover.Root onOpenChange={setIntervalMenuOpen} open={intervalMenuOpen}>
        <Popover.Trigger
          render={
            <Button
              aria-label={tr("Choose chart interval, current {value0}", {
                value0: intervalLabel(interval, tr),
              })}
              className={styles.intervalEndcap}
              data-active={!shortcuts.includes(interval) || undefined}
              size="sm"
              variant="ghost"
            />
          }
        >
          {!shortcuts.includes(interval) && <span>{interval}</span>}
          <AltArrowDown aria-hidden="true" size={18} />
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Positioner
            align="end"
            className={`${styles.intervalPositioner} ${nested ? styles.nestedPositioner : ""}`}
            collisionPadding={12}
            sideOffset={6}
          >
            <Popover.Popup
              className={styles.intervalMenu}
              data-motion-disabled={
                !(animation?.allowed("entrances") ?? true) || undefined
              }
              initialFocus={() =>
                intervalMenu.current?.querySelector<HTMLElement>(
                  '[data-current="true"]',
                ) ?? true
              }
              ref={intervalMenu}
            >
              <Popover.Title className="sr-only">
                {tr("Chart intervals")}
              </Popover.Title>
              <Popover.Description className="sr-only">
                {tr(
                  "Select an interval to change the chart. Stars pin up to three intervals.",
                )}
              </Popover.Description>
              <div className={styles.intervalChoices} data-lenis-prevent="">
                {intervalGroups.map((group) => (
                  <fieldset className={styles.intervalGroup} key={group.label}>
                    <legend>{tr(group.label)}</legend>
                    {group.values.map((item) => (
                      <div className={styles.intervalRow} key={item}>
                        <Button
                          aria-pressed={interval === item}
                          className={styles.intervalChoice}
                          data-current={interval === item ? "true" : undefined}
                          onClick={() => {
                            onIntervalChange(item);
                            setIntervalMenuOpen(false);
                          }}
                          size="sm"
                          variant="ghost"
                        >
                          {intervalLabel(item, tr)}
                        </Button>
                        <Button
                          aria-label={tr(
                            shortcuts.includes(item)
                              ? "Unpin {interval}"
                              : "Pin {interval}",
                            { interval: intervalLabel(item, tr) },
                          )}
                          aria-pressed={shortcuts.includes(item)}
                          className={styles.pinInterval}
                          disabled={
                            shortcuts.length >= MAX_TOKEN_CHART_SHORTCUTS &&
                            !shortcuts.includes(item)
                          }
                          onClick={() =>
                            onShortcutChange(item, !shortcuts.includes(item))
                          }
                          size="icon"
                          variant="ghost"
                        >
                          <Star aria-hidden="true" size={17} />
                        </Button>
                      </div>
                    ))}
                  </fieldset>
                ))}
              </div>
              <p className={styles.intervalHint}>
                {shortcuts.length}/{MAX_TOKEN_CHART_SHORTCUTS}{" "}
                {tr("pinned intervals · Star to pin")}
              </p>
            </Popover.Popup>
          </Popover.Positioner>
        </Popover.Portal>
      </Popover.Root>
    </div>
  );
}

/** TradingView Lightweight Charts™. Copyright (с) 2025 TradingView, Inc. https://www.tradingview.com/ */
export function TokenMarketChart({
  token,
  metric: controlledMetric,
  onMetricChange,
}: {
  token: Token;
  metric?: TokenChartMetric;
  onMetricChange?: (metric: TokenChartMetric) => void;
}) {
  const { t: tr, locale } = useLocale();

  const market = useMarketDemo();
  const demo = useLaunchpadDemo();
  const wallet = useWallet();
  const real = useTokenData();
  const tokenKey = tokenChainKey(token);
  const isTestnet = Boolean(token.testnet);
  const detail = real.data;
  const realHistory =
    detail?.history.status === "ready"
      ? detail.history.data
      : token.testnet?.history?.status === "ready"
        ? (token.testnet.history.data ?? emptyIndexedHistory)
        : emptyIndexedHistory;
  const personalTrades = useMemo<
    readonly (TokenChartTrade & {
      indexedPoint?: IndexedTokenChartObservation;
    })[]
  >(() => {
    if (isTestnet) {
      const account = wallet.address;
      if (!account || detail?.trades.status !== "ready" || !realHistory.length)
        return [];
      const prices = new Map(
        realHistory.map((point) => [point.createdAt, point]),
      );
      const avatarSrc = generateWalletAvatar(account);
      return detail.trades.data.flatMap((trade) => {
        const indexedPoint = prices.get(trade.createdAt);
        if (
          !indexedPoint ||
          trade.actorAddress.toLowerCase() !== account.toLowerCase()
        )
          return [];
        return [
          {
            id: trade.id,
            tokenKey,
            createdAt: trade.createdAt,
            side: trade.side,
            priceUsd: indexedPoint.priceUsd,
            avatarSrc,
            account,
            quantity: trade.tokenAmount,
            indexedPoint,
          },
        ];
      });
    }
    if (wallet.address || !demo.preview || !demo.account) return [];
    return market.personalTrades.filter(
      (trade) =>
        trade.tokenKey === tokenKey &&
        trade.account.toLowerCase() === demo.account?.toLowerCase(),
    );
  }, [
    isTestnet,
    wallet.address,
    detail,
    realHistory,
    tokenKey,
    demo.preview,
    demo.account,
    market.personalTrades,
  ]);
  const headingId = useId();
  const mobile = useMediaQuery("(max-width: 767px)");
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    hydratedClient,
    hydratedServer,
  );
  const [mobileSettingsOpen, setMobileSettingsOpen] = useState(false);
  const animation = useOptionalAnimationPreferences();
  const cursorMotion = animation?.allowed("updates") ?? true;
  const cursorMotionRef = useRef(cursorMotion);
  const hostRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const cursorVerticalRef = useRef<HTMLSpanElement>(null);
  const cursorHorizontalRef = useRef<HTMLSpanElement>(null);
  const cursorPointRef = useRef<HTMLSpanElement>(null);
  const cursorTimeRef = useRef<HTMLSpanElement>(null);
  const hideCursorRef = useRef<() => void>(() => {});
  const hoveredObservation = useRef<number | undefined>(undefined);
  const runtime = useRef<ChartRuntime | null>(null);
  const activeLocale = useRef(locale);
  const activeTranslation = useRef(tr);
  const activeMetric = useRef<"price" | "market-cap">("price");
  const activeUnit = useRef<"usd" | "payment">("usd");
  const activeType = useRef<"area" | "candles">("area");
  const activeCalendarMonths = useRef(false);
  const rising = useRef(true);
  const redrawPurchases = useRef<() => void>(() => {});
  const purchaseCount = useRef(personalTrades.length);
  const [interval, setInterval] = useState<TokenChartInterval>("1h");
  const [shortcuts, setShortcuts] = useState<readonly TokenChartInterval[]>(
    DEFAULT_TOKEN_CHART_SHORTCUTS,
  );
  const [localMetric, setLocalMetric] = useState<TokenChartMetric>("price");
  const metric = controlledMetric ?? localMetric;
  const changeMetric = (value: TokenChartMetric) => {
    if (controlledMetric === undefined) setLocalMetric(value);
    onMetricChange?.(value);
  };
  const [preferredPriceUnit, setPriceUnit] = useState<"usd" | "payment">("usd");
  const [chartType, setChartType] = useState<"area" | "candles">("area");
  const [crosshair, setCrosshair] = useState(true);
  const [logarithmic, setLogarithmic] = useState(false);
  const [markers, setMarkers] = useState<readonly PositionedPurchase[]>([]);
  const [markerOverflow, setMarkerOverflow] = useState<
    readonly TokenTradeMarkerOverflow[]
  >([]);
  const [engine, setEngine] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const [hover, setHover] = useState<{ hour: string; value: number }>();
  const details = tokenDetailPresentation(token);
  const valuationSupply = detail?.totalSupply;
  const paymentUsdExact = details?.paymentUsdExact;
  const paymentSymbol = token.testnet
    ? (real.data?.paymentSymbol ?? token.testnet.paymentSymbol ?? "")
    : details
      ? TOKEN_CHAINS[details.chain].paymentSymbol
      : "";
  const paymentAvailable = Boolean(
    paymentSymbol &&
      paymentSymbol !== "—" &&
      (!isTestnet ||
        realHistory.some(
          (point) =>
            indexedTokenChartValue(point, "price", "payment") !== undefined,
        )),
  );
  const priceUnit = paymentAvailable ? preferredPriceUnit : "usd";
  const legacyHistory = useMemo(
    () =>
      metric === "price"
        ? tokenPriceHistory(token, priceUnit)
        : tokenMarketCapHistory(token),
    [metric, priceUnit, token],
  );
  const demoObservations = useMemo(
    () =>
      isTestnet
        ? []
        : mergeTokenChartObservations(
            market.observations[tokenKey] ?? [],
            personalTrades,
            tokenKey,
            Number(details?.totalSupply ?? 0),
          ),
    [
      market.observations,
      tokenKey,
      personalTrades,
      details?.totalSupply,
      isTestnet,
    ],
  );
  const timed = isTestnet || demoObservations.length > 0;
  const observed = useMemo(
    () =>
      isTestnet
        ? indexedTokenChartData(
            realHistory,
            interval,
            metric,
            priceUnit,
            valuationSupply,
          )
        : observedTokenChartData(
            demoObservations,
            interval,
            metric,
            priceUnit === "payment" ? Number(paymentUsdExact ?? NaN) : 1,
          ),
    [
      isTestnet,
      realHistory,
      demoObservations,
      interval,
      metric,
      priceUnit,
      paymentUsdExact,
      valuationSupply,
    ],
  );
  const history = timed ? observed.points : legacyHistory;
  const candles = useMemo(
    () =>
      timed
        ? observed.candles
        : aggregateTokenChartCandles(history ?? [], interval),
    [timed, observed.candles, history, interval],
  );
  const sparseArea = useMemo(
    () =>
      isTestnet && chartType === "area"
        ? sparseTestnetAreaPoints(observed)
        : undefined,
    [chartType, isTestnet, observed],
  );
  const calendarMonths = timed && interval === "1M" && !sparseArea;
  const hasHistory = Boolean(history?.length);
  const chartDataPending = isTestnet && real.pending.detail;
  const canUseLogarithmic = !history?.some((point) => point.value <= 0);
  const useLogarithmicScale = logarithmic && canUseLogarithmic;
  const key = `${tokenChainKey(token)}:${interval}:${metric}:${chartType}:${metric === "price" ? priceUnit : "usd"}`;
  const latest = history?.at(-1);
  const displayedValue = hover?.value ?? latest?.value;

  useEffect(() => {
    try {
      const saved = parseTokenChartShortcuts(
        window.localStorage.getItem(TOKEN_CHART_SHORTCUTS_STORAGE_KEY),
      );
      if (saved) {
        setShortcuts(saved);
      }
    } catch {
      // Customization still works for this visit when browser storage is unavailable.
    }
  }, []);

  const customizeInterval = (item: TokenChartInterval, checked: boolean) => {
    const next = toggleTokenChartShortcut(shortcuts, item, checked);
    setShortcuts(next);
    try {
      const saved = serializeTokenChartShortcuts(next);
      if (saved)
        window.localStorage.setItem(TOKEN_CHART_SHORTCUTS_STORAGE_KEY, saved);
    } catch {
      // Preference persistence never blocks the selected chart view.
    }
  };

  useEffect(() => {
    cursorMotionRef.current = cursorMotion;
  }, [cursorMotion]);

  useEffect(() => {
    purchaseCount.current = personalTrades.length;
  }, [personalTrades.length]);

  useEffect(() => {
    activeLocale.current = locale;
    activeTranslation.current = tr;
    runtime.current?.chart.applyOptions({ localization: { locale } });
    // Discard an old-language inspection label; the next pointer move formats it
    // in the selected language without rebuilding the chart or changing its data.
    hideCursorRef.current();
    hoveredObservation.current = undefined;
    setHover(undefined);
  }, [locale, tr]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || !hasHistory) return;
    let cancelled = false;
    let dispose: (() => void) | undefined;
    setEngine("loading");
    import("lightweight-charts")
      .then((library) => {
        if (cancelled) return;
        const chart = library.createChart(host, {
          width: Math.max(1, host.clientWidth),
          height: Math.max(1, host.clientHeight),
          layout: { attributionLogo: true },
          timeScale: {
            timeVisible: !activeCalendarMonths.current,
            secondsVisible: false,
            borderVisible: false,
            lockVisibleTimeRangeOnResize: true,
            shiftVisibleRangeOnNewBar: false,
            rightOffset: 2,
            tickMarkFormatter: (time: Time) =>
              typeof time === "number"
                ? time > 1_000_000_000
                  ? tokenObservedTimeLabel(
                      time,
                      false,
                      activeLocale.current,
                      activeCalendarMonths.current,
                    )
                  : tokenChartHour(time, activeTranslation.current)
                : "",
          },
          rightPriceScale: {
            borderVisible: false,
            minimumWidth: 88,
            scaleMargins: { top: 0.15, bottom: 0.12 },
          },
          crosshair: {
            mode: library.CrosshairMode.Normal,
            vertLine: { visible: false, labelVisible: false },
            horzLine: { visible: false },
          },
          handleScroll: {
            mouseWheel: true,
            pressedMouseMove: true,
            horzTouchDrag: true,
            vertTouchDrag: false,
          },
          handleScale: {
            axisPressedMouseMove: true,
            mouseWheel: true,
            pinch: true,
          },
          localization: {
            locale: activeLocale.current,
            priceFormatter: (value: number) =>
              activeMetric.current === "price"
                ? formatTokenPrice(value, {
                    currency: activeUnit.current === "usd" ? "USD" : null,
                  }).display
                : axisMoney.format(value),
            timeFormatter: (time: Time) =>
              typeof time === "number"
                ? time > 1_000_000_000
                  ? tokenObservedTimeLabel(
                      time,
                      true,
                      activeLocale.current,
                      activeCalendarMonths.current,
                    )
                  : tokenChartTimeLabel(time, activeTranslation.current)
                : "",
          },
        });
        dispose = () => {
          chart.remove();
          runtime.current = null;
        };
        const area = chart.addSeries(library.AreaSeries, {
          lineWidth: 2,
          lineType: library.LineType.Curved,
          pointMarkersVisible: false,
          crosshairMarkerVisible: false,
          priceFormat: { type: "price", precision: 2, minMove: 0.01 },
        });
        const candleSeries = chart.addSeries(library.CandlestickSeries, {
          borderVisible: false,
          visible: false,
          priceFormat: { type: "price", precision: 2, minMove: 0.01 },
        });
        const applyTheme = () => {
          const palette = chartPalette(host);
          chart.applyOptions({
            layout: {
              background: {
                type: library.ColorType.Solid,
                color: palette.background,
              },
              textColor: palette.text,
              fontFamily: palette.font,
              fontSize: 13,
            },
            grid: {
              vertLines: { visible: false },
              horzLines: { color: palette.grid },
            },
            crosshair: {
              vertLine: {
                color: palette.text,
                labelBackgroundColor: palette.border,
              },
              horzLine: {
                color: palette.text,
                labelBackgroundColor: palette.primary,
                labelVisible: true,
              },
            },
          });
          area.applyOptions({
            lineColor: rising.current ? palette.success : palette.loss,
            priceLineColor: rising.current ? palette.success : palette.loss,
            topColor: (rising.current ? palette.success : palette.loss).replace(
              /, 1\)$/,
              ", 0.15)",
            ),
            bottomColor: palette.transparent,
          });
          candleSeries.applyOptions({
            upColor: palette.success,
            wickUpColor: palette.success,
            downColor: palette.loss,
            wickDownColor: palette.loss,
            priceLineColor: rising.current ? palette.success : palette.loss,
          });
        };
        applyTheme();
        const reducedMotion = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        );
        let cursorEnabled = true;
        let cursorFrame = 0;
        let lastCursorFrame = 0;
        let cursorPlotWidth = 0;
        let cursorPlotHeight = 0;
        let cursorTimeBottom = 0;
        let timePillWidth = 0;
        let hoverFrame = 0;
        let pendingHover: { hour: string; value: number } | undefined;
        const refreshCursorGeometry = () => {
          // These SDK dimensions are already calculated by the chart. Reading
          // host layout and rewriting its overlay on each pointer event is unnecessary.
          const width = chart.timeScale().width();
          const height = chart.panes()[0]?.getHeight() ?? 0;
          const bottom = chart.timeScale().height() + 5;
          const cursor = cursorRef.current;
          if (
            cursor &&
            (width !== cursorPlotWidth || height !== cursorPlotHeight)
          ) {
            cursor.style.width = `${width}px`;
            cursor.style.height = `${height}px`;
          }
          cursorPlotWidth = width;
          cursorPlotHeight = height;
          if (cursorTimeRef.current && bottom !== cursorTimeBottom)
            cursorTimeRef.current.style.bottom = `${bottom}px`;
          cursorTimeBottom = bottom;
        };
        let cursorTarget: { x: number; y: number } | undefined;
        let cursorPosition: { x: number; y: number } | undefined;
        const hideCursor = () => {
          cancelAnimationFrame(cursorFrame);
          cancelAnimationFrame(hoverFrame);
          hoverFrame = 0;
          pendingHover = undefined;
          cursorFrame = 0;
          lastCursorFrame = 0;
          cursorTarget = undefined;
          cursorPosition = undefined;
          cursorRef.current?.removeAttribute("data-visible");
          cursorTimeRef.current?.removeAttribute("data-visible");
          cursorTimeRef.current?.setAttribute("aria-hidden", "true");
          host.removeAttribute("data-custom-crosshair");
        };
        const publishHover = (next: typeof pendingHover) => {
          pendingHover = next;
          if (hoverFrame) return;
          hoverFrame = requestAnimationFrame(() => {
            hoverFrame = 0;
            const next = pendingHover;
            setHover((previous) =>
              previous?.hour === next?.hour && previous?.value === next?.value
                ? previous
                : next,
            );
          });
        };
        hideCursorRef.current = hideCursor;
        const drawCursor = (now: number) => {
          cursorFrame = 0;
          if (!cursorTarget || !cursorPosition) return;
          const elapsed = lastCursorFrame ? now - lastCursorFrame : 16;
          lastCursorFrame = now;
          const progress =
            cursorMotionRef.current && !reducedMotion.matches
              ? 1 - Math.exp(-elapsed / 32)
              : 1;
          cursorPosition.x += (cursorTarget.x - cursorPosition.x) * progress;
          cursorPosition.y += (cursorTarget.y - cursorPosition.y) * progress;
          const { x, y } = cursorPosition;
          if (cursorVerticalRef.current)
            cursorVerticalRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
          if (cursorHorizontalRef.current)
            cursorHorizontalRef.current.style.transform = `translate3d(0, ${y}px, 0)`;
          if (cursorPointRef.current)
            cursorPointRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
          if (cursorTimeRef.current) {
            const half = timePillWidth / 2;
            const timeX = Math.max(
              half + 4,
              Math.min(cursorPlotWidth - half - 4, x),
            );
            cursorTimeRef.current.style.transform = `translate3d(${timeX}px, 0, 0) translateX(-50%)`;
          }
          if (
            Math.abs(cursorTarget.x - x) > 0.1 ||
            Math.abs(cursorTarget.y - y) > 0.1
          )
            cursorFrame = requestAnimationFrame(drawCursor);
        };
        const moveCursor = (x: number, y: number) => {
          if (
            !cursorEnabled ||
            x < 0 ||
            y < 0 ||
            x > cursorPlotWidth ||
            y > cursorPlotHeight
          ) {
            hideCursor();
            return false;
          }
          cursorTarget = { x, y };
          cursorPosition ??= { x, y };
          const cursor = cursorRef.current;
          if (cursor) cursor.dataset.visible = "";
          host.dataset.customCrosshair = "";
          if (!cursorFrame) cursorFrame = requestAnimationFrame(drawCursor);
          return true;
        };
        runtime.current = {
          chart,
          area,
          candles: candleSeries,
          points: [],
          applyTheme,
          configure: (log, showCrosshair) => {
            cursorEnabled = showCrosshair;
            if (!showCrosshair) {
              hideCursor();
              hoveredObservation.current = undefined;
              setHover(undefined);
            }
            const priceScale = chart.priceScale("right");
            const mode = log
              ? library.PriceScaleMode.Logarithmic
              : library.PriceScaleMode.Normal;
            if (priceScale.options().mode !== mode)
              priceScale.applyOptions({ mode, autoScale: true });
            chart.applyOptions({
              crosshair: {
                mode: showCrosshair
                  ? library.CrosshairMode.Normal
                  : library.CrosshairMode.Hidden,
              },
            });
          },
        };
        const onCrosshair = (event: MouseEventParams<Time>) => {
          const insidePlot = event.point
            ? moveCursor(event.point.x, event.point.y)
            : false;
          if (!insidePlot) hideCursor();
          const timePill = cursorTimeRef.current;
          if (timePill) {
            if (insidePlot && typeof event.time === "number") {
              const label =
                event.time > 1_000_000_000
                  ? tokenObservedTimeLabel(
                      event.time,
                      true,
                      activeLocale.current,
                      activeCalendarMonths.current,
                    )
                  : tokenChartTimeLabel(event.time, activeTranslation.current);
              if (timePill.textContent !== label) {
                timePill.textContent = label;
                timePillWidth = timePill.offsetWidth;
              }
              timePill.dataset.visible = "";
              timePill.setAttribute("aria-hidden", "false");
            } else {
              timePill.removeAttribute("data-visible");
              timePill.setAttribute("aria-hidden", "true");
            }
          }
          const point = event.seriesData.get(
            activeType.current === "area" ? area : candleSeries,
          );
          const value =
            point &&
            ("value" in point
              ? point.value
              : "close" in point
                ? point.close
                : undefined);
          const next =
            cursorEnabled &&
            event.point &&
            typeof event.time === "number" &&
            value !== undefined
              ? {
                  hour:
                    event.time > 1_000_000_000
                      ? tokenObservedTimeLabel(
                          event.time,
                          false,
                          activeLocale.current,
                          activeCalendarMonths.current,
                        )
                      : tokenChartHour(event.time, activeTranslation.current),
                  value,
                }
              : undefined;
          hoveredObservation.current =
            next && typeof event.time === "number" ? event.time : undefined;
          // Publish at most once per frame, and only commit a changed observation.
          // The cursor itself stays in the DOM instead of rerendering on every pixel.
          publishHover(next);
        };
        chart.subscribeCrosshairMove(onCrosshair);
        const clearInspection = () => {
          hideCursor();
          hoveredObservation.current = undefined;
          setHover(undefined);
        };
        const stopInspectionExit = subscribeChartInspectionExit(
          host,
          window,
          clearInspection,
        );
        let markerFrame = 0;
        const scheduleMarkers = () => {
          if (!purchaseCount.current || markerFrame) return;
          markerFrame = requestAnimationFrame(() => {
            markerFrame = 0;
            redrawPurchases.current();
          });
        };
        const onPointerDrag = (event: PointerEvent) => {
          if (event.buttons) scheduleMarkers();
        };
        chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleMarkers);
        chart.timeScale().subscribeSizeChange(refreshCursorGeometry);
        refreshCursorGeometry();
        host.addEventListener("pointermove", onPointerDrag, {
          passive: true,
        });
        host.addEventListener("wheel", scheduleMarkers, { passive: true });
        const resize = new ResizeObserver(() => {
          chart.resize(
            Math.max(1, host.clientWidth),
            Math.max(1, host.clientHeight),
          );
          refreshCursorGeometry();
          scheduleMarkers();
        });
        resize.observe(host);
        const theme = new MutationObserver(applyTheme);
        theme.observe(document.documentElement, {
          attributes: true,
          attributeFilter: ["data-theme", "class"],
        });
        dispose = () => {
          resize.disconnect();
          theme.disconnect();
          chart.unsubscribeCrosshairMove(onCrosshair);
          chart
            .timeScale()
            .unsubscribeVisibleLogicalRangeChange(scheduleMarkers);
          chart.timeScale().unsubscribeSizeChange(refreshCursorGeometry);
          host.removeEventListener("pointermove", onPointerDrag);
          host.removeEventListener("wheel", scheduleMarkers);
          stopInspectionExit();
          cancelAnimationFrame(markerFrame);
          hideCursor();
          hideCursorRef.current = () => {};
          hoveredObservation.current = undefined;
          chart.remove();
          runtime.current = null;
        };
        setEngine("ready");
      })
      .catch(() => {
        if (!cancelled) setEngine("failed");
      });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, [hasHistory]);

  useEffect(() => {
    const current = runtime.current;
    if (!current || engine !== "ready") return;
    activeMetric.current = metric;
    activeUnit.current = priceUnit;
    activeType.current = chartType;
    if (activeCalendarMonths.current !== calendarMonths) {
      activeCalendarMonths.current = calendarMonths;
      current.chart.timeScale().applyOptions({ timeVisible: !calendarMonths });
    }
    const changedContext = current.key !== key;
    rising.current =
      (history?.at(-1)?.value ?? 0) >= (history?.[0]?.value ?? 0);
    current.applyTheme();
    const precision =
      metric === "price" ? tokenChartPricePrecision(history?.at(-1)?.value) : 2;
    const observedPrices = history?.map((point) => point.value) ?? [];
    const axisSamples = observedPrices.length
      ? [Math.min(...observedPrices), Math.max(...observedPrices)]
      : [];
    const axisCharacters = Math.max(
      0,
      ...axisSamples.map(
        (value) =>
          formatTokenPrice(value, {
            currency: priceUnit === "usd" ? "USD" : null,
          }).display.length,
      ),
    );
    // Reserve the formatted label width; compact zero counts do not need a
    // column as wide as the underlying fractional precision.
    current.chart.priceScale("right").applyOptions({
      minimumWidth:
        metric === "price" ? Math.max(88, (axisCharacters + 2) * 7 + 18) : 80,
      ...(changedContext ? { autoScale: true } : {}),
    });
    current.area.applyOptions({
      priceFormat: { type: "price", precision, minMove: 10 ** -precision },
    });
    current.candles.applyOptions({
      priceFormat: { type: "price", precision, minMove: 10 ** -precision },
    });
    const points: ChartPoint[] =
      chartType === "area"
        ? (
            sparseArea ??
            candles.map(({ time, close }) => ({ time, value: close }))
          ).map((point) => ({
            value: point.value,
            time: point.time as UTCTimestamp,
          }))
        : candles.map((point) => ({
            ...point,
            time: point.time as UTCTimestamp,
          }));
    if (changedContext) hideCursorRef.current();
    const inspectedTime = hoveredObservation.current;
    const previous = current.points;
    const visible = current.chart.timeScale().getVisibleLogicalRange();
    const nextRange = tokenChartViewportRange(
      previous as readonly { time: number }[],
      points as readonly { time: number }[],
      visible,
    );
    const incremental =
      !changedContext &&
      previous.length > 0 &&
      points.length >= previous.length &&
      previous
        .slice(0, -1)
        .every((point, index) => samePoint(point, points[index])) &&
      previous.at(-1)?.time === points[previous.length - 1]?.time;
    if (chartType === "area") {
      current.candles.setData([]);
      current.candles.applyOptions({ visible: false });
      current.area.applyOptions({
        visible: true,
        pointMarkersVisible: points.length === 1,
      });
      const data = points as AreaData<Time>[];
      if (incremental) {
        for (const point of data.slice(previous.length - 1))
          current.area.update(point);
      } else current.area.setData(data);
    } else {
      current.area.setData([]);
      current.area.applyOptions({ visible: false });
      current.candles.applyOptions({ visible: true });
      const data = points as CandlestickData<Time>[];
      if (incremental) {
        for (const point of data.slice(previous.length - 1))
          current.candles.update(point);
      } else current.candles.setData(data);
    }
    if (changedContext || nextRange === undefined)
      current.chart.timeScale().fitContent();
    else current.chart.timeScale().setVisibleLogicalRange(nextRange);
    current.key = key;
    current.points = points;
    const retainedObservation = points.find(
      (point) => point.time === inspectedTime,
    );
    if (changedContext || !retainedObservation) {
      current.chart.clearCrosshairPosition();
      hideCursorRef.current();
      hoveredObservation.current = undefined;
      setHover(undefined);
    } else {
      // A simulator update can change the inspected close. Keep the legend
      // aligned with the SDK cursor, and clear it if its observation expires.
      const inspected =
        points.find((point) => point.time === hoveredObservation.current) ??
        retainedObservation;
      const value = "value" in inspected ? inspected.value : inspected.close;
      const hour =
        Number(inspected.time) > 1_000_000_000
          ? tokenObservedTimeLabel(
              Number(inspected.time),
              false,
              activeLocale.current,
              calendarMonths,
            )
          : tokenChartHour(Number(inspected.time), activeTranslation.current);
      hoveredObservation.current = Number(inspected.time);
      setHover((previous) =>
        previous?.hour === hour && previous.value === value
          ? previous
          : { hour, value },
      );
    }
    const markerFrame = requestAnimationFrame(() => redrawPurchases.current());
    return () => cancelAnimationFrame(markerFrame);
  }, [
    calendarMonths,
    candles,
    chartType,
    engine,
    history,
    key,
    metric,
    priceUnit,
    sparseArea,
  ]);

  useEffect(() => {
    const current = runtime.current;
    if (!current || engine !== "ready") return;
    current.configure(useLogarithmicScale, crosshair);
    const frame = requestAnimationFrame(() => redrawPurchases.current());
    return () => cancelAnimationFrame(frame);
  }, [crosshair, engine, useLogarithmicScale]);

  useEffect(() => {
    const draw = () => {
      const current = runtime.current;
      if (!current || !history?.length) {
        setMarkers([]);
        return;
      }
      const series = chartType === "area" ? current.area : current.candles;
      const positioned = personalTrades.flatMap((purchase) => {
        const actualTime = sparseArea
          ? Math.floor(purchase.createdAt / 1000)
          : tokenObservationBucket(purchase.createdAt, interval);
        if (
          actualTime === undefined ||
          !Number.isFinite(purchase.priceUsd) ||
          purchase.priceUsd <= 0
        )
          return [];
        const time = current.points.find(
          (point) => point.time === actualTime,
        )?.time;
        if (time === undefined) return [];
        const x = current.chart
          .timeScale()
          .timeToCoordinate(time as UTCTimestamp);
        const value = purchase.indexedPoint
          ? indexedTokenChartValue(
              purchase.indexedPoint,
              metric,
              priceUnit,
              valuationSupply,
            )
          : metric === "price"
            ? purchase.priceUsd /
              (priceUnit === "payment" ? Number(paymentUsdExact ?? NaN) : 1)
            : purchase.priceUsd * Number(details?.totalSupply ?? 0);
        if (value === undefined || !Number.isFinite(value) || value < 0)
          return [];
        const y = series.priceToCoordinate(value);
        const host = hostRef.current;
        return x !== null &&
          y !== null &&
          host &&
          x >= 0 &&
          x <= host.clientWidth - current.chart.priceScale("right").width() &&
          y >= 0 &&
          y < host.clientHeight - 25
          ? [{ ...purchase, x: Number(x), y: Number(y) }]
          : [];
      });
      const host = hostRef.current;
      const layout = layoutTokenTradeMarkers(
        positioned,
        host ? host.clientWidth - current.chart.priceScale("right").width() : 0,
        host ? host.clientHeight - 25 : 0,
      );
      setMarkerOverflow(layout.overflow);
      setMarkers((previous) =>
        previous.length === layout.markers.length &&
        previous.every(
          (marker, index) =>
            marker.id === layout.markers[index].id &&
            marker.x === layout.markers[index].x &&
            marker.y === layout.markers[index].y,
        )
          ? previous
          : layout.markers,
      );
    };
    redrawPurchases.current = draw;
    const frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      redrawPurchases.current = () => {};
    };
  }, [
    chartType,
    paymentUsdExact,
    details?.totalSupply,
    valuationSupply,
    history,
    metric,
    priceUnit,
    personalTrades,
    interval,
    sparseArea,
  ]);

  const fit = () => {
    runtime.current?.chart
      .priceScale("right")
      .applyOptions({ autoScale: true });
    runtime.current?.chart.timeScale().fitContent();
  };
  const zoom = (factor: number) => {
    const scale = runtime.current?.chart.timeScale();
    const range = scale?.getVisibleLogicalRange();
    if (!scale || !range) return;
    const half = Math.max(1, ((range.to - range.from) * factor) / 2);
    if (range.to >= (runtime.current?.points.length ?? 0) - 1) {
      scale.setVisibleLogicalRange({ from: range.to - half * 2, to: range.to });
      return;
    }
    const center = (range.from + range.to) / 2;
    scale.setVisibleLogicalRange({ from: center - half, to: center + half });
  };

  const metricControl = (
    <SlidingSegment
      className={styles.metricControl}
      label={tr("Chart value")}
      onValueChange={changeMetric}
      optionClassName={styles.interval}
      options={[
        { value: "price", label: "Price" },
        { value: "market-cap", label: "Market cap" },
      ]}
      value={metric}
    />
  );

  const currencyControl =
    metric === "price" && paymentSymbol && paymentSymbol !== "—" ? (
      <SlidingSegment
        className={`${styles.intervals} ${styles.currencyControl}`}
        label={tr("Price currency")}
        onValueChange={setPriceUnit}
        optionClassName={styles.interval}
        options={[
          { value: "usd", label: "USD" },
          {
            value: "payment",
            label: paymentSymbol,
            disabled: !paymentAvailable,
          },
        ]}
        value={priceUnit}
      />
    ) : null;
  const chartInfo = (
    <InfoModal
      guideHref="https://www.tradingview.com/"
      guideLabel="TradingView"
      title={tr("About this chart")}
      triggerLabel={tr("About this chart")}
    >
      <p>TradingView Lightweight Charts™. Copyright © 2025 TradingView, Inc.</p>
      <p>
        {token.testnet
          ? tr("Market cap uses token price and total supply.")
          : tr(
              "Demo prices use the model’s fixed one-billion supply. Opening history is an illustrative hourly fixture. Subsequent trades use their actual demo timestamps, including on one-minute and five-minute charts. Candles open at the previous observed close; highs and lows include that open and the prices observed in the current bucket. Empty intervals are not filled. Buy and sell markers represent the selected sample wallet’s confirmed trades in this mounted session. Nearby markers stack; the count opens any earlier trades that cannot fit.",
            )}
      </p>
    </InfoModal>
  );

  return (
    <div className={styles.card}>
      <section aria-labelledby={headingId}>
        <div className={styles.header}>
          <div className={styles.legend}>
            <p className={styles.legendLabel} id={headingId}>
              {metric === "price" ? tr("Price") : tr("Market cap")}{" "}
              <span>
                {metric === "price" && priceUnit === "payment"
                  ? paymentSymbol
                  : "USD"}
              </span>
              {mobile && <span>· {interval}</span>}
            </p>
            {chartDataPending && displayedValue === undefined ? (
              <div aria-busy="true" className={styles.value}>
                <Skeleton className="h-7 w-24 rounded-full" />
              </div>
            ) : (
              <output aria-live="off" className={styles.value}>
                {metric === "price" ? (
                  <TokenPrice
                    animate={!hover}
                    currency={priceUnit === "usd" ? "USD" : null}
                    suffix={priceUnit === "payment" ? paymentSymbol : undefined}
                    value={displayedValue}
                  />
                ) : displayedValue === undefined ? (
                  "—"
                ) : (
                  <AnimatedNumber
                    disabled={Boolean(hover)}
                    value={axisMoney.format(displayedValue)}
                  />
                )}
              </output>
            )}
            {token.testnet && latest && (
              <time
                className={styles.legendLabel}
                dateTime={new Date(latest.time * 1000).toISOString()}
              >
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(new Date(latest.time * 1000))}
              </time>
            )}
          </div>
          {!hydrated && <Skeleton className={styles.mobileTriggerLoading} />}
          {mobile ? (
            <ResponsivePanel
              className={styles.mobileSettingsPanel}
              onOpenChange={setMobileSettingsOpen}
              open={mobileSettingsOpen}
              title={tr("Chart settings")}
              trigger={
                <Button
                  aria-label={tr("Chart settings, {value0}, {value1}", {
                    value0: metric === "price" ? tr("Price") : tr("Market cap"),
                    value1: intervalLabel(interval, tr),
                  })}
                  className={styles.mobileSettingsTrigger}
                  size="icon"
                  variant="secondary"
                >
                  <Tuning2 aria-hidden="true" size={20} />
                </Button>
              }
            >
              <div className={styles.mobileSettingsBody}>
                <fieldset className={styles.mobileSettingsSection}>
                  <legend>{tr("Chart value")}</legend>
                  {metricControl}
                </fieldset>
                {currencyControl && (
                  <fieldset className={styles.mobileSettingsSection}>
                    <legend>{tr("Price currency")}</legend>
                    {currencyControl}
                  </fieldset>
                )}
                <fieldset className={styles.mobileSettingsSection}>
                  <legend>{tr("Interval")}</legend>
                  <ChartIntervalControl
                    interval={interval}
                    nested
                    onIntervalChange={setInterval}
                    onShortcutChange={customizeInterval}
                    shortcuts={shortcuts}
                  />
                </fieldset>
                <fieldset className={styles.mobileSettingsSection}>
                  <legend>{tr("Chart style")}</legend>
                  <SlidingSegment
                    label={tr("Chart type")}
                    onValueChange={setChartType}
                    options={[
                      { value: "area", label: "Area" },
                      { value: "candles", label: "Candles" },
                    ]}
                    value={chartType}
                  />
                </fieldset>
                <div className={styles.mobileSettingsToggles}>
                  <label>
                    <input
                      checked={crosshair}
                      onChange={(event) => setCrosshair(event.target.checked)}
                      type="checkbox"
                    />

                    {tr("Crosshair")}
                  </label>
                  <label>
                    <input
                      checked={useLogarithmicScale}
                      disabled={!canUseLogarithmic}
                      onChange={(event) => setLogarithmic(event.target.checked)}
                      type="checkbox"
                    />

                    {tr("Log scale")}
                  </label>
                </div>
                <fieldset className={styles.mobileSettingsSection}>
                  <legend>{tr("Chart view")}</legend>
                  <div className={styles.mobileZoom}>
                    <Button
                      disabled={!hasHistory || engine !== "ready"}
                      onClick={() => zoom(0.75)}
                      size="sm"
                      variant="secondary"
                    >
                      {tr("Zoom in")}
                    </Button>
                    <Button
                      disabled={!hasHistory || engine !== "ready"}
                      onClick={() => zoom(1.3)}
                      size="sm"
                      variant="secondary"
                    >
                      {tr("Zoom out")}
                    </Button>
                    <Button
                      disabled={!hasHistory || engine !== "ready"}
                      onClick={fit}
                      size="sm"
                      variant="secondary"
                    >
                      {tr("Fit")}
                    </Button>
                  </div>
                </fieldset>
                <div className={styles.mobileChartInfo}>
                  <span>{tr("About this chart")}</span>
                  {chartInfo}
                </div>
              </div>
            </ResponsivePanel>
          ) : (
            <div className={styles.desktopControls}>
              {" "}
              {metricControl}
              <div className={styles.controls}>
                {currencyControl}
                <ChartIntervalControl
                  interval={interval}
                  onIntervalChange={setInterval}
                  onShortcutChange={customizeInterval}
                  shortcuts={shortcuts}
                />

                <fieldset className={styles.viewControls}>
                  <legend className="sr-only">{tr("Chart view")}</legend>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          aria-label={tr("Chart settings")}
                          className={styles.settingsTrigger}
                          size="icon"
                          variant="ghost"
                        />
                      }
                    >
                      <Tuning2 aria-hidden="true" size={18} />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      className={styles.settings}
                    >
                      <DropdownMenuGroup>
                        <DropdownMenuLabel>
                          {tr("Chart type")}
                        </DropdownMenuLabel>
                        <DropdownMenuRadioGroup
                          onValueChange={(value) => {
                            if (value === "area" || value === "candles")
                              setChartType(value);
                          }}
                          value={chartType}
                        >
                          <DropdownMenuRadioItem value="area">
                            {tr("Area")}
                          </DropdownMenuRadioItem>
                          <DropdownMenuRadioItem value="candles">
                            {tr("Candles")}
                          </DropdownMenuRadioItem>
                        </DropdownMenuRadioGroup>
                      </DropdownMenuGroup>
                      <DropdownMenuSeparator />
                      <DropdownMenuCheckboxItem
                        checked={crosshair}
                        onCheckedChange={setCrosshair}
                      >
                        {tr("Crosshair")}
                      </DropdownMenuCheckboxItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        disabled={!hasHistory || engine !== "ready"}
                        onClick={() => zoom(0.75)}
                      >
                        {tr("Zoom in")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!hasHistory || engine !== "ready"}
                        onClick={() => zoom(1.3)}
                      >
                        {tr("Zoom out")}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={!hasHistory || engine !== "ready"}
                        onClick={fit}
                      >
                        {tr("Fit chart")}
                      </DropdownMenuItem>
                      <DropdownMenuCheckboxItem
                        checked={useLogarithmicScale}
                        disabled={!canUseLogarithmic}
                        onCheckedChange={setLogarithmic}
                      >
                        {tr("Logarithmic scale")}
                      </DropdownMenuCheckboxItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {chartInfo}
                </fieldset>
              </div>
            </div>
          )}
        </div>
        <div
          className={styles.plot}
          data-ready={engine === "ready" || undefined}
        >
          <div
            className={styles.canvas}
            data-motion-disabled={!cursorMotion || undefined}
            ref={hostRef}
          />

          <div
            aria-hidden="true"
            className={styles.crosshair}
            data-motion-disabled={!cursorMotion || undefined}
            ref={cursorRef}
          >
            <span
              className={styles.crosshairVertical}
              ref={cursorVerticalRef}
            />

            <span
              className={styles.crosshairHorizontal}
              ref={cursorHorizontalRef}
            />

            <span className={styles.crosshairPoint} ref={cursorPointRef} />
          </div>
          <span
            aria-hidden="true"
            aria-live="off"
            className={styles.crosshairTime}
            data-motion-disabled={!cursorMotion || undefined}
            ref={cursorTimeRef}
          />

          <div className={styles.markers}>
            {markers.map((purchase) => (
              <Tooltip key={purchase.id}>
                <TooltipTrigger
                  aria-label={`${purchase.side === "buy" ? tr("Bought") : tr("Sold")} ${formatTokenQuantity(purchase.quantity)} ${token.symbol}`}
                  className={styles.purchase}
                  data-side={purchase.side}
                  render={<button type="button" />}
                  style={{ left: purchase.x, top: purchase.y }}
                >
                  <ImageComponent
                    alt=""
                    height={26}
                    src={purchase.avatarSrc}
                    width={26}
                  />

                  <span aria-hidden="true">
                    {purchase.side === "buy" ? "B" : "S"}
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  {accountDisplay(purchase.account).shortAddress} ·{" "}
                  {purchase.side === "buy" ? tr("Bought") : tr("Sold")}{" "}
                  {formatTokenQuantity(purchase.quantity)} {token.symbol}
                  {token.testnet
                    ? ` · ${tr("Price at trade block")} `
                    : tr(" at")}{" "}
                  {formatTokenPrice(purchase.priceUsd).full}
                </TooltipContent>
              </Tooltip>
            ))}
            {markerOverflow.map((group) => (
              <Popover.Root key={group.id}>
                <Popover.Trigger
                  aria-label={tr("Show {value0} earlier personal trades", {
                    value0: group.trades.length,
                  })}
                  className={styles.markerOverflow}
                  style={{ left: group.x, top: group.y }}
                >
                  +{group.trades.length}
                </Popover.Trigger>
                <Popover.Portal>
                  <Popover.Positioner collisionPadding={12} sideOffset={8}>
                    <Popover.Popup className={styles.markerHistory}>
                      <Popover.Title>{tr("Personal trades")}</Popover.Title>
                      <div data-lenis-prevent="">
                        {group.trades.map((trade) => (
                          <p data-side={trade.side} key={trade.id}>
                            {trade.side === "buy" ? tr("Bought") : tr("Sold")}{" "}
                            {formatTokenQuantity(trade.quantity)} {token.symbol}
                            <time>
                              {tokenObservedTimeLabel(
                                trade.createdAt / 1000,
                                true,
                                locale,
                              )}
                            </time>
                          </p>
                        ))}
                      </div>
                    </Popover.Popup>
                  </Popover.Positioner>
                </Popover.Portal>
              </Popover.Root>
            ))}
          </div>
          {(chartDataPending && (history?.length ?? 0) < 2) ||
          (hasHistory && engine === "loading") ? (
            <LoadingRegion
              className={styles.chartLoading}
              critical
              label={tr("Loading chart")}
            >
              <TokenChartLoading />
            </LoadingRegion>
          ) : !hasHistory || engine === "failed" ? (
            <div className={styles.empty}>
              <p>
                {!hasHistory
                  ? tr("Chart unavailable")
                  : engine === "failed"
                    ? tr("The chart couldn’t load")
                    : tr("Chart unavailable")}
              </p>
              {token.testnet &&
              (real.status === "error" ||
                real.data?.history.status === "unavailable") ? (
                <Button onClick={real.refresh} size="sm" variant="secondary">
                  {tr("Try again")}
                </Button>
              ) : null}
              {!hasHistory ? (
                <span>{tr("History isn’t available for this token yet.")}</span>
              ) : null}
            </div>
          ) : candles.length === 1 && !sparseArea ? (
            <div className={styles.singlePoint}>
              {history?.length === 1
                ? tr("One observation. More history is needed to show a trend.")
                : tr(
                    "Only one {value0} bar has data. Choose a shorter interval to see a trend.",
                    { value0: interval },
                  )}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
