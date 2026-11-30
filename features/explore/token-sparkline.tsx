"use client";

import { useId } from "react";
import { Area, AreaChart, matchByDataKey, XAxis, YAxis } from "recharts";
import { useAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { interpolateSparkline } from "./sparkline-animation";
import {
  type SampleTokenPeriod,
  sampleTokenChange,
  sampleTokenMovement,
  type TokenHistoryIdentity,
  tokenChangeDirection,
} from "./token-history-demo";
import styles from "./token-sparkline.module.css";

const chartMargin = { top: 3, right: 3, bottom: 3, left: 3 };
const overlayMargin = { top: 3, right: 0, bottom: 1, left: 0 };
const matchMovementHour = matchByDataKey("step");

export default function TokenSparkline({
  token,
  overlay = false,
  wide = false,
  period = "24h",
}: {
  token: TokenHistoryIdentity;
  overlay?: boolean;
  wide?: boolean;
  period?: SampleTokenPeriod;
}) {
  const { t } = useLocale();
  const { allowed } = useAnimationPreferences();
  const updates = allowed("updates");
  const points = sampleTokenMovement(token);
  const hasLine = points !== undefined && points.length >= 2;
  const direction = tokenChangeDirection(sampleTokenChange(token, period));
  const gradientId = useId();

  return (
    <div
      aria-label={t(hasLine ? "Sample token movement" : "Not enough history")}
      className={`${styles.chart}${overlay ? ` ${styles.overlay}` : ""}${wide ? ` ${styles.wide}` : ""}`}
      data-direction={direction}
      data-updates={updates}
      role="img"
    >
      {hasLine ? (
        <div aria-hidden="true" className={styles.plot}>
          <AreaChart
            accessibilityLayer={false}
            data={points}
            height={overlay ? 40 : 32}
            margin={overlay ? overlayMargin : chartMargin}
            responsive={wide || overlay}
            width={wide || overlay ? "100%" : 100}
          >
            <defs>
              <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="currentColor"
                  stopOpacity={overlay ? 0.5 : 0.3}
                />

                <stop offset="100%" stopColor="currentColor" stopOpacity={0} />
              </linearGradient>
            </defs>
            <XAxis
              dataKey="step"
              domain={["dataMin", "dataMax"]}
              hide
              type="number"
            />

            <YAxis domain={["dataMin", "dataMax"]} hide />
            <Area
              activeDot={false}
              animationDuration={320}
              animationEasing="ease-in-out"
              animationInterpolateFn={interpolateSparkline}
              animationMatchBy={matchMovementHour}
              baseValue="dataMin"
              dataKey="movement"
              dot={false}
              fill={`url(#${gradientId})`}
              isAnimationActive={updates ? "auto" : false}
              stroke="currentColor"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={overlay ? 1.65 : 1.4}
              type="linear"
            />
          </AreaChart>
        </div>
      ) : (
        <span aria-hidden="true" className={styles.empty}>
          —
        </span>
      )}
    </div>
  );
}
