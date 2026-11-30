export type BottomNavScrollState = Readonly<{
  lastY: number;
  direction: -1 | 0 | 1;
  distance: number;
  visible: boolean;
}>;

export function createBottomNavScroll(y = 0): BottomNavScrollState {
  return {
    lastY: Number.isFinite(y) ? Math.max(0, y) : 0,
    direction: 0,
    distance: 0,
    visible: true,
  };
}

/** Ignore small reversals: deliberate upward travel shows; downward travel hides. */
export function advanceBottomNavScroll(
  current: BottomNavScrollState,
  y: number,
): BottomNavScrollState {
  if (!Number.isFinite(y)) return current;
  const nextY = Math.max(0, y);
  if (nextY <= 24) return createBottomNavScroll(nextY);
  const delta = nextY - current.lastY;
  if (Math.abs(delta) < 1) return current;
  const direction = delta > 0 ? 1 : -1;
  const distance = Math.min(
    100,
    (direction === current.direction ? current.distance : 0) + Math.abs(delta),
  );
  const visible =
    direction === -1 && distance >= 10
      ? true
      : direction === 1 && nextY > 96 && distance >= 18
        ? false
        : current.visible;
  return { lastY: nextY, direction, distance, visible };
}
