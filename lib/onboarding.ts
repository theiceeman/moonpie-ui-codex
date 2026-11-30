export const ONBOARDING_VERSION = "moonpie-v2-2026-10";
export const ONBOARDING_STORAGE_KEY = "moonpie-onboarding";
export const OPEN_ONBOARDING_EVENT = "moonpie:open-onboarding";

export const onboardingSections = [
  "welcome",
  "whats-new",
  "get-started",
] as const;

export type OnboardingSection = (typeof onboardingSections)[number];

export function onboardingSection(value: unknown): OnboardingSection {
  return onboardingSections.includes(value as OnboardingSection)
    ? (value as OnboardingSection)
    : "welcome";
}

/** A first-visit record means this version was explicitly dismissed or completed. */
export function hasCompletedOnboarding(value: string | null): boolean {
  if (!value) return false;
  try {
    const record: unknown = JSON.parse(value);
    if (!record || typeof record !== "object") return false;
    const { version, completedAt } = record as Record<string, unknown>;
    return (
      version === ONBOARDING_VERSION &&
      typeof completedAt === "number" &&
      Number.isFinite(completedAt) &&
      completedAt >= 0
    );
  } catch {
    return false;
  }
}

export function onboardingCompletionRecord(completedAt = Date.now()): string {
  if (!Number.isFinite(completedAt) || completedAt < 0)
    throw new Error("A valid onboarding completion time is required.");
  return JSON.stringify({ version: ONBOARDING_VERSION, completedAt });
}

/** Shared entry point for launchpad and Bridge help menus; no wallet action. */
export function openOnboarding(section: OnboardingSection = "welcome"): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(OPEN_ONBOARDING_EVENT, {
      detail: { section: onboardingSection(section) },
    }),
  );
}
