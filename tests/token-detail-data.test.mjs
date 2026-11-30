import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import {
  addMarketToken,
  createMarketSnapshot,
  tickMarket,
} from "../features/demo/market-demo.ts";
import { MARKET_TOKEN_SUPPLY } from "../features/demo/market-economics-demo.ts";
import { tokenChainKey } from "../lib/token-chains.ts";
import {
  demoTokenDetails,
  formatTokenPriceUsd,
} from "../lib/token-detail-data.ts";

test("approved demo tokens share coherent supply/price and distinct chain-qualified fictional contracts", () => {
  const contracts = new Set();
  const modes = new Set();
  for (const token of Tokens) {
    const before = structuredClone(token);
    const data = demoTokenDetails(token);
    assert.equal(data.source, "demo");
    assert.equal(data.totalSupply, MARKET_TOKEN_SUPPLY);
    assert.ok(
      Math.abs(data.priceUsd * Number(data.totalSupply) - token.marketCap) <
        0.000001,
    );
    assert.equal(Number(data.priceUsdExact), data.priceUsd);
    assert.match(data.contractAddress, /^0x[0-9a-f]{40}$/);
    assert.ok(data.explorerHref.endsWith(`/address/${data.contractAddress}`));
    assert.equal(
      data.chain === "bnb"
        ? new URL(data.explorerHref).host
        : "scan.assetchain.org",
      data.chain === "bnb" ? "bscscan.com" : "scan.assetchain.org",
    );
    assert.ok(!contracts.has(data.contractAddress));
    contracts.add(data.contractAddress);
    modes.add(data.launch.mode);
    assert.equal(
      data.launch.creatorAllocationQuantity,
      String(
        (BigInt(data.totalSupply) *
          BigInt(data.launch.creatorAllocationPercent)) /
          100n,
      ),
    );
    assert.equal(data.launch.creationFee, "0");
    assert.ok(data.liquidityUsd > 0);
    assert.equal(data.liquiditySource, "fixture");
    assert.equal(
      demoTokenDetails({ ...token }).contractAddress,
      data.contractAddress,
    );
    assert.deepEqual(token, before);
    for (const link of [...data.socials, ...data.listings])
      assert.equal(new URL(link.href).protocol, "https:");
    assert.ok(data.socials.every((link) => link.label.startsWith("MoonPie")));
    assert.ok(
      data.listings.every((link) => link.label.startsWith("Search on")),
    );
  }
  assert.equal(modes.size, 2);
});

test("public simulation prices and pool liquidity reconcile on both chains as reserves change", () => {
  let snapshot = createMarketSnapshot();
  snapshot = addMarketToken(snapshot, 1000, "assetchain");
  snapshot = addMarketToken(snapshot, 1001, "bnb");
  for (const token of snapshot.tokens.filter((token) =>
    token.id.startsWith("demo-market-"),
  )) {
    const data = demoTokenDetails(token);
    assert.equal(data.launch.mode, "quick");
    assert.equal(data.launch.creatorAllocationPercent, 0);
    assert.equal(data.launch.creatorAllocationQuantity, "0");
  }
  for (let tick = 0; tick < 8; tick++) {
    snapshot = tickMarket(snapshot, 2000 + tick * 1000);
    for (const token of snapshot.tokens) {
      const pool = snapshot.pools[tokenChainKey(token)];
      const data = demoTokenDetails(token, pool);
      assert.ok(Math.abs(data.priceUsd * 1e9 - token.marketCap) < 0.000001);
      assert.equal(data.liquiditySource, "market-pool");
      assert.equal(data.liquidityUsd, Number(pool.usdReserveCents) / 50);
      assert.equal(data.paymentUsdExact, data.chain === "bnb" ? "1" : "0.25");
    }
  }
});

test("local accepted metadata retains mode/socials/checkpoint and never manufactures a live valuation", () => {
  const local = {
    ...Tokens[0],
    id: "demo-launch-50",
    chain: "assetchain",
    marketCap: 0,
    demoDetails: {
      source: "demo-launch",
      checkpointId: "demo-launch-50",
      mode: "structured",
      creatorAllocationPercent: 30,
      socialLinks: {
        website: "https://example.com/project",
        twitter: "javascript:alert(1)",
      },
    },
  };
  const data = demoTokenDetails(local);
  assert.equal(data.checkpointId, local.id);
  assert.notEqual(data.contractAddress, data.checkpointId);
  assert.equal(data.launch.mode, "structured");
  assert.equal(data.launch.creatorAllocationQuantity, "300000000");
  assert.deepEqual(
    data.socials.map((link) => link.href),
    ["https://example.com/project"],
  );
  assert.equal(data.priceUsd, undefined);
  assert.equal(data.liquidityUsd, undefined);
  assert.equal(
    demoTokenDetails({ ...local, demoDetails: undefined }),
    undefined,
  );
  assert.equal(
    demoTokenDetails({
      ...local,
      demoDetails: { ...local.demoDetails, checkpointId: "other" },
    }),
    undefined,
  );
  assert.equal(
    demoTokenDetails({ ...Tokens[0], id: "unknown", chain: "assetchain" }),
    undefined,
  );
  assert.equal(demoTokenDetails({ ...Tokens[0], chain: "bnb" }), undefined);
  assert.equal(
    demoTokenDetails({
      ...Tokens[0],
      marketPreview: {
        chain: "bnb",
        movement: [{ step: 24, movement: Tokens[0].marketCap }],
      },
    }),
    undefined,
  );
  assert.equal(
    demoTokenDetails({
      ...Tokens[0],
      marketPreview: {
        chain: "assetchain",
        movement: [{ step: 24, movement: 1 }],
      },
    }),
    undefined,
  );
});

test("small positive prices remain visible, invalid values are never presented as zero", () => {
  assert.equal(formatTokenPriceUsd(0.2), "$0.20");
  assert.equal(formatTokenPriceUsd(0.00000559), "$0.00000559");
  assert.equal(formatTokenPriceUsd(0.000000245), "$0.0₆245");
  assert.equal(formatTokenPriceUsd(0.0000000245), "$0.0₇245");
  assert.equal(formatTokenPriceUsd(0.00000000001), "$0.0₁₀1");
  assert.equal(formatTokenPriceUsd(Number.NaN), "—");
  assert.equal(formatTokenPriceUsd(undefined), "—");
  assert.equal(formatTokenPriceUsd(-1), "—");
});
