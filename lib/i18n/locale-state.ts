import type { Catalog, Locale, LocalePreference } from "./locale.ts";

export type LocaleSelection = Readonly<{
  locale: Locale;
  preference: LocalePreference;
}>;

export type LoadedLocaleState = LocaleSelection & {
  catalog?: Catalog;
  ready: boolean;
  error?: LocaleSelection;
};

export const initialLocaleState: LoadedLocaleState = {
  locale: "en",
  preference: "auto",
  ready: false,
};

/** A choice becomes active only with its catalog. Failed loads retain working copy. */
export async function loadLocaleState(
  previous: LoadedLocaleState,
  selection: LocaleSelection,
  load: (locale: Locale) => Promise<Catalog | undefined>,
): Promise<{ state: LoadedLocaleState; loaded: boolean }> {
  try {
    const catalog = await load(selection.locale);
    return { state: { ...selection, catalog, ready: true }, loaded: true };
  } catch {
    return {
      state: previous.ready
        ? { ...previous, error: selection }
        : { locale: "en", preference: "en", ready: true, error: selection },
      loaded: false,
    };
  }
}
