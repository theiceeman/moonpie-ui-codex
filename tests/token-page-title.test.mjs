import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import { tokenPageTitle } from "../lib/token-page-title.ts";

test("tab title uses compact USD market cap with at most two decimals", () => {
  for (const [marketCap, expected] of [
    [420000, "BISCUIT $420K | MoonPie"],
    [5910, "BISCUIT $5.91K | MoonPie"],
    [8838097.81, "BISCUIT $8.84M | MoonPie"],
    [1250000000, "BISCUIT $1.25B | MoonPie"],
    [24.5, "BISCUIT $24.5 | MoonPie"],
  ])
    assert.equal(tokenPageTitle({ symbol: "BISCUIT", marketCap }), expected);
});

test("unknown or unavailable launch caps are omitted without inventing a value", () => {
  assert.equal(tokenPageTitle(), "Token not found | MoonPie");
  for (const marketCap of [undefined, 0, -1, NaN, Infinity, -Infinity])
    assert.equal(tokenPageTitle({ symbol: "NEW", marketCap }), "NEW | MoonPie");
  assert.equal(
    tokenPageTitle({ symbol: "NEW", marketCap: 0.001 }),
    "NEW <$0.01 | MoonPie",
  );
  assert.equal(
    tokenPageTitle({ symbol: "  ", marketCap: 0 }),
    "Token | MoonPie",
  );
});

test("fixture, arrival and launch titles use the current token's USD cap and ticker case", () => {
  const asset = Tokens.find((token) => token.id === "1");
  const bnb = Tokens.find((token) => token.chain === "bnb");
  assert.equal(tokenPageTitle(asset), "DFK $200M | MoonPie");
  assert.equal(tokenPageTitle(bnb), `${bnb.symbol} $8.75M | MoonPie`);
  const arrival = {
    ...asset,
    id: "demo-market-new",
    symbol: "mCAT",
    marketCap: 45000,
  };
  assert.equal(tokenPageTitle(arrival), "mCAT $45K | MoonPie");
  assert.equal(
    tokenPageTitle({ ...arrival, marketCap: 51234 }),
    "mCAT $51.23K | MoonPie",
  );
  assert.equal(
    tokenPageTitle({ ...arrival, id: "demo-launch-new", marketCap: 0 }),
    "mCAT | MoonPie",
  );
});
