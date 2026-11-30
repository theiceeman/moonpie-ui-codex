import assert from "node:assert/strict";
import { test } from "node:test";
import { translate } from "../lib/i18n/locale.ts";
import {
  initialLocaleState,
  loadLocaleState,
} from "../lib/i18n/locale-state.ts";

test("a pending language request leaves the working choice and translated copy intact", async () => {
  const catalog = Object.freeze({ Welcome: "Bienvenue" });
  const current = Object.freeze({
    locale: "fr",
    preference: "fr",
    catalog,
    ready: true,
  });
  let finish;
  const pending = loadLocaleState(
    current,
    { locale: "zh-Hans", preference: "zh-Hans" },
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  assert.equal(current.preference, "fr");
  assert.equal(translate(current.catalog, "Welcome"), "Bienvenue");
  finish({ Welcome: "欢迎" });
  const result = await pending;
  assert.equal(result.loaded, true);
  assert.equal(result.state.preference, "zh-Hans");
  assert.equal(translate(result.state.catalog, "Welcome"), "欢迎");
});

test("a rejected manual change cannot advertise or persist the failed choice", async () => {
  const catalog = Object.freeze({ Welcome: "Bienvenue" });
  const current = Object.freeze({
    locale: "fr",
    preference: "fr",
    catalog,
    ready: true,
  });
  const result = await loadLocaleState(
    current,
    { locale: "zh-Hans", preference: "zh-Hans" },
    async () => {
      throw new Error("chunk unavailable");
    },
  );
  assert.equal(result.loaded, false);
  assert.equal(result.state.locale, "fr");
  assert.equal(result.state.preference, "fr");
  assert.equal(result.state.catalog, catalog);
  assert.equal(result.state.ready, true);
  assert.equal(result.state.error.locale, "zh-Hans");
  assert.equal(translate(result.state.catalog, "Welcome"), "Bienvenue");
});

test("an initial saved-language failure exposes usable English with an honest checked choice", async () => {
  const selection = { locale: "zh-Hans", preference: "zh-Hans" };
  const result = await loadLocaleState(
    initialLocaleState,
    selection,
    async () => {
      throw new Error("offline");
    },
  );
  assert.equal(result.loaded, false);
  assert.equal(result.state.ready, true);
  assert.equal(result.state.locale, "en");
  assert.equal(result.state.preference, "en");
  assert.deepEqual(result.state.error, selection);
  assert.equal(translate(result.state.catalog, "Welcome"), "Welcome");
});

test("a successful retry clears failure and only then activates automatic selection", async () => {
  const previous = {
    locale: "en",
    preference: "en",
    ready: true,
    error: { locale: "fr", preference: "auto" },
  };
  const result = await loadLocaleState(
    previous,
    { locale: "fr", preference: "auto" },
    async () => ({ Welcome: "Bienvenue" }),
  );
  assert.equal(result.loaded, true);
  assert.equal(result.state.locale, "fr");
  assert.equal(result.state.preference, "auto");
  assert.equal(result.state.error, undefined);
  const english = await loadLocaleState(
    result.state,
    { locale: "en", preference: "en" },
    async () => undefined,
  );
  assert.equal(english.loaded, true);
  assert.equal(english.state.catalog, undefined);
  assert.equal(english.state.error, undefined);
});
