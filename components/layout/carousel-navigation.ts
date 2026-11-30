/** Edge controls describe one source list, including while its duplicate loops. */
export function carouselEdges(
  offset: number,
  content: number,
  viewport: number,
) {
  const end = Math.max(0, content - viewport);
  const position = Number.isFinite(offset) ? Math.max(0, offset) : 0;
  return {
    previous: end > 1 && position > 1,
    next: end > 1 && position < end - 1,
  };
}

export function carouselStep(
  offset: number,
  direction: number,
  step: number,
  content: number,
  viewport: number,
) {
  const end = Math.max(0, content - viewport);
  const position = Number.isFinite(offset) ? Math.max(0, offset) : 0;
  return Math.max(0, Math.min(end, position + Math.sign(direction) * step));
}
