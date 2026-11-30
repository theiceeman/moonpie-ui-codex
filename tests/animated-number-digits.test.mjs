import assert from "node:assert/strict";
import { test } from "node:test";
import { tokenizeAnimatedNumber } from "../lib/animated-number-digits.ts";

const digits = (value, options) =>
  tokenizeAnimatedNumber(value, options).filter((token) => token.digit);
const changed = (before, after, options) => {
  const previous = new Map(
    digits(before, options).map((token) => [token.key, token.text]),
  );
  return digits(after, options).filter(
    (token) =>
      previous.has(token.key) && previous.get(token.key) !== token.text,
  );
};
const checkReconstruction = (value, options) => {
  const tokens = tokenizeAnimatedNumber(value, options);
  assert.equal(tokens.map((token) => token.text).join(""), value);
  assert.equal(new Set(tokens.map((token) => token.key)).size, tokens.length);
  return tokens;
};

test("only changed integer or fraction places differ; stable zeros stay static", () => {
  assert.deepEqual(
    changed("200", "300").map((token) => token.text),
    ["3"],
  );
  assert.deepEqual(
    changed("0.00167", "0.00168").map((token) => token.text),
    ["8"],
  );
  assert.deepEqual(
    changed("$200.00", "$300.00").map((token) => token.text),
    ["3"],
  );
  assert.equal(changed("$200.00", "$200.00").length, 0);
});

test("integer magnitude keys align from the right through 99/100 and grouping", () => {
  const before = digits("99");
  const after = digits("100");
  assert.equal(before[0].key, after[1].key);
  assert.equal(before[1].key, after[2].key);
  assert.equal(after[0].key, "number:0:unit:integer:2");
  assert.deepEqual(
    changed("999", "1,000").map((token) => token.text),
    ["0", "0", "0"],
  );
  checkReconstruction("$1,234,567.89");
});

test("currency, signs, grouping, decimals, units and percentages are static tokens", () => {
  const tokens = checkReconstruction("-$1,234.50 (+3.2%)");
  assert.equal(
    tokens
      .filter((token) => token.digit)
      .map((token) => token.text)
      .join(""),
    "12345032",
  );
  assert.equal(
    tokens
      .filter((token) => !token.digit)
      .map((token) => token.text)
      .join(""),
    "-$,. (+.%)",
  );
  assert.deepEqual(
    changed("-$200.00", "-$300.00").map((token) => token.text),
    ["3"],
  );
  assert.equal(changed("$200", "-$200").length, 0);
  const before = tokenizeAnimatedNumber("$999.50%");
  const after = tokenizeAnimatedNumber("$1,000.50%");
  for (const text of ["$", ".", "%"])
    assert.equal(
      before.find((token) => token.text === text).key,
      after.find((token) => token.text === text).key,
    );
});

test("multiple numeric segments keep distinct integer and fraction identities", () => {
  const tokens = checkReconstruction("$1.25 (+3%)");
  assert.deepEqual(
    tokens.filter((token) => token.digit).map((token) => token.key),
    [
      "number:0:unit:integer:0",
      "number:0:unit:fraction:1",
      "number:0:unit:fraction:2",
      "number:1:unit:integer:0",
    ],
  );
  assert.deepEqual(
    changed("$1.25 (+3%)", "$1.26 (+4%)").map((token) => token.text),
    ["6", "4"],
  );
});

test("signed P&L updates retain plus, currency, stable zeros and percentage places", () => {
  const before = checkReconstruction("+$200.00 (+10.00%)");
  const after = checkReconstruction("+$300.00 (+10.01%)");
  assert.deepEqual(
    changed("+$200.00 (+10.00%)", "+$300.00 (+10.01%)").map((token) => [
      token.key,
      token.text,
    ]),
    [
      ["number:0:unit:integer:2", "3"],
      ["number:1:unit:fraction:2", "1"],
    ],
  );
  for (const token of before.filter((token) => !token.digit))
    assert.deepEqual(
      after.find((next) => next.key === token.key),
      token,
    );
  assert.deepEqual(
    changed("−$0.01 (−0.01%)", "−$0.02 (−0.02%)").map((token) => token.text),
    ["2", "2"],
  );
  assert.equal(changed("+$0.00 (+0.00%)", "−$0.00 (−0.00%)").length, 0);
});

test("compact scale contexts do not pair unrelated K/M digits", () => {
  assert.deepEqual(
    changed("1.23K", "1.24K").map((token) => token.text),
    ["4"],
  );
  assert.equal(
    new Set(digits("1.23K").map((token) => token.key)).has(
      digits("1.23M")[0].key,
    ),
    false,
  );
  assert.ok(
    tokenizeAnimatedNumber("1.23K").some(
      (token) => token.text === "K" && !token.digit,
    ),
  );
  assert.equal(digits("1.23K")[0].key, digits("1.23 K")[0].key);
});

test("explicit locale controls decimal/group identities without guessing ambiguous commas", () => {
  const english = digits("1,234");
  const german = digits("1,234", { locale: "de-DE" });
  assert.ok(english.every((token) => token.key.includes(":integer:")));
  assert.equal(
    german.filter((token) => token.key.includes(":fraction:")).length,
    3,
  );
  assert.deepEqual(
    changed("1.234,50 €", "1.234,51 €", { locale: "de-DE" }).map(
      (token) => token.text,
    ),
    ["1"],
  );
  checkReconstruction("1\u202f234,50 €", { locale: "fr-FR" });
  assert.deepEqual(
    changed("١٬٢٣٤٫٥٠", "١٬٢٣٤٫٥١", { locale: "ar-EG" }).map(
      (token) => token.text,
    ),
    ["١"],
  );
  checkReconstruction("١٬٢٣٤٫٥٠", { locale: "ar-EG" });
});

test("tiny-price subscripts are static metadata and tail places retain actual significance", () => {
  const tokens = checkReconstruction("$0.0₇245");
  assert.ok(tokens.some((token) => !token.digit && token.text === "₇"));
  assert.deepEqual(
    digits("$0.0₇245")
      .slice(-3)
      .map((token) => token.key),
    [
      "number:0:unit:fraction:8",
      "number:0:unit:fraction:9",
      "number:0:unit:fraction:10",
    ],
  );
  assert.deepEqual(
    changed("$0.0₇245", "$0.0₇246").map((token) => token.text),
    ["6"],
  );
  assert.equal(digits("0.0₁₂34").at(-1).key, "number:0:unit:fraction:14");
  const ordinary = new Map(
    digits("0.0000000245").map((token) => [token.key, token.text]),
  );
  for (const token of digits("0.0₇245"))
    assert.equal(ordinary.get(token.key), token.text);
});

test("empty, unavailable and nonnumeric strings remain exact static content", () => {
  for (const value of [
    "",
    "—",
    "Unavailable",
    "90+",
    "+0",
    "0.00",
    "0.0₀245",
    "Trade pending",
  ])
    checkReconstruction(value);
  assert.deepEqual(tokenizeAnimatedNumber("Unavailable"), [
    { key: "literal:0", text: "Unavailable", digit: false },
  ]);
  const tokens = checkReconstruction("123.45", { locale: "invalid_locale" });
  assert.ok(Object.isFrozen(tokens) && Object.isFrozen(tokens[0]));
});
