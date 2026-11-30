export type CarouselItemPosition = Readonly<{
  key: string;
  left: number;
  width: number;
}>;

/** Visible identities in actual left-to-right screen order, including the seam. */
export function visibleCarouselKeys(
  items: readonly CarouselItemPosition[],
  offset: number,
  viewportWidth: number,
  trackWidth: number,
  loop: boolean,
): readonly string[] {
  if (
    ![offset, viewportWidth, trackWidth].every(Number.isFinite) ||
    viewportWidth <= 0 ||
    trackWidth <= 0
  )
    return [];
  const copies = loop
    ? [
        ...items,
        ...items.map((item) => ({ ...item, left: item.left + trackWidth })),
      ]
    : items;
  return [
    ...new Set(
      copies
        .filter(
          (item) =>
            item.left + item.width > offset &&
            item.left < offset + viewportWidth,
        )
        .sort((a, b) => a.left - b.left)
        .map((item) => item.key),
    ),
  ];
}

/** Preserve the screen position of a retained visible item as a live track changes. */
export function anchoredCarouselOffset(
  previous: readonly CarouselItemPosition[],
  next: readonly CarouselItemPosition[],
  offset: number,
  viewportWidth: number,
  trackWidth: number,
  loop: boolean,
  previousTrackWidth = trackWidth,
  preferredKey?: string,
) {
  if (!Number.isFinite(trackWidth) || trackWidth <= 0) return 0;
  const safeOffset = Number.isFinite(offset) ? offset : 0;
  const nextByKey = new Map(next.map((item) => [item.key, item]));
  const candidates = loop
    ? [
        ...previous,
        ...previous.map((item) => ({
          ...item,
          left: item.left + previousTrackWidth,
        })),
      ]
    : previous;
  const visible = candidates.filter(
    (item) =>
      item.left + item.width > safeOffset &&
      item.left < safeOffset + viewportWidth &&
      nextByKey.has(item.key),
  );
  const anchor =
    visible.find((item) => item.key === preferredKey) ?? visible[0];
  const retained = anchor && nextByKey.get(anchor.key);
  const result =
    anchor && retained
      ? safeOffset +
        retained.left +
        (anchor.left >= previousTrackWidth && loop ? trackWidth : 0) -
        anchor.left
      : safeOffset;
  return loop
    ? ((result % trackWidth) + trackWidth) % trackWidth
    : Math.max(0, Math.min(result, Math.max(0, trackWidth - viewportWidth)));
}

/** Match the two rendered copies, retaining visible items across a loop seam. */
export function carouselItemMotion(
  previous: CarouselItemPosition,
  next: CarouselItemPosition,
  previousOffset: number,
  nextOffset: number,
  previousTrackWidth: number,
  trackWidth: number,
  loop: boolean,
  viewportWidth: number,
  copy = 0,
): { shift: number; previousCopy: number } | undefined {
  if (
    ![
      previous.left,
      previous.width,
      next.left,
      next.width,
      previousOffset,
      nextOffset,
      viewportWidth,
    ].every(Number.isFinite) ||
    viewportWidth <= 0 ||
    previous.width <= 0 ||
    next.width <= 0
  ) {
    return undefined;
  }

  const visible = (left: number, width: number) =>
    left + width > 0 && left < viewportWidth;
  const previousLeft = previous.left - previousOffset;
  const nextLeft = next.left - nextOffset;

  if (!loop) {
    return copy === 0 &&
      (visible(previousLeft, previous.width) || visible(nextLeft, next.width))
      ? { shift: previousLeft - nextLeft, previousCopy: 0 }
      : undefined;
  }
  if (
    (copy !== 0 && copy !== 1) ||
    !Number.isFinite(previousTrackWidth) ||
    !Number.isFinite(trackWidth) ||
    previousTrackWidth <= 0 ||
    trackWidth <= 0
  ) {
    return undefined;
  }

  const previousCopies = [previousLeft, previousLeft + previousTrackWidth];
  const nextCopies = [nextLeft, nextLeft + trackWidth];
  const previousVisible = previousCopies.map((left) =>
    visible(left, previous.width),
  );
  const nextVisible = nextCopies.map((left) => visible(left, next.width));
  const score = (mapping: readonly number[]) => {
    let retained = 0;
    let distance = 0;
    for (let nextCopy = 0; nextCopy < 2; nextCopy += 1) {
      const previousCopy = mapping[nextCopy];
      if (previousVisible[previousCopy] && nextVisible[nextCopy]) retained += 1;
      distance += Math.abs(previousCopies[previousCopy] - nextCopies[nextCopy]);
    }
    return { retained, distance };
  };
  const sameCopy = [0, 1];
  const swappedCopy = [1, 0];
  const sameScore = score(sameCopy);
  const swappedScore = score(swappedCopy);
  const mapping =
    swappedScore.retained > sameScore.retained ||
    (swappedScore.retained === sameScore.retained &&
      swappedScore.distance < sameScore.distance)
      ? swappedCopy
      : sameCopy;
  const previousCopy = mapping[copy];

  // An unseen clone must not fly through the viewport during an unrelated move.
  return previousVisible[previousCopy] || nextVisible[copy]
    ? {
        shift: previousCopies[previousCopy] - nextCopies[copy],
        previousCopy,
      }
    : undefined;
}
