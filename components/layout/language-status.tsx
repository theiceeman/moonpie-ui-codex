"use client";

import { Button } from "@/components/ui/button";
import { localeNames, useLocale } from "./locale-provider";

/** Keeps the checked choice and the copy on screen honest after a lazy-load failure. */
export function LanguageStatus() {
  const { locale, loadingLocale, localeError, retryLocale, t } = useLocale();
  return (
    <div className={loadingLocale || localeError ? "px-2 pt-2" : undefined}>
      <output
        aria-atomic="true"
        aria-live="polite"
        className={`block text-xs leading-relaxed ${localeError && !loadingLocale ? "text-destructive" : "text-muted-foreground"}`}
      >
        {loadingLocale
          ? t("Loading {language}…", { language: localeNames[loadingLocale] })
          : localeError
            ? t("Couldn’t load {language}. Still using {currentLanguage}.", {
                language: localeNames[localeError.locale],
                currentLanguage: localeNames[locale],
              })
            : null}
      </output>
      {localeError && !loadingLocale ? (
        <Button
          className="mt-1"
          onClick={retryLocale}
          size="sm"
          variant="ghost"
        >
          {t("Try again")}
        </Button>
      ) : null}
    </div>
  );
}
