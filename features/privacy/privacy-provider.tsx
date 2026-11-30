"use client";

import { LockKeyhole, ShieldCheck } from "@solar-icons/react-perf/BoldDuotone";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import {
  createPrivacyConsent,
  isAnalyticsAllowed,
  PRIVACY_STORAGE_KEY,
  type PrivacyConsent,
  readPrivacyConsent,
  savePrivacyConsent,
} from "@/lib/privacy-consent";
import styles from "./privacy.module.css";

const OPEN_PRIVACY_EVENT = "moonpie-open-cookie-preferences";

export function openCookiePreferences() {
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event(OPEN_PRIVACY_EVENT));
}

type PrivacyState = {
  ready: boolean;
  essentialAllowed: true;
  analyticsAllowed: boolean;
  consent?: PrivacyConsent;
  persisted: boolean;
  openPreferences: () => void;
};

const PrivacyContext = createContext<PrivacyState>({
  ready: false,
  essentialAllowed: true,
  analyticsAllowed: false,
  persisted: false,
  openPreferences: openCookiePreferences,
});

export function usePrivacyConsent() {
  return useContext(PrivacyContext);
}

/** An adapter must return its shutdown function; revocation runs that cleanup. */
export function useConsentedAnalytics(start: () => () => void) {
  const { ready, analyticsAllowed } = usePrivacyConsent();
  useEffect(() => {
    if (!ready || !analyticsAllowed) return;
    return start();
  }, [ready, analyticsAllowed, start]);
}

