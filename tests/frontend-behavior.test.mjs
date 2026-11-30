import assert from "node:assert/strict";
import { test } from "node:test";
import { discoverTokens } from "../lib/token-discovery.ts";
import {
  launchFormSchema,
  MAX_TOKEN_IMAGE_BYTES,
  tokenIdentitySchema,
  tokenImageSchema,
} from "../lib/validations/token-schema.ts";

const tokens = [
  {
    id: "a",
    name: "Moon Cat",
    symbol: "CAT",
    description: "Lunar community",
    owner: "0xABCD",
    marketCap: 200,
    bonded: 100,
    verified: true,
    featured: false,
    createdAt: "2026-10-17T00:00:00Z",
  },
  {
    id: "b",
    name: "Moon Dog",
    symbol: "DOG",
    description: "A dog community",
    owner: "0xEF12",
    marketCap: 500,
    bonded: 30,
    verified: false,
    featured: true,
    createdAt: "2026-10-19T00:00:00Z",
  },
  {
    id: "c",
    name: "Star",
    symbol: "STAR",
    description: "Lunar research",
    owner: "0x3456",
    marketCap: 100,
    bonded: 100,
    verified: true,
    featured: true,
    createdAt: "2026-10-18T00:00:00Z",
  },
];
const ids = (items) => items.map((item) => item.id);

test("search matches names, tickers, descriptions, and addresses without case/edge whitespace", () => {
  for (const [query, expected] of [
    [" MOON ", ["a", "b"]],
    ["cat", ["a"]],
    ["lunar", ["a", "c"]],
    ["0xef12", ["b"]],
    ["missing", []],
  ]) {
    assert.deepEqual(
      ids(discoverTokens(tokens, query, "all", "default")),
      expected,
    );
  }
});

test("categories compose with search and numeric market-cap ordering without mutating the input", () => {
  assert.deepEqual(
    ids(discoverTokens(tokens, "", "featured", "market-cap-desc")),
    ["b", "c"],
  );
  assert.deepEqual(
    ids(discoverTokens(tokens, "", "bonded", "market-cap-asc")),
    ["c", "a"],
  );
  assert.deepEqual(ids(discoverTokens(tokens, "moon", "verified", "default")), [
    "a",
  ]);
  assert.deepEqual(ids(discoverTokens(tokens, "", "new", "default")), [
    "b",
    "c",
    "a",
  ]);
  assert.deepEqual(ids(tokens), ["a", "b", "c"]);
});

test("missing featured and timestamp metadata does not hide or rewrite sample records", () => {
  const originalSamples = tokens.map(
    ({ featured, createdAt, ...token }) => token,
  );
  assert.deepEqual(
    ids(discoverTokens(originalSamples, "", "featured", "default")),
    ["a", "b", "c"],
  );
  assert.deepEqual(ids(discoverTokens(originalSamples, "", "new", "default")), [
    "a",
    "b",
    "c",
  ]);
});

test("a newly created non-featured token cannot hide legacy samples with unknown featured metadata", () => {
  const originalSamples = tokens.map(({ featured, ...token }) => token);
  const local = {
    ...tokens[0],
    id: "local",
    name: "Local launch",
    featured: false,
  };
  const featured = { ...tokens[1], id: "featured", featured: true };
  const mixed = [local, ...originalSamples, featured];
  assert.deepEqual(ids(discoverTokens(mixed, "", "featured", "default")), [
    "a",
    "b",
    "c",
    "featured",
  ]);
  assert.deepEqual(ids(discoverTokens(mixed, "", "all", "default")), [
    "local",
    "a",
    "b",
    "c",
    "featured",
  ]);
  assert.deepEqual(
    ids(discoverTokens(mixed, "local", "featured", "default")),
    [],
  );
});

function valid(mode = "quick") {
  return {
    mode,
    name: "Moon Token",
    symbol: "MOON",
    description: "Moon's community: hello, world!",
    image: new File(["image"], "token.png", { type: "image/png" }),
    socialLinks: { telegram: "", twitter: "", website: "" },
    ...(mode === "quick" ? { liquidityAmount: "" } : { percentage: "50" }),
  };
}

test("both launch modes validate with optional fields blank and natural description punctuation", () => {
  assert.equal(launchFormSchema.safeParse(valid()).success, true);
  assert.equal(launchFormSchema.parse(valid("structured")).percentage, "50");
  assert.equal(
    launchFormSchema.parse({ ...valid(), description: "" }).description,
    "",
  );
});

test("the purchase identity gate stays locked until valid name, ticker and image are all present", () => {
  const identity = valid();
  for (const patch of [
    { name: undefined },
    { name: "   " },
    { name: "Token?" },
    { symbol: undefined },
    { symbol: "" },
    { symbol: "TOO_LONG_123" },
    { image: undefined },
    { image: new File([], "empty.png", { type: "image/png" }) },
    { image: new File(["bad"], "bad.html", { type: "text/html" }) },
  ])
    assert.equal(
      tokenIdentitySchema.safeParse({ ...identity, ...patch }).success,
      false,
    );
  assert.equal(tokenIdentitySchema.safeParse({}).success, false);
});

