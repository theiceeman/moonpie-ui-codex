export type SmoothWheelInput = Readonly<{
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  cancelable: boolean;
  defaultPrevented: boolean;
}>;

export type SmoothScrollSurface = Readonly<{
  overflow: string;
  overscroll: string;
  position: number;
  scrollSize: number;
  clientSize: number;
}>;

export type SmoothScrollAxis = "x" | "y";

/** Shift-wheel maps to horizontal scrolling; browser zoom and handled events stay native. */
export function smoothWheelIntent(
  input: SmoothWheelInput,
  viewport: { width: number; height: number },
): Readonly<{ axis: SmoothScrollAxis; delta: number }> | undefined {
  if (
    !input.cancelable ||
    input.defaultPrevented ||
    input.ctrlKey ||
    input.metaKey ||
    input.altKey ||
    !Number.isFinite(input.deltaX) ||
    !Number.isFinite(input.deltaY)
  )
    return undefined;
  const axis =
    input.shiftKey || Math.abs(input.deltaX) > Math.abs(input.deltaY)
      ? "x"
      : "y";
  const raw = axis === "x" ? input.deltaX || input.deltaY : input.deltaY;
  const size = axis === "x" ? viewport.width : viewport.height;
  const scale =
    input.deltaMode === 1 ? 16 : input.deltaMode === 2 ? Math.max(1, size) : 1;
  const delta = raw * scale;
  return Number.isFinite(delta) && delta !== 0 ? { axis, delta } : undefined;
}

/** Candidates are ordered from the event target out toward the page. */
export function smoothScrollTarget(
  surfaces: readonly SmoothScrollSurface[],
  delta: number,
  pageLocked: boolean,
  axis: SmoothScrollAxis = "y",
): number | "page" | "native" {
  if (!Number.isFinite(delta) || delta === 0) return "native";
  for (let index = 0; index < surfaces.length; index++) {
    const surface = surfaces[index];
    const limit = surface.scrollSize - surface.clientSize;
    if (!/^(auto|scroll|overlay)$/.test(surface.overflow) || limit <= 1)
      continue;
    if (delta > 0 ? surface.position < limit - 1 : surface.position > 1)
      return index;
    if (surface.overscroll === "contain" || surface.overscroll === "none")
      return "native";
  }
  return pageLocked || axis === "x" ? "native" : "page";
}
