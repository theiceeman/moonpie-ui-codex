export const ANIMATION_PREFERENCES_KEY = "MoonPie-animation-preferences";
export const animationCategories = [
  "carousels",
  "entrances",
  "updates",
  "scrolling",
] as const;
export type AnimationCategory = (typeof animationCategories)[number];
export type AnimationPreferences = Readonly<Record<AnimationCategory, boolean>>;

export const DEFAULT_ANIMATION_PREFERENCES: AnimationPreferences =
  Object.freeze({
    carousels: true,
    entrances: true,
    updates: true,
    scrolling: true,
  });

/** Preserve the original three choices; new scrolling preferences default on. */
export function parseAnimationPreferences(
  stored: string | null,
): AnimationPreferences | undefined {
  if (!stored) return undefined;
  try {
    const value: unknown = JSON.parse(stored);
    if (!value || typeof value !== "object" || Array.isArray(value))
      return undefined;
    const record = value as Record<string, unknown>;
    if (
      (["carousels", "entrances", "updates"] as const).some(
        (category) => typeof record[category] !== "boolean",
      )
    )
      return undefined;
    if (record.scrolling !== undefined && typeof record.scrolling !== "boolean")
      return undefined;
    return Object.freeze({
      carousels: record.carousels as boolean,
      entrances: record.entrances as boolean,
      updates: record.updates as boolean,
      scrolling: (record.scrolling as boolean | undefined) ?? true,
    });
  } catch {
    return undefined;
  }
}

/** Device accessibility preferences always take priority over saved choices. */
export function animationAllowed(
  preferences: AnimationPreferences,
  category: AnimationCategory,
  systemReducedMotion: boolean,
): boolean {
  return !systemReducedMotion && preferences[category];
}
