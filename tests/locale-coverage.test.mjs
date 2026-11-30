import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { locales, translate } from "../lib/i18n/locale.ts";

const manifestUrl = new URL("../lib/i18n/messages.json", import.meta.url);
const captionKeys = [
  "Welcome\nTo MoonPie Intelligent Bridge.",
  "Securely bridge from\nEthereum, Base, Arbitrum, BSC,\nBitlayer to Asset Chain.",
];
const chainNames = [
  "Ethereum",
  "Base",
  "Arbitrum",
  "BSC",
  "Bitlayer",
  "Asset Chain",
];

function readJson(url) {
  // Fatal UTF-8 decoding also catches damaged files that JSON.parse may obscure.
  const text = new TextDecoder("utf-8", { fatal: true }).decode(
    readFileSync(url),
  );
  return JSON.parse(text);
}

function requiredMessages() {
  return readJson(manifestUrl);
}

function placeholders(message) {
  return [...message.matchAll(/\{([^{}]+)\}/g)].map((match) => match[1]).sort();
}

function assertReadable(value, context) {
  assert.equal(
    typeof value,
    "string",
    `${context}: translation must be a string`,
  );
  assert.ok(value.trim(), `${context}: translation must not be empty`);
  assert.ok(value.isWellFormed(), `${context}: unpaired Unicode surrogate`);
  assert.ok(
    !value.includes("\u0000") && !value.includes("\uFFFD"),
    `${context}: damaged Unicode text`,
  );
}

test("the required-copy manifest contains unique, readable English messages and critical Bridge/validator copy", () => {
  const required = requiredMessages();
  assert.ok(Array.isArray(required) && required.length > 0);
  assert.equal(
    new Set(required).size,
    required.length,
    "duplicate required keys",
  );
  for (const key of required) {
    assertReadable(key, "English key");
    assert.equal(
      key,
      key.trim(),
      `untrimmed English key: ${JSON.stringify(key)}`,
    );
  }
  for (const critical of [
    ...captionKeys,
    "Connect Wallet",
    "Use up to {decimals} decimal places.",
    "{wallet} was not found in this browser.",
  ]) {
    assert.ok(
      required.includes(critical),
      `required copy missing: ${critical}`,
    );
  }
});

for (const locale of locales.filter((value) => value !== "en")) {
  test(`${locale} covers every required first-party message with intact Unicode and placeholders`, () => {
    const catalog = readJson(
      new URL(`../lib/i18n/catalogs/${locale}.json`, import.meta.url),
    );
    const required = requiredMessages();
    assert.ok(
      catalog && typeof catalog === "object" && !Array.isArray(catalog),
    );
    for (const key of required) {
      assert.ok(Object.hasOwn(catalog, key), `${locale}: missing ${key}`);
      assertReadable(catalog[key], `${locale}: ${key}`);
      assert.deepEqual(
        placeholders(catalog[key]),
        placeholders(key),
        `${locale}: changed placeholders for ${key}`,
      );
    }
    for (const [key, value] of Object.entries(catalog)) {
      assertReadable(key, `${locale} key`);
      assertReadable(value, `${locale}: ${key}`);
      assert.deepEqual(
        placeholders(value),
        placeholders(key),
        `${locale}: changed placeholders for extra catalog entry ${key}`,
      );
    }
  });

  test(`${locale} keeps Bridge caption line structure and source/destination chain brands`, () => {
    const catalog = readJson(
      new URL(`../lib/i18n/catalogs/${locale}.json`, import.meta.url),
    );
    for (const key of captionKeys) {
      assert.ok(
        Object.hasOwn(catalog, key),
        `${locale}: missing typing caption`,
      );
      const translated = catalog[key];
      assert.equal(
        translated.split("\n").length,
        key.split("\n").length,
        `${locale}: typing caption lost its intentional line breaks`,
      );
      assert.ok(translated.split("\n").every((line) => line.trim()));
      assert.equal(
        translated.split("MoonPie").length,
        key.split("MoonPie").length,
      );
    }
    const route = catalog[captionKeys[1]];
    for (const name of chainNames) {
      assert.equal(
        route.split(name).length,
        2,
        `${locale}: ${name} must remain unchanged and appear once`,
      );
    }
  });
}

test("legacy precision errors translate 6, 8 and 18 without altering their actual limits", () => {
  const catalog = {
    "Use up to {decimals} decimal places.":
      "Utilisez au maximum {decimals} décimales.",
    6: "wrong",
    8: "wrong",
    18: "wrong",
  };
  for (const decimals of [6, 8, 18]) {
    const original = `Use up to ${decimals} decimal places.`;
    assert.equal(
      translate(catalog, original),
      `Utilisez au maximum ${decimals} décimales.`,
    );
    assert.equal(translate(undefined, original), original);
  }
});

test("wallet absence localizes the message while leaving provider names and inserted braces untouched", () => {
  const catalog = {
    "{wallet} was not found in this browser.":
      "{wallet} n’a pas été trouvé dans ce navigateur.",
    "Brave Wallet": "must not be used for provider data",
    "{provider}": "must not be translated recursively",
  };
  for (const wallet of [
    "Brave Wallet",
    "OKX Wallet",
    "MetaMask",
    "Brave Wallet {provider}",
  ]) {
    const original = `${wallet} was not found in this browser.`;
    assert.equal(
      translate(catalog, original),
      `${wallet} n’a pas été trouvé dans ce navigateur.`,
    );
    assert.equal(translate(undefined, original), original);
  }
});

test("translation preserves boundary whitespace for exact, interpolated and legacy messages, including English fallback", () => {
  const catalog = {
    Hello: "Bonjour",
    "Value: {amount} {symbol}": "Valeur : {amount} {symbol}",
    "Use up to {decimals} decimal places.":
      "Utilisez au maximum {decimals} décimales.",
    "{wallet} was not found in this browser.":
      "{wallet} est introuvable dans ce navigateur.",
  };
  assert.equal(translate(catalog, " \tHello\n"), " \tBonjour\n");
  assert.equal(
    translate(catalog, "\tValue: {amount} {symbol}  ", {
      amount: 0,
      symbol: "xRWA",
    }),
    "\tValeur : 0 xRWA  ",
  );
  assert.equal(
    translate(catalog, "\n  Use up to 8 decimal places.\t"),
    "\n  Utilisez au maximum 8 décimales.\t",
  );
  assert.equal(
    translate(catalog, "  Brave Wallet was not found in this browser.\n"),
    "  Brave Wallet est introuvable dans ce navigateur.\n",
  );
  for (const original of [
    "\n  Use up to 8 decimal places.\t",
    "  Brave Wallet was not found in this browser.\n",
  ]) {
    assert.equal(translate(undefined, original), original);
  }
});

test("inherited catalog and interpolation properties cannot become translated interface content", () => {
  const catalog = Object.assign(
    Object.create({ Hello: "inherited translation" }),
    {
      "Value: {amount} {constructor}": "Valeur : {amount} {constructor}",
    },
  );
  assert.equal(translate(catalog, "Hello"), "Hello");
  const values = Object.assign(
    Object.create({ constructor: "inherited value" }),
    {
      amount: 0,
    },
  );
  assert.equal(
    translate(catalog, "Value: {amount} {constructor}", values),
    "Valeur : 0 {constructor}",
  );
});
