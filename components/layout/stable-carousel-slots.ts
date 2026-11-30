/**
 * Keep retained identities in their current visual slots. Live rank is a separate
 * value; only departures free slots, filled by incoming records in rank order.
 */
export function stableCarouselSlots<T>(
  previousKeys: readonly string[],
  ranked: readonly T[],
  keyOf: (record: T) => string,
): T[] {
  const current = new Map<string, { record: T }>();
  for (const record of ranked) {
    const key = keyOf(record);
    if (!current.has(key)) current.set(key, { record });
  }
  const previous = new Set(previousKeys);
  const incoming = Array.from(current.keys()).filter(
    (key) => !previous.has(key),
  );
  const result: T[] = [];
  const used = new Set<string>();
  let cursor = 0;
  for (const oldKey of previousKeys) {
    if (used.has(oldKey)) continue;
    const key = current.has(oldKey) ? oldKey : incoming[cursor++];
    const entry = current.get(key);
    if (!entry || used.has(key)) continue;
    used.add(key);
    result.push(entry.record);
  }
  for (const key of incoming.slice(cursor)) {
    const entry = current.get(key);
    if (entry && !used.has(key)) result.push(entry.record);
  }
  return result;
}
