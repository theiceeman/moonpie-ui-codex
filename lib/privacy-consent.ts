export const PRIVACY_STORAGE_KEY = "moonpie-privacy-consent";
export const PRIVACY_CONSENT_VERSION = 1;

export type PrivacyConsent = Readonly<{
  version: typeof PRIVACY_CONSENT_VERSION;
  essential: true;
  analytics: boolean;
  updatedAt: number;
}>;

type ConsentStorage = Pick<Storage, "getItem" | "setItem"> &
  Partial<Pick<Storage, "removeItem">>;

/** Only the current explicit choice can enable optional analytics. */
export function parsePrivacyConsent(
  raw: string | null | undefined,
  now = Date.now(),
): PrivacyConsent | undefined {
  if (!raw || !Number.isFinite(now) || now < 1) return;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== "object" || value === null || Array.isArray(value))
      return;
    const record = value as Record<string, unknown>;
    if (
      Object.keys(record).length !== 4 ||
      !["version", "essential", "analytics", "updatedAt"].every((key) =>
        Object.hasOwn(record, key),
      ) ||
      record.version !== PRIVACY_CONSENT_VERSION ||
      record.essential !== true ||
      typeof record.analytics !== "boolean" ||
      typeof record.updatedAt !== "number" ||
      !Number.isSafeInteger(record.updatedAt) ||
      record.updatedAt < 1 ||
      record.updatedAt > now + 5 * 60_000
    )
      return;
    return Object.freeze({
      version: PRIVACY_CONSENT_VERSION,
      essential: true,
      analytics: record.analytics,
      updatedAt: record.updatedAt,
    });
  } catch {
    return;
  }
}

export function createPrivacyConsent(
  analytics: boolean,
  now = Date.now(),
): PrivacyConsent {
  if (!Number.isSafeInteger(now) || now < 1)
    throw new Error("A valid privacy preference timestamp is required.");
  return Object.freeze({
    version: PRIVACY_CONSENT_VERSION,
    essential: true,
    analytics: analytics === true,
    updatedAt: now,
  });
}

/** A blocked or corrupt browser store always starts with optional analytics off. */
export function readPrivacyConsent(
  storage: Pick<ConsentStorage, "getItem">,
  now = Date.now(),
): PrivacyConsent | undefined {
  try {
    return parsePrivacyConsent(storage.getItem(PRIVACY_STORAGE_KEY), now);
  } catch {
    return;
  }
}

/** The current tab keeps a valid choice even when persistence is unavailable. */
export function savePrivacyConsent(
  storage: Pick<ConsentStorage, "setItem" | "removeItem">,
  analytics: boolean,
  now = Date.now(),
): { consent: PrivacyConsent; persisted: boolean } {
  const consent = createPrivacyConsent(analytics, now);
  try {
    storage.setItem(PRIVACY_STORAGE_KEY, JSON.stringify(consent));
    return { consent, persisted: true };
  } catch {
    if (!consent.analytics) {
      // Quota can block replacement while reads/removal still work. An old grant
      // must not return on reload merely because saving its revocation failed.
      try {
        storage.removeItem?.(PRIVACY_STORAGE_KEY);
      } catch {
        // Fully blocked storage leaves this explicit denial in the current tab.
      }
    }
    return { consent, persisted: false };
  }
}

export function isAnalyticsAllowed(
  consent: PrivacyConsent | null | undefined,
): boolean {
  return (
    consent?.version === PRIVACY_CONSENT_VERSION &&
    consent.essential === true &&
    consent.analytics === true
  );
}
