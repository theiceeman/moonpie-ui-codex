"use client";

import { useState } from "react";
import { stableCarouselSlots } from "./stable-carousel-slots";

/** Stable visual order with current records; callers remount when scope changes. */
export function useStableCarouselSlots<T>(
  ranked: readonly T[],
  keyOf: (record: T) => string,
): T[] {
  const rankedKeys = ranked.map(keyOf);
  const signature = JSON.stringify(rankedKeys);
  const [order, setOrder] = useState(() => ({ signature, keys: rankedKeys }));
  const records = stableCarouselSlots(order.keys, ranked, keyOf);
  if (order.signature !== signature) {
    // Guarded render adjustment avoids a stale-order paint or a second effect
    // commit. Values themselves always come from the latest supplied records.
    setOrder({ signature, keys: records.map(keyOf) });
  }
  return records;
}
