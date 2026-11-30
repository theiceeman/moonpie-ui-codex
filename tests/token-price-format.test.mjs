import assert from "node:assert/strict";
import { test } from "node:test";
import { formatTokenPrice } from "../lib/token-price-format.ts";

test("five leading decimal zeros stay full; six or more use exact zero-count shorthand", () => {
  assert.equal(formatTokenPrice("0.0000245").display, "$0.0000245");
  assert.equal(formatTokenPrice("0.00000559").display, "$0.00000559");
  assert.equal(formatTokenPrice("0.00000245").display, "$0.00000245");
  assert.equal(formatTokenPrice("0.00000245").compact, false);
  for (const [value, display, zeros] of [
    ["0.000000245", "$0.0₆245", 6],
    ["0.0000000245", "$0.0₇245", 7],
    ["0.0000000000245", "$0.0₁₀245", 10],
  ]) {
    const result = formatTokenPrice(value);
    assert.equal(result.display, display);
    assert.equal(result.full, `$${value}`);
    assert.equal(result.accessible, result.full);
    assert.equal(result.compact, true);
    assert.equal(result.leadingZeros, zeros);
    assert.ok(Object.isFrozen(result));
  }
});

test("scientific notation expands exactly, including signed exponents and supplied trailing precision", () => {
  assert.equal(
    formatTokenPrice("2.450000123456789123e-8").full,
    "$0.00000002450000123456789123",
  );
  assert.equal(formatTokenPrice("2.45e-8").display, "$0.0₇245");
  assert.equal(formatTokenPrice(2.45e-8).display, "$0.0₇245");
  assert.equal(formatTokenPrice("1.2300E+2").full, "$123.00");
  assert.equal(formatTokenPrice("0001.2300").full, "$1.2300");
  assert.equal(formatTokenPrice(".0000024500").full, "$0.0000024500");
  assert.equal(formatTokenPrice("+1e+3").display, "$1,000.00");
  assert.equal(formatTokenPrice(Number.MIN_VALUE).leadingZeros, 323);
});

test("zero, ordinary price precision and invalid values retain honest readable states", () => {
  assert.equal(formatTokenPrice(0).display, "$0.00");
  assert.equal(formatTokenPrice(-0).display, "$0.00");
  assert.equal(formatTokenPrice(0.2).display, "$0.20");
  assert.equal(formatTokenPrice("0.1234567").display, "$0.123457");
  assert.equal(formatTokenPrice("0.001234567").display, "$0.0012346");
  assert.equal(formatTokenPrice("1234.567").display, "$1,234.57");
  assert.equal(formatTokenPrice("1234.567").full, "$1,234.567");
  for (const value of [
    undefined,
    NaN,
    Infinity,
    -Infinity,
    "",
    "   ",
    "1,234",
    "abc",
    "1e999999999",
    "1e-999999999",
    "1".repeat(2049),
  ]) {
    const result = formatTokenPrice(value);
    assert.equal(result.display, "—");
    assert.equal(result.compact, false);
    assert.equal(result.accessible, "Price unavailable");
  }
});

test("display rounding handles carries without corrupting the exact full value", () => {
  assert.equal(formatTokenPrice("0.00000999999").display, "$0.00001");
  assert.equal(formatTokenPrice("0.00000999999").compact, false);
  assert.equal(formatTokenPrice("0.000000999999").display, "$0.000001");
  assert.equal(formatTokenPrice("0.000000999999").compact, false);
  assert.equal(formatTokenPrice("0.0000000999999").display, "$0.0₆1");
  assert.equal(formatTokenPrice("0.0000000999999").leadingZeros, 6);
  assert.equal(formatTokenPrice("0.0000000999999").full, "$0.0000000999999");
  assert.equal(formatTokenPrice("9.999").display, "$10.00");
  assert.equal(formatTokenPrice("0.9999999").display, "$1.00");
  assert.equal(
    formatTokenPrice("0.00000245678", { maximumSignificantDigits: 3 }).display,
    "$0.00000246",
  );
  assert.equal(
    formatTokenPrice("1234.567", { maximumSignificantDigits: 3 }).display,
    "$1,230.00",
  );
});

test("locale currency placement, numeric pair quotes and negative signs remain correct", () => {
  const german = formatTokenPrice("0.0000000245", {
    currency: "EUR",
    locale: "de-DE",
  });
  assert.equal(german.display, "0,0₇245 €");
  assert.equal(german.full, "0,0000000245 €");
  assert.equal(
    formatTokenPrice("1234.5678", { currency: "EUR", locale: "de-DE" }).display,
    "1.234,57 €",
  );
  assert.equal(
    formatTokenPrice("0.0000000245", { currency: null }).display,
    "0.0₇245",
  );
  assert.equal(
    formatTokenPrice("0.0000000245", { currency: null, locale: "de-DE" }).full,
    "0,0000000245",
  );
  assert.equal(formatTokenPrice("-0.0000000245").display, "-$0.0₇245");
  assert.equal(formatTokenPrice("-0.0000000245").full, "-$0.0000000245");
  assert.equal(
    formatTokenPrice("-0.0000000245", { currency: "EUR", locale: "de-DE" })
      .display,
    "-0,0₇245 €",
  );
  assert.equal(
    formatTokenPrice("0.0000000245", { currency: "GBP", locale: "en-GB" })
      .display,
    "£0.0₇245",
  );
});

test("full exact string precision never passes through floating point or display rounding", () => {
  const precise = "0.000000024512345678901234567890123456789";
  assert.equal(formatTokenPrice(precise).display, "$0.0₇24512");
  assert.equal(formatTokenPrice(precise).full, `$${precise}`);
  assert.equal(
    formatTokenPrice("9007199254740993.123456789012345678").full,
    "$9,007,199,254,740,993.123456789012345678",
  );
  assert.equal(
    formatTokenPrice("9007199254740993.123456789012345678").display,
    "$9,007,199,254,740,993.12",
  );
});

test("repeated chart marks reuse bounded locale configuration without reusing price results", () => {
  const Original = Intl.NumberFormat;
  let constructions = 0;
  Intl.NumberFormat = class extends Original {
    constructor(...args) {
      super(...args);
      constructions++;
    }
  };
  try {
    const options = { locale: "fr-FR", currency: "CNY" };
    const first = formatTokenPrice("0.0000000245", options);
    assert.ok(constructions > 0);
    const initial = constructions;
    for (let index = 1; index <= 100; index++) {
      const result = formatTokenPrice(`0.0000000245${index}`, options);
      assert.notEqual(result.full, first.full);
    }
    assert.equal(constructions, initial);
    // Bounded formatting options must not retain every currency ever supplied.
    for (let index = 0; index < 40; index++) {
      const currency = `Q${String.fromCharCode(65 + Math.floor(index / 26))}${String.fromCharCode(65 + (index % 26))}`;
      formatTokenPrice("1", { currency });
    }
    const beforeRevisit = constructions;
    assert.equal(formatTokenPrice("0.0000000245", options).full, first.full);
    assert.ok(constructions > beforeRevisit);
  } finally {
    Intl.NumberFormat = Original;
  }
});
