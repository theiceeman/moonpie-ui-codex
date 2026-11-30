import assert from "node:assert/strict";
import { test } from "node:test";
import { accountPortfolioDisplay } from "../lib/account-portfolio.ts";

test("the existing Demo total and 24h comparison preserve exact grouped currency", () => {
  assert.deepEqual(
    accountPortfolioDisplay({
      source: "demo",
      totalUsd: "12345.60",
      previous24hUsd: "12000.00",
    }),
    {
      source: "demo",
      total: "$12,345.60",
      pnl: "+$345.60",
      percentage: "+2.88%",
      direction: "positive",
    },
  );
  assert.equal(
    accountPortfolioDisplay({ source: "demo", totalUsd: "0.00" }),
    undefined,
  );
});

test("an independently verified live total does not need or fabricate personal P&L", () => {
  for (const previous24hUsd of [undefined, "unavailable", "NaN"]) {
    const display = accountPortfolioDisplay({
      source: "live",
      totalUsd: "12345.60",
      previous24hUsd,
    });
    assert.equal(display.total, "$12,345.60");
    assert.equal(display.pnl, undefined);
    assert.equal(display.percentage, undefined);
    assert.equal(display.direction, undefined);
  }
});

test("verified zero and values beyond Number precision remain valid without a fictional comparison", () => {
  assert.equal(
    accountPortfolioDisplay({ source: "live", totalUsd: "0.00" }).total,
    "$0.00",
  );
  assert.equal(
    accountPortfolioDisplay({
      source: "live",
      totalUsd: "999999999999999999999.99",
    }).total,
    "$999,999,999,999,999,999,999.99",
  );
  for (const totalUsd of [undefined, "", "NaN", "-1.00", "100.001", "1,000.00"])
    assert.equal(
      accountPortfolioDisplay({ source: "live", totalUsd }),
      undefined,
    );
});
