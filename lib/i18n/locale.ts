export const locales = ["en", "de", "es", "pt", "ko", "zh-Hans", "fr"] as const;
export type Locale = (typeof locales)[number];
export type LocalePreference = Locale | "auto";
export const LOCALE_STORAGE_KEY = "moonpie-locale";
export const localeNames: Record<Locale, string> = {
  en: "English",
  de: "Deutsch",
  es: "Español",
  pt: "Português",
  ko: "한국어",
  "zh-Hans": "简体中文",
  fr: "Français",
};

/** Match whole language tags; do not misidentify traditional Chinese as simplified. */
export function supportedLocale(value: unknown): Locale | undefined {
  if (typeof value !== "string") return;
  const tag = value.trim().replaceAll("_", "-").toLowerCase();
  if (!/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(tag)) return;
  const [language, ...parts] = tag.split("-");
  if (language === "zh") {
    if (parts.includes("hant")) return;
    if (parts.includes("hans")) return "zh-Hans";
    if (parts.some((part) => ["tw", "hk", "mo"].includes(part))) return;
    return "zh-Hans";
  }
  return locales.find((locale) => locale === language);
}

export function resolveLocale(
  saved: unknown,
  browserLanguages: readonly string[] = [],
): { locale: Locale; preference: LocalePreference } {
  const explicit = supportedLocale(saved);
  if (explicit) return { locale: explicit, preference: explicit };
  for (const language of browserLanguages) {
    const locale = supportedLocale(language);
    if (locale) return { locale, preference: "auto" };
  }
  return { locale: "en", preference: "auto" };
}

export type MessageValues = Record<string, string | number>;
export type Catalog = Readonly<Record<string, string>>;

/** Substitute data only after lookup; never interpret user values as message keys. */
export function translate(
  catalog: Catalog | undefined,
  message: string,
  values?: MessageValues,
): string {
  const key = message.trim();
  // Legacy pure validators return English strings; localize their parameterized
  // messages at the presentation boundary without translating the parameter data.
  const precision = /^Use up to (\d+) decimal places\.$/.exec(key);
  const unavailableProvider = /^([^\n]+) was not found in this browser\.$/.exec(
    key,
  );
  const lookup = precision
    ? "Use up to {decimals} decimal places."
    : unavailableProvider
      ? "{wallet} was not found in this browser."
      : key;
  const resolvedValues: MessageValues | undefined = precision
    ? { decimals: precision[1], ...values }
    : unavailableProvider
      ? { wallet: unavailableProvider[1], ...values }
      : values;
  const translated =
    catalog && Object.hasOwn(catalog, lookup)
      ? message.slice(0, message.length - message.trimStart().length) +
        catalog[lookup] +
        message.slice(message.trimEnd().length)
      : lookup === key
        ? message
        : message.slice(0, message.length - message.trimStart().length) +
          lookup +
          message.slice(message.trimEnd().length);
  return resolvedValues
    ? translated.replace(/\{([a-zA-Z]\w*)\}/g, (match, key: string) =>
        Object.hasOwn(resolvedValues, key)
          ? String(resolvedValues[key])
          : match,
      )
    : translated;
}