test("valid identity unlocks both modes without optional text, social links or purchase details", () => {
  for (const mode of ["quick", "structured"]) {
    const values = valid(mode);
    const identity = {
      name: ` ${values.name} `,
      symbol: ` ${values.symbol} `,
      image: values.image,
      description: "",
      socialLinks: {},
    };
    const parsed = tokenIdentitySchema.parse(identity);
    assert.equal(parsed.name, values.name);
    assert.equal(parsed.symbol, values.symbol);
    assert.strictEqual(parsed.image, values.image);
    assert.deepEqual(Object.keys(parsed).sort(), ["image", "name", "symbol"]);
  }
});

test("Quick initial-buy units preserve legacy drafts and reject unknown denominations", () => {
  assert.equal(launchFormSchema.safeParse(valid()).success, true);
  for (const initialBuyUnit of ["payment", "token"])
    assert.equal(
      launchFormSchema.parse({ ...valid(), initialBuyUnit }).initialBuyUnit,
      initialBuyUnit,
    );
  for (const initialBuyUnit of ["USDT", "usd", "", null])
    assert.equal(
      launchFormSchema.safeParse({ ...valid(), initialBuyUnit }).success,
      false,
    );
});

test("required fields, ticker limits, and structured allocation reject invalid values", () => {
  for (const patch of [
    { name: "   " },
    { symbol: "" },
    { symbol: "ABCDEFGHIJK" },
    { image: null },
  ]) {
    assert.equal(
      launchFormSchema.safeParse({ ...valid(), ...patch }).success,
      false,
    );
  }
  assert.equal(
    launchFormSchema.safeParse({ ...valid(), symbol: "ABCDEFGHIJ" }).success,
    true,
  );
  assert.equal(
    launchFormSchema.safeParse({ ...valid("structured"), percentage: "60" })
      .success,
    false,
  );
});

test("Structured allocation requires an explicit supported choice before final validation", () => {
  for (const percentage of ["", undefined, null, "0", "60", 10])
    assert.equal(
      launchFormSchema.safeParse({ ...valid("structured"), percentage })
        .success,
      false,
    );
  for (const percentage of ["10", "20", "30", "40", "50"])
    assert.equal(
      launchFormSchema.parse({ ...valid("structured"), percentage }).percentage,
      percentage,
    );
  const blank = launchFormSchema.safeParse({
    ...valid("structured"),
    percentage: "",
  });
  assert.equal(blank.success, false);
  assert.equal(blank.error.issues[0].message, "Choose a supply allocation.");
});

test("image validation agrees on formats, nonempty content, and the 10 MB boundary", () => {
  assert.equal(
    tokenImageSchema.safeParse(
      new File([new Uint8Array(MAX_TOKEN_IMAGE_BYTES)], "limit.png", {
        type: "image/png",
      }),
    ).success,
    true,
  );
  assert.equal(
    tokenImageSchema.safeParse(
      new File([new Uint8Array(MAX_TOKEN_IMAGE_BYTES + 1)], "large.png", {
        type: "image/png",
      }),
    ).success,
    false,
  );
  assert.equal(
    tokenImageSchema.safeParse(new File([], "empty.png", { type: "image/png" }))
      .success,
    false,
  );
  assert.equal(
    tokenImageSchema.safeParse(
      new File(["text"], "note.txt", { type: "text/plain" }),
    ).success,
    false,
  );
  assert.equal(
    tokenImageSchema.safeParse(
      new File(["<svg/>"], "token.svg", { type: "image/svg+xml" }),
    ).success,
    true,
  );
});

test("optional initial buy accepts decimals, rejects negatives and exponent syntax, and preserves precision", () => {
  for (const amount of ["", "0", ".5", "1.5", "0.1234567890123456789"])
    assert.equal(
      launchFormSchema.safeParse({ ...valid(), liquidityAmount: amount })
        .success,
      true,
    );
  for (const amount of ["-1", "1e3", "NaN", "1,000", "abc"])
    assert.equal(
      launchFormSchema.safeParse({ ...valid(), liquidityAmount: amount })
        .success,
      false,
    );
  assert.equal(
    launchFormSchema.parse({
      ...valid(),
      liquidityAmount: "0.1234567890123456789",
    }).liquidityAmount,
    "0.1234567890123456789",
  );
});

test("social links reject malformed URLs, scripts, and lookalike hosts", () => {
  for (const socialLinks of [
    { telegram: "https://t.me.evil.example/channel" },
    { twitter: "javascript:alert(1)" },
    { website: "not a url" },
    { telegram: "https://t.me/" },
  ]) {
    assert.equal(
      launchFormSchema.safeParse({ ...valid(), socialLinks }).success,
      false,
    );
  }
  assert.equal(
    launchFormSchema.safeParse({
      ...valid(),
      socialLinks: {
        telegram: "https://t.me/moonpie_fun",
        twitter: "https://x.com/MoonPieFun",
        website: "https://example.com",
      },
    }).success,
    true,
  );
});
