import assert from "node:assert/strict";
import { test } from "node:test";
import {
  locales,
  resolveLocale,
  supportedLocale,
  translate,
} from "../lib/i18n/locale.ts";

test("browser locale selection follows preference order and falls back to English", () => {
  assert.equal(resolveLocale(null, ["fr-CA", "en-US"]).locale, "fr");
  assert.equal(resolveLocale(null, ["ja-JP", "de-AT", "en"]).locale, "de");
  assert.equal(resolveLocale(null, ["ja-JP", "ar"]).locale, "en");
  assert.deepEqual(resolveLocale(null, []), {
    locale: "en",
    preference: "auto",
  });
  assert.equal(supportedLocale("PT_br"), "pt");
  assert.equal(supportedLocale("ko-KR"), "ko");
  for (const invalid of [null, 42, "", "english", "en<script>", "french"])
    assert.equal(supportedLocale(invalid), undefined);
});

test("explicit language choices override browser detection without coercing unsupported saved values", () => {
  assert.deepEqual(resolveLocale("es", ["fr-FR"]), {
    locale: "es",
    preference: "es",
  });
  assert.deepEqual(resolveLocale("en", ["fr-FR"]), {
    locale: "en",
    preference: "en",
  });
  assert.deepEqual(resolveLocale("invalid", ["fr-FR"]), {
    locale: "fr",
    preference: "auto",
  });
  assert.equal(new Set(locales).size, 7);
});

test("Simplified Chinese matches its script and regions, without advertising traditional support", () => {
  for (const language of ["zh", "zh-CN", "zh-SG", "zh-Hans", "zh-Hans-CN"])
    assert.equal(supportedLocale(language), "zh-Hans");
  for (const language of ["zh-Hant", "zh-TW", "zh-HK", "zh-MO", "zh-Hant-CN"])
    assert.equal(supportedLocale(language), undefined);
  assert.equal(resolveLocale(null, ["zh-Hant", "fr"]).locale, "fr");
});

test("translations substitute original data after lookup and never resolve object prototypes", () => {
  const catalog = { "View {name}": "Voir {name}", Token: "Jeton" };
  assert.equal(
    translate(catalog, "View {name}", { name: "Token" }),
    "Voir Token",
  );
  assert.equal(
    translate(catalog, "Unknown {value}", { value: "0x123" }),
    "Unknown 0x123",
  );
  assert.equal(translate(catalog, "View {name}"), "Voir {name}");
  assert.equal(translate(catalog, "constructor"), "constructor");
  assert.equal(translate(catalog, "__proto__"), "__proto__");
  assert.equal(
    translate(undefined, "{amount} xRWA", { amount: "0.00000559" }),
    "0.00000559 xRWA",
  );
});
