import { type Locale, type MessageValues, translate } from "./i18n/locale.ts";

export type TimeLabelTranslator = (
  message: string,
  values?: MessageValues,
) => string;

export const englishTimeLabel: TimeLabelTranslator = (message, values) =>
  translate(undefined, message, values);

/** Compact presentation only; event timestamps remain unchanged for sorting/charting. */
export function tradeAgeLabel(
  seconds: number,
  t: TimeLabelTranslator = englishTimeLabel,
  locale: Locale = "en",
): string | undefined {
  if (!Number.isFinite(seconds) || seconds < 0) return;
  if (seconds < 60) return t("Just now");
  const value = Math.floor(
    seconds / (seconds < 3600 ? 60 : seconds < 86400 ? 3600 : 86400),
  );
  const count = new Intl.NumberFormat(locale, { useGrouping: false }).format(
    value,
  );
  return t(
    seconds < 3600
      ? "{count}m ago"
      : seconds < 86400
        ? "{count}h ago"
        : "{count}d ago",
    { count },
  );
}

export function observedTradeAge(
  createdAt: number,
  now: number,
  t: TimeLabelTranslator = englishTimeLabel,
  locale: Locale = "en",
): string | undefined {
  if (
    !Number.isSafeInteger(createdAt) ||
    createdAt < 0 ||
    !Number.isSafeInteger(now) ||
    now < createdAt
  )
    return;
  return tradeAgeLabel((now - createdAt) / 1000, t, locale);
}