/** One global provider, independent from account identity and route demo state. */
export function PrivacyProvider({
  children,
  defer = false,
}: {
  children: ReactNode /** Delay banner/preferences while the first-visit welcome is being shown. */;
  defer?: boolean;
}) {
  const { t } = useLocale();
  const animation = useOptionalAnimationPreferences();
  const [ready, setReady] = useState(false);
  const [consent, setConsent] = useState<PrivacyConsent>();
  const [persisted, setPersisted] = useState(false);
  const [open, setOpen] = useState(false);
  const [draftAnalytics, setDraftAnalytics] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const pendingOpen = useRef(false);
  const id = useId();

  useEffect(() => {
    function sync() {
      let next: PrivacyConsent | undefined;
      try {
        next = readPrivacyConsent(window.localStorage);
      } catch {
        // Accessing the storage object itself can be blocked by the browser.
      }
      setConsent(next);
      setPersisted(Boolean(next));
      setDraftAnalytics(isAnalyticsAllowed(next));
      setReady(true);
    }
    sync();
    const changed = (event: StorageEvent) => {
      if (event.key === PRIVACY_STORAGE_KEY || event.key === null) sync();
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);

  const openPreferences = useCallback(() => {
    if (defer || !ready) {
      pendingOpen.current = true;
      return;
    }
    returnFocusRef.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setDraftAnalytics(isAnalyticsAllowed(consent));
    setOpen(true);
  }, [consent, defer, ready]);

  useEffect(() => {
    window.addEventListener(OPEN_PRIVACY_EVENT, openPreferences);
    return () =>
      window.removeEventListener(OPEN_PRIVACY_EVENT, openPreferences);
  }, [openPreferences]);

  useEffect(() => {
    if (ready && !defer && pendingOpen.current) {
      pendingOpen.current = false;
      openPreferences();
    }
  }, [ready, defer, openPreferences]);

  const saveChoice = useCallback((analytics: boolean) => {
    let next: ReturnType<typeof savePrivacyConsent>;
    try {
      next = savePrivacyConsent(window.localStorage, analytics);
    } catch {
      next = { consent: createPrivacyConsent(analytics), persisted: false };
    }
    setConsent(next.consent);
    setPersisted(next.persisted);
    setDraftAnalytics(analytics);
    setAnnouncement(
      next.persisted
        ? "Your privacy choices are saved."
        : "Your choice applies to this tab. Browser storage is unavailable.",
    );
    setOpen(false);
  }, []);

  const value = useMemo<PrivacyState>(
    () => ({
      ready,
      essentialAllowed: true,
      analyticsAllowed: ready && isAnalyticsAllowed(consent),
      consent,
      persisted,
      openPreferences,
    }),
    [ready, consent, persisted, openPreferences],
  );

  return (
    <PrivacyContext.Provider value={value}>
      {children}
      {ready && !consent && !defer && !open && (
        <section
          aria-labelledby={`${id}-banner-title`}
          className={styles.banner}
          data-motion-disabled={
            animation?.allowed("entrances") === false || undefined
          }
          data-privacy-banner
        >
          <div className={styles.bannerHeading}>
            <ShieldCheck aria-hidden="true" className={styles.icon} size={24} />
            <h2 id={`${id}-banner-title`}>{t("Your privacy, your choice")}</h2>
          </div>
          <p>
            {t(
              "Essential storage keeps MoonPie working and remembers your preferences. Optional analytics help us improve the experience, only if you allow them.",
            )}
          </p>
          <div className={styles.bannerActions}>
            <Button
              className={styles.choiceButton}
              onClick={() => saveChoice(false)}
              size="sm"
              variant="outline"
            >
              {t("Essential only")}
            </Button>
            <Button
              className={styles.choiceButton}
              onClick={() => saveChoice(true)}
              size="sm"
              variant="outline"
            >
              {t("Allow analytics")}
            </Button>
            <Button
              className={styles.customizeButton}
              data-privacy-customize
              onClick={openPreferences}
              size="sm"
              variant="ghost"
            >
              {t("Customize")}
            </Button>
          </div>
        </section>
      )}
      <Dialog onOpenChange={setOpen} open={open && !defer}>
        <DialogContent
          className={styles.preferences}
          finalFocus={() => {
            if (returnFocusRef.current?.isConnected)
              return returnFocusRef.current;
            return (
              document.querySelector<HTMLElement>("[data-privacy-customize]") ??
              document.querySelector<HTMLElement>("main button") ??
              true
            );
          }}
          initialFocus={titleRef}
          mobileSheet
        >
          <div className={styles.preferencesHeader}>
            <div>
              <span className={styles.eyebrow}>{t("Privacy")}</span>
              <DialogTitle ref={titleRef} tabIndex={-1}>
                {t("Cookie preferences")}
              </DialogTitle>
            </div>
            <DialogClose
              render={
                <OverlayCloseButton
                  aria-label={t("Close cookie preferences")}
                />
              }
            />
          </div>
          <div className={styles.preferencesBody}>
            <DialogDescription className={styles.intro}>
              {t(
                "Choose how MoonPie uses browser storage. You can change this choice at any time from Cookie preferences.",
              )}
            </DialogDescription>
            <section
              aria-labelledby={`${id}-essential-title`}
              className={styles.category}
            >
              <div className={styles.categoryHeading}>
                <h3 id={`${id}-essential-title`}>{t("Essential")}</h3>
                <span className={styles.required}>
                  <LockKeyhole aria-hidden="true" size={14} />
                  {t("Always active")}
                </span>
              </div>
              <p>
                {t(
                  "Needed for core functions such as your language, appearance and privacy preferences. These cannot be switched off here.",
                )}
              </p>
            </section>
            <section
              aria-labelledby={`${id}-analytics-title`}
              className={styles.category}
            >
              <label className={styles.analyticsLabel}>
                <span id={`${id}-analytics-title`}>{t("Analytics")}</span>
                <span className={styles.switch}>
                  <input
                    aria-checked={draftAnalytics}
                    aria-describedby={`${id}-analytics-description`}
                    aria-label={t("Allow analytics")}
                    checked={draftAnalytics}
                    onChange={(event) =>
                      setDraftAnalytics(event.currentTarget.checked)
                    }
                    role="switch"
                    type="checkbox"
                  />

                  <span aria-hidden="true" className={styles.switchTrack} />
                </span>
              </label>
              <p id={`${id}-analytics-description`}>
                {t(
                  "Optional usage measurement to understand which pages and features are helpful. Analytics stay off until you allow them.",
                )}
              </p>
            </section>
            {consent && !persisted && (
              <output className={styles.storageNotice}>
                {t(
                  "Your choice applies to this tab. Browser storage is unavailable.",
                )}
              </output>
            )}
          </div>
          <div className={styles.preferencesActions}>
            <Button
              className={styles.saveButton}
              onClick={() => saveChoice(draftAnalytics)}
              size="sm"
            >
              {t("Save choices")}
            </Button>
            <Button
              className={styles.essentialButton}
              onClick={() => saveChoice(false)}
              size="sm"
              variant="outline"
            >
              {t("Essential only")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <output aria-live="polite" className="sr-only">
        {announcement ? t(announcement) : ""}
      </output>
    </PrivacyContext.Provider>
  );
}
