"use client";

import { useId } from "react";
import { Area, AreaChart, XAxis, YAxis } from "recharts";
import { useAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import type {
  ProfileHolding,
  ProfileValuationPoint,
} from "@/lib/profile-portfolio";
import styles from "./profile-workspace.module.css";

export function ProfileSparkline({
  holding,
  direction,
  history,
  name,
}: {
  holding?: ProfileHolding;
  direction?: string;
  history?: readonly ProfileValuationPoint[];
  name?: string;
}) {
  const { t: tr } = useLocale();

  return (
    <ProfileValueChart
      direction={direction}
      history={holding?.valuationHistory ?? history ?? []}
      label={tr("24h holding value for {value0}", {
        value0: holding?.token.name ?? name ?? "",
      })}
    />
  );
}

export function ProfileBalanceChart({
  history,
  direction,
  period,
}: {
  history: readonly ProfileValuationPoint[];
  direction?: string;
  period: string;
}) {
  const { t: tr } = useLocale();

  return (
    <ProfileValueChart
      balance
      direction={direction}
      history={history}
      label={tr("{value0} portfolio balance value", { value0: period })}
    />
  );
}

function ProfileValueChart({
  history,
  direction,
  label,
  balance = false,
}: {
  history: readonly ProfileValuationPoint[];
  direction?: string;
  label: string;
  balance?: boolean;
}) {
  const gradient = useId();
  const { t: tr } = useLocale();
  const { allowed } = useAnimationPreferences();
  const points = history.map((point) => ({
    step: point.step,
    value: Number(point.valueUsd),
  }));
  return (
    <div
      aria-label={points.length > 1 ? label : tr("Not enough history")}
      className={balance ? styles.balanceChart : styles.holdingChart}
      data-direction={direction}
      role="img"
    >
      {points.length < 2 ? (
        <span className={styles.chartUnavailable}>
          {tr("Not enough history")}
        </span>
      ) : (
        <div aria-hidden="true">
          <AreaChart
            accessibilityLayer={false}
            data={points}
            height={balance ? 64 : 44}
            margin={{ top: 6, bottom: 0, left: 0, right: 0 }}
            responsive
            width="100%"
          >
            <defs>
              <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
                <stop
                  offset="0%"
                  stopColor="currentColor"
                  stopOpacity={balance ? 0.28 : 0.22}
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
              baseValue="dataMin"
              dataKey="value"
              dot={false}
              fill={`url(#${gradient})`}
              isAnimationActive={allowed("updates")}
              stroke="currentColor"
              strokeWidth={1.6}
              type="monotone"
            />
          </AreaChart>
        </div>
      )}
    </div>
  );
}
