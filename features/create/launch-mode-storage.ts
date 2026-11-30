export type LaunchModeSelection = "quick-launch" | "structured-launch";

export const LAUNCH_MODE_STORAGE_KEY = "moonpie:launch-mode:v1";

/** Only the public launch presentation choice is retained here. */
export function parseLaunchMode(
  stored: string | null,
): LaunchModeSelection | undefined {
  if (!stored || stored.length > 256) return undefined;
  try {
    const value: unknown = JSON.parse(stored);
    if (!value || typeof value !== "object" || Array.isArray(value))
      return undefined;
    const record = value as { version?: unknown; mode?: unknown };
    if (record.version !== 1) return undefined;
    return record.mode === "quick-launch" || record.mode === "structured-launch"
      ? record.mode
      : undefined;
  } catch {
    return undefined;
  }
}

export function serializeLaunchMode(mode: LaunchModeSelection): string {
  return JSON.stringify({ version: 1, mode });
}
