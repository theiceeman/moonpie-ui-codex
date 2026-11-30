"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ANIMATION_PREFERENCES_KEY,
  type AnimationCategory,
  type AnimationPreferences,
  animationAllowed,
  DEFAULT_ANIMATION_PREFERENCES,
  parseAnimationPreferences,
} from "./animation-preferences-storage";

export type {
  AnimationCategory,
  AnimationPreferences,
} from "./animation-preferences-storage";

type AnimationPreferencesState = {
  preferences: AnimationPreferences;
  setPreference: (category: AnimationCategory, enabled: boolean) => void;
  setAll: (enabled: boolean) => void;
  systemReducedMotion: boolean;
  allowed: (category: AnimationCategory) => boolean;
};

const AnimationPreferencesContext =
  createContext<AnimationPreferencesState | null>(null);
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void) {
  const media = window.matchMedia(reducedMotionQuery);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function reducedMotionSnapshot() {
  return window.matchMedia(reducedMotionQuery).matches;
}

function serverReducedMotionSnapshot() {
  return false;
}

export function useOptionalAnimationPreferences() {
  return useContext(AnimationPreferencesContext) ?? undefined;
}

export function useAnimationPreferences() {
  const context = useOptionalAnimationPreferences();
  if (!context)
    throw new Error(
      "useAnimationPreferences requires AnimationPreferencesProvider",
    );
  return context;
}

export function AnimationPreferencesProvider({
  children,
  storageKey = ANIMATION_PREFERENCES_KEY,
}: {
  children: ReactNode /** Standalone products can retain their own presentation choices. */;
  storageKey?: string;
}) {
  // Server and initial hydration use the same defaults; storage is client-only.
  const [preferences, setPreferences] = useState(DEFAULT_ANIMATION_PREFERENCES);
  const currentPreferences = useRef(DEFAULT_ANIMATION_PREFERENCES);
  const systemReducedMotion = useSyncExternalStore(
    subscribeReducedMotion,
    reducedMotionSnapshot,
    serverReducedMotionSnapshot,
  );

  useEffect(() => {
    const apply = (stored: string | null) => {
      const next =
        parseAnimationPreferences(stored) ?? DEFAULT_ANIMATION_PREFERENCES;
      currentPreferences.current = next;
      setPreferences(next);
    };
    try {
      apply(localStorage.getItem(storageKey));
    } catch {
      // Current-tab controls remain available if the browser blocks storage.
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null)
        apply(event.key === null ? null : event.newValue);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [storageKey]);

  const save = useCallback(
    (next: AnimationPreferences) => {
      currentPreferences.current = next;
      setPreferences(next);
      try {
        localStorage.setItem(storageKey, JSON.stringify(next));
      } catch {
        // Saving is optional; the preference still applies in this tab.
      }
    },
    [storageKey],
  );
  const setPreference = useCallback(
    (category: AnimationCategory, enabled: boolean) => {
      save(
        Object.freeze({ ...currentPreferences.current, [category]: enabled }),
      );
    },
    [save],
  );
  const setAll = useCallback(
    (enabled: boolean) => {
      save(
        Object.freeze({
          carousels: enabled,
          entrances: enabled,
          updates: enabled,
          scrolling: enabled,
        }),
      );
    },
    [save],
  );
  const allowed = useCallback(
    (category: AnimationCategory) =>
      animationAllowed(preferences, category, systemReducedMotion),
    [preferences, systemReducedMotion],
  );
  const value = useMemo<AnimationPreferencesState>(
    () => ({
      preferences,
      setPreference,
      setAll,
      systemReducedMotion,
      allowed,
    }),
    [preferences, setPreference, setAll, systemReducedMotion, allowed],
  );
  return (
    <AnimationPreferencesContext.Provider value={value}>
      {children}
    </AnimationPreferencesContext.Provider>
  );
}
