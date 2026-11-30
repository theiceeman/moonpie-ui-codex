import {
  TOKEN_CHART_INTERVALS,
  type TokenChartInterval,
} from "../../lib/token-chart-data.ts";

export const TOKEN_CHART_SHORTCUTS_STORAGE_KEY =
  "moonpie:token-chart-shortcuts:v1";
export const MAX_TOKEN_CHART_SHORTCUTS = 3;
export const DEFAULT_TOKEN_CHART_SHORTCUTS: readonly TokenChartInterval[] =
  Object.freeze(["1m", "5m", "1h"]);
const maxStoredLength = 2048;
const knownIntervals = new Set<string>(TOKEN_CHART_INTERVALS);

function validInterval(value: unknown): value is TokenChartInterval {
  return typeof value === "string" && knownIntervals.has(value);
}

function normalizeShortcuts(
  value: unknown,
): readonly TokenChartInterval[] | undefined {
  if (!Array.isArray(value) || value.length > TOKEN_CHART_INTERVALS.length)
    return;
  const chosen = new Set<TokenChartInterval>();
  for (const interval of value) {
    if (!validInterval(interval)) return;
    chosen.add(interval);
  }
  return Object.freeze(
    TOKEN_CHART_INTERVALS.filter((interval) => chosen.has(interval)),
  );
}

/** Only the versioned shortcut list is persisted; no selected range or trade state. */
export function parseTokenChartShortcuts(
  raw: string | null,
): readonly TokenChartInterval[] | undefined {
  if (typeof raw !== "string" || !raw || raw.length > maxStoredLength) return;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value)) return;
    const record = value as Record<string, unknown>;
    if (
      Object.keys(record).length !== 2 ||
      !Object.hasOwn(record, "version") ||
      !Object.hasOwn(record, "shortcuts") ||
      record.version !== 1
    )
      return;
    const normalized = normalizeShortcuts(record.shortcuts);
    // Earlier v1 lists allowed more favorites; retain the first three valid
    // canonical choices rather than discarding the user's saved preference.
    return normalized
      ? Object.freeze(normalized.slice(0, MAX_TOKEN_CHART_SHORTCUTS))
      : undefined;
  } catch {
    return;
  }
}

export function serializeTokenChartShortcuts(
  shortcuts: readonly TokenChartInterval[],
): string | undefined {
  const normalized = normalizeShortcuts(shortcuts);
  return normalized && normalized.length <= MAX_TOKEN_CHART_SHORTCUTS
    ? JSON.stringify({ version: 1, shortcuts: normalized })
    : undefined;
}

/** Keep at most three favorites in canonical order; an empty list is valid. */
export function toggleTokenChartShortcut(
  current: readonly TokenChartInterval[],
  interval: TokenChartInterval,
  checked: boolean,
): readonly TokenChartInterval[] {
  const valid = normalizeShortcuts(current);
  const normalized = valid
    ? Object.freeze(valid.slice(0, MAX_TOKEN_CHART_SHORTCUTS))
    : DEFAULT_TOKEN_CHART_SHORTCUTS;
  if (!validInterval(interval) || typeof checked !== "boolean")
    return normalized;
  const chosen = new Set(normalized);
  if (checked) {
    if (chosen.size >= MAX_TOKEN_CHART_SHORTCUTS && !chosen.has(interval))
      return normalized;
    chosen.add(interval);
  } else chosen.delete(interval);
  return Object.freeze(
    TOKEN_CHART_INTERVALS.filter((candidate) => chosen.has(candidate)),
  );
}
