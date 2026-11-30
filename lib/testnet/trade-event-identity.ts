type TradeLocation = Readonly<{ logIndex?: string; blockNumber?: string }>;

function decimalQuantity(value: unknown, max: bigint) {
  const text =
    typeof value === "number" && Number.isSafeInteger(value)
      ? String(value)
      : value;
  return typeof text === "string" &&
    /^(?:0|[1-9]\d{0,19})$/.test(text) &&
    BigInt(text) <= max
    ? text
    : undefined;
}

/** The older indexer omits both fields or returns them as null. */
export function parseTestnetTradeLocation(
  log: unknown,
  block: unknown,
): TradeLocation | undefined {
  const logIndex = decimalQuantity(log, BigInt(2_147_483_647));
  const blockNumber = decimalQuantity(block, BigInt("18446744073709551615"));
  if (
    (log != null && logIndex === undefined) ||
    (block != null && blockNumber === undefined)
  )
    return;
  return {
    ...(logIndex !== undefined ? { logIndex } : {}),
    ...(blockNumber !== undefined ? { blockNumber } : {}),
  };
}

/** Prefer later copies of exact events; a hash-only receipt is a fallback, not another fill. */
export function mergeTestnetTradeEvents<Row extends TradeLocation>(
  rows: readonly Row[],
  transactionKey: (row: Row) => string,
  fallbackKey = transactionKey,
) {
  const byKey = new Map<string, Row>();
  const exactFallbacks = new Set<string>();
  for (const row of rows) {
    const fallback = fallbackKey(row);
    if (row.logIndex === undefined) byKey.set(fallback, row);
    else {
      exactFallbacks.add(fallback);
      byKey.set(`${transactionKey(row)}:${row.logIndex}`, row);
    }
  }
  return [...byKey].filter(
    ([key, row]) => row.logIndex !== undefined || !exactFallbacks.has(key),
  );
}
