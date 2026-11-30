/** Keep the currently visible feed window intact while admitting new local records. */
export function reconcileActivityBuffer<T>({
  current,
  incoming,
  keyOf,
  visibleKeys,
  reset = false,
  limit = 100,
}: {
  current: readonly T[];
  incoming: readonly T[];
  keyOf: (
    record: T,
  ) => string /** Deduplicated left-to-right screen order, including a loop-seam crossing. */;
  visibleKeys: readonly string[];
  reset?: boolean;
  limit?: number;
}): readonly T[] {
  const capacity = Number.isSafeInteger(limit) && limit >= 0 ? limit : 100;
  const nextByKey = new Map<string, T>();
  const nextOrder: string[] = [];
  for (const record of incoming) {
    const key = keyOf(record);
    if (!nextByKey.has(key)) nextOrder.push(key);
    nextByKey.set(key, record);
  }
  const finish = (keys: readonly string[], records: ReadonlyMap<string, T>) => {
    const result = keys.map((key) => records.get(key) as T);
    return result.length === current.length &&
      result.every((record, index) => record === current[index])
      ? current
      : Object.freeze(result);
  };
  if (reset) return finish(nextOrder.slice(0, capacity), nextByKey);

  const previousByKey = new Map<string, T>();
  const previousOrder: string[] = [];
  for (const record of current) {
    const key = keyOf(record);
    if (!previousByKey.has(key)) previousOrder.push(key);
    previousByKey.set(key, record);
  }
  const visible = [...new Set(visibleKeys)].filter((key) =>
    previousByKey.has(key),
  );
  const protectedKeys = new Set(visible);
  const retained = previousOrder.filter(
    (key) => nextByKey.has(key) || protectedKeys.has(key),
  );
  const arrivals = nextOrder.filter((key) => !previousByKey.has(key));
  const records = new Map([...previousByKey, ...nextByKey]);
  if (!visible.length) {
    // New arrivals get retention priority, preserving each admitted sequence's
    // existing order. There is no visible anchor to protect in this case.
    const admitted = arrivals.slice(0, capacity);
    const remaining = capacity - admitted.length;
    return finish(
      [...(remaining ? retained.slice(-remaining) : []), ...admitted],
      records,
    );
  }

  const insertion = retained.indexOf(visible[visible.length - 1]) + 1;
  const ordered = [
    ...retained.slice(0, insertion),
    ...arrivals,
    ...retained.slice(insertion),
  ];

  const kept = new Set(ordered);
  let excess = ordered.length - Math.max(capacity, visible.length);
  const firstVisible = ordered.indexOf(visible[0]);
  // Evict offscreen records behind the left edge first. Across a seam, the
  // protected suffix/prefix remains contiguous and arrivals stay to its right.
  for (let step = 1; excess > 0 && step <= ordered.length; step++) {
    const index = (firstVisible - step + ordered.length) % ordered.length;
    const key = ordered[index];
    if (protectedKeys.has(key)) continue;
    kept.delete(key);
    excess--;
  }
  return finish(
    ordered.filter((key) => kept.has(key)),
    records,
  );
}
