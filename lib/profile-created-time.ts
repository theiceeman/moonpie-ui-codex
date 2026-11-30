/** Actual creation time wins over the public market simulation's faster clock. */
export function profileCreationAge(
  {
    createdAt,
    illustrativeAge,
  }: { createdAt?: string; illustrativeAge?: number },
  now = Date.now(),
): number | undefined {
  if (createdAt !== undefined) {
    if (typeof createdAt !== "string" || !Number.isFinite(now))
      return undefined;
    const created = Date.parse(createdAt);
    if (
      !Number.isFinite(created) ||
      created > now ||
      new Date(created).toISOString() !== createdAt
    )
      return undefined;
    return Math.floor((now - created) / 1000);
  }
  return Number.isInteger(illustrativeAge) &&
    typeof illustrativeAge === "number" &&
    illustrativeAge >= 0
    ? illustrativeAge
    : undefined;
}
