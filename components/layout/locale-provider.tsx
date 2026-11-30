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
} from "react";
import { loadCatalog } from "@/lib/i18n/load-catalog";
import {
  LOCALE_STORAGE_KEY,
  type Locale,
  type LocalePreference,
  type MessageValues,
  resolveLocale,
  translate,
} from "@/lib/i18n/locale";
import {
  initialLocaleState,
  type LoadedLocaleState,
  type LocaleSelection,
  loadLocaleState,
} from "@/lib/i18n/locale-state";

export {
  type Locale,
  type LocalePreference,
  localeNames,
  locales,
} from "@/lib/i18n/locale";

const LocaleContext = createContext<{
  locale: Locale;
  preference: LocalePreference;
  ready: boolean;
  loadingLocale?: Locale;
  localeError?: LocaleSelection;
  setLocale: (locale: LocalePreference) => void;
  retryLocale: () => void;
  t: (message: string, values?: MessageValues) => string;
}>({
  locale: "en",
  preference: "auto",
  ready: false,
  setLocale: () => {},
  retryLocale: () => {},
  t: (message, values) => translate(undefined, message, values),
});
export const useLocale = () => useContext(LocaleContext);

/** Shared by every route and portal; English SSR stays identical during hydration. */
export function LocaleProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LoadedLocaleState>(initialLocaleState);
  const workingState = useRef(state);
  const [pending, setPending] = useState<LocaleSelection>();
  const preferenceRef = useRef<LocalePreference>("auto");
  const request = useRef(0);
  const apply = useCallback(async (saved: unknown, persist = false) => {
    const resolved = resolveLocale(
      saved,
      navigator.languages?.length ? navigator.languages : [navigator.language],
    );
    const generation = ++request.current;
    setPending(resolved);
    const previous = workingState.current;
    const result = await loadLocaleState(previous, resolved, loadCatalog);
    if (generation !== request.current) return;
    workingState.current = result.state;
    // Keep initial browser detection recoverable after a failed chunk request.
    // A failed later choice retains the last working detection/manual mode.
    if (result.loaded) preferenceRef.current = result.state.preference;
    else if (!previous.ready) preferenceRef.current = resolved.preference;
    setState(result.state);
    setPending(undefined);
    if (persist && result.loaded) {
      try {
        if (resolved.preference === "auto")
          localStorage.removeItem(LOCALE_STORAGE_KEY);
        else localStorage.setItem(LOCALE_STORAGE_KEY, resolved.preference);
      } catch {
        /* A loaded language remains usable for this visit without storage. */
      }
    }
  }, []);
  useEffect(() => {
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(LOCALE_STORAGE_KEY);
    } catch {
      /* Browser detection works without storage. */
    }
    void apply(saved);
    const sync = (event: StorageEvent) => {
      if (event.key === LOCALE_STORAGE_KEY || event.key === null)
        void apply(event.key === null ? null : event.newValue);
    };
    const browserChanged = () => {
      if (preferenceRef.current === "auto") void apply(null);
    };
    window.addEventListener("storage", sync);
    window.addEventListener("languagechange", browserChanged);
    return () => {
      ++request.current;
      window.removeEventListener("storage", sync);
      window.removeEventListener("languagechange", browserChanged);
    };
  }, [apply]);
  useEffect(() => {
    document.documentElement.lang = state.locale;
  }, [state.locale]);
  const setLocale = useCallback(
    (locale: LocalePreference) => {
      void apply(locale === "auto" ? null : locale, true);
    },
    [apply],
  );
  const retryLocale = useCallback(() => {
    const failed = workingState.current.error;
    if (failed)
      void apply(failed.preference === "auto" ? null : failed.preference, true);
  }, [apply]);
  const t = useCallback(
    (message: string, values?: MessageValues) =>
      translate(state.catalog, message, values),
    [state.catalog],
  );
  const value = useMemo(
    () => ({
      locale: state.locale,
      preference: state.preference,
      ready: state.ready,
      loadingLocale: pending?.locale,
      localeError: state.error,
      setLocale,
      retryLocale,
      t,
    }),
    [
      state.locale,
      state.preference,
      state.ready,
      state.error,
      pending,
      setLocale,
      retryLocale,
      t,
    ],
  );
  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}
