"use client";

import {
  ArrowDown,
  ArrowUp,
  SortVertical,
} from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import { useLocale } from "@/components/layout/locale-provider";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import type { TokenSort } from "@/lib/token-discovery";
import styles from "./explore.module.css";

const options = [
  { label: "High to low", value: "market-cap-desc" },
  { label: "Low to high", value: "market-cap-asc" },
];

export default function MarketCapSort({
  value,
  onValueChange,
}: {
  value: TokenSort;
  onValueChange: (value: TokenSort) => void;
}) {
  const { t } = useLocale();
  const localizedOptions = options.map((option) => ({
    ...option,
    label: t(option.label),
  }));
  const direction =
    options.find((option) => option.value === value)?.label ?? "Default order";
  const DirectionIcon =
    value === "market-cap-desc"
      ? ArrowDown
      : value === "market-cap-asc"
        ? ArrowUp
        : SortVertical;
  return (
    <Select
      items={localizedOptions}
      modal={false}
      onValueChange={(next) => {
        if (next === "market-cap-desc" || next === "market-cap-asc")
          onValueChange(next);
      }}
      value={value === "default" ? null : value}
    >
      <SelectTrigger
        aria-label={`${t("Market cap")}: ${t(direction)}`}
        className={styles.control}
        style="filter"
      >
        <DirectionIcon
          aria-hidden="true"
          className={value !== "default" ? styles.sortDirection : undefined}
          size={16}
        />

        <span>{t("Market cap")}</span>
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {localizedOptions.map(({ label, value: optionValue }) => (
          <SelectItem key={optionValue} value={optionValue}>
            {t(label)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
