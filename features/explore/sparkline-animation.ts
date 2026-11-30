type Coordinate = { x: number | null; y: number | null };

export type SparklineAnimationItem<T> =
  | { status: "matched"; prev: T; next: T }
  | { status: "added"; next: T }
  | { status: "removed"; prev: T };

/**
 * Keep each observed sample, interpolating a new endpoint from its neighbour.
 * Recharts otherwise inserts new points at their final y while the previous
 * endpoint is still moving, producing a transient vertical spike at the tail.
 */
export function interpolateSparkline<T extends Coordinate>(
  items: readonly SparklineAnimationItem<T>[] | null,
  progress: number,
): readonly T[] {
  if (!items) return [];
  const live = items.filter((item) => item.status !== "removed");
  const time = Number.isFinite(progress)
    ? Math.max(0, Math.min(1, progress))
    : 1;
  const matched = live.flatMap((item, index) =>
    item.status === "matched" ? [{ index, point: item.prev }] : [],
  );
  // First render or a disjoint time window has no honest geometry to morph.
  if (time === 1 || !matched.length) return live.map((item) => item.next);
  return live.map((item, index) => {
    const previous =
      item.status === "matched"
        ? item.prev
        : (matched.findLast((entry) => entry.index < index)?.point ??
          matched.find((entry) => entry.index > index)?.point);
    if (
      !previous ||
      previous.x === null ||
      previous.y === null ||
      item.next.x === null ||
      item.next.y === null
    )
      return item.next;
    return {
      ...item.next,
      x: previous.x + (item.next.x - previous.x) * time,
      y: previous.y + (item.next.y - previous.y) * time,
    };
  });
}
