"use client";

import { useLocale } from "@/components/layout/locale-provider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import styles from "./explore.module.css";
import {
  type SampleTokenPeriod,
  sampleTokenPeriods,
} from "./token-history-demo";

export default function ChangePeriodSelect({
  value,
  onValueChange,
}: {
  value: SampleTokenPeriod;
  onValueChange: (period: SampleTokenPeriod) => void;
}) {
  const { t } = useLocale();
  return (
    <Select
      items={sampleTokenPeriods.map((period) => ({
        label: period,
        value: period,
      }))}
      modal={false}
      onValueChange={(next) => {
        const period = sampleTokenPeriods.find((period) => period === next);
        if (period) onValueChange(period);
      }}
      value={value}
    >
      <SelectTrigger
        aria-label={t("Token change period")}
        className={styles.periodSelect}
        style="filter"
      >
        <span>{t("Change")}</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {sampleTokenPeriods.map((period) => (
          <SelectItem key={period} value={period}>
            {period}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
