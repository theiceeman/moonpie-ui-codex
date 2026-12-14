import assert from "node:assert/strict";
import { test } from "node:test";
import { tokenHref } from "../lib/record-identity.ts";
import { requireTestnetCreationProfile } from "../lib/testnet/config.ts";
import {
  parseBackendToken,
  parseIndexedMarketRecord,
  projectMarketToken,
  readTestnetMarketPage,
  TESTNET_API_ORIGIN,
  TESTNET_MARKETS,
} from "../lib/testnet/market-api.ts";

const exchange = "0x1111111111111111111111111111111111111111";
const token = "0x2222222222222222222222222222222222222222";
const other = "0x3333333333333333333333333333333333333333";
const creator = "0x4444444444444444444444444444444444444444";
const launchHash = "0x" + "12".repeat(32);
const observedBlock = "0x1234";
const backendId = "9d6d2ffd-d97c-4f79-a818-63a8c56a7abb";

function indexedRow(
  chain = "bnb",
  { profile = TESTNET_MARKETS[chain], ...overrides } = {},
) {
  return {
    backendId,
    chain: profile.apiChain,
    chainId: profile.chainId,
    factory: profile.factory,
    exchangeAddress: exchange,
    tokenAddress: token,
    paymentToken: profile.payment,
    paymentDecimals: 6,
    paymentSymbol: "PAY6",
    decimals: 18,
    name: "Indexed Token",
    symbol: "IND",
    description: "An indexed asset",
    logoUrl: "https://media.example.org/indexed.png",
    creatorAddress: creator,
    creatorName: "LunaApe66",
    creatorImage: "https://media.example.org/creator.png",
    createdAt: "2026-11-02T12:00:00.000Z",
    launchBlockNumber: 4656,
    launchTransactionHash: launchHash,
    bonded: false,
    verified: true,
    priceUsd: 0.006,
    marketCapUsd: 600,
    fdvUsd: 6000,
    curveTargetUsd: 50000,
    curveFundingUsd: 2000,
    liquidityUsd: 0,
    indexed: {
      status: "ready",
      throughBlock: "4660",
      priceChange24hPercent: -5,
      allTimeMarketCapHighUsd: 900,
      allTimeFdvHighUsd: 9000,
      volume24hUsd: 27,
      transactionCount: 3,
    },
    sparkline: [
      { time: 1793620800, priceUsd: 0.005 },
      { time: 1793620860, priceUsd: 0.006 },
    ],
    ...overrides,
  };
}

function mockCatalogue({
  chain = "bnb",
  page = 1,
  rows = [indexedRow(chain)],
  envelope,
  httpStatus = 200,
  indexStatus = "ready",
} = {}) {
  const calls = [];
  return {
    calls,
    async fetcher(url, init) {
      calls.push({ url, init });
      const target = new URL(url);
      assert.equal(target.origin, TESTNET_API_ORIGIN);
      assert.equal(target.pathname, "/api/launchpad/markets");
      assert.equal(
        target.searchParams.get("chain"),
        TESTNET_MARKETS[chain].apiChain,
      );
      assert.equal(target.searchParams.get("page"), String(page));
      assert.equal(target.searchParams.get("perPage"), "50");
      assert.equal(init.method ?? "GET", "GET");
      assert.equal(init.cache, "no-store");
      assert.equal(init.redirect, "error");
      assert.ok(init.signal instanceof AbortSignal);
      assert.equal(new Headers(init.headers).get("authorization"), null);
      return Response.json(
        envelope ?? {
          result: {
            data: rows,
            index: { status: indexStatus, streams: [] },
            meta: {
              total: rows.length,
              currentPage: page,
              perPage: 50,
              lastPage: page,
            },
          },
        },
        { status: httpStatus },
      );
    },
  };
}

test("Asset Chain and BNB public markets use one fixed-origin indexer GET and project indexed statistics", async () => {
  for (const chain of ["assetchain", "bnb"]) {
    const { calls, fetcher } = mockCatalogue({ chain, page: 2 });
    const result = await readTestnetMarketPage(chain, 2, undefined, fetcher);
    assert.equal(calls.length, 1);
    assert.equal(result.chain, chain);
    assert.equal(result.page, 2);
    assert.equal(result.indexStatus, "ready");
    assert.equal(result.omitted, 0);
    const record = result.records[0];
    assert.equal(record.tokenAddress, token);
    assert.equal(record.exchangeAddress, exchange);
    assert.equal(record.blockNumber, "4660");
    assert.equal(record.valuationUsd, 6000);
    assert.equal(record.marketCap, 600);
    assert.equal(record.bonded, 4);
    assert.equal(record.creatorName, "LunaApe66");
    const asset = projectMarketToken(record);
    assert.equal(asset.testnet.volume24hUsd, 27);
    assert.equal(asset.testnet.transactionCount, 3);
    assert.equal(asset.testnet.allTimeValuationHighUsd, 9000);
    assert.equal(asset.testnet.priceChange24hPercent, -5);
    assert.equal(asset.testnet.history.status, "ready");
    assert.equal(asset.testnet.history.data.length, 2);
    assert.equal(asset.testnet.history.data[1].priceUsd, 0.006);
    assert.match(tokenHref(asset), new RegExp(chain + ":" + token));
    assert.equal(asset.testnet.launchBuy, undefined);
    assert.equal(asset.demoDetails, undefined);
  }
});

test("protected indexed rows require the configured factory and original payment asset", () => {
  for (const chain of ["assetchain", "bnb"]) {
    const profile = requireTestnetCreationProfile(chain);
    const record = parseIndexedMarketRecord(
      indexedRow(chain, { profile }),
      chain,
    );
    assert.equal(record.factory, profile.factory.toLowerCase());
    assert.equal(record.paymentToken, profile.payment.toLowerCase());
    assert.throws(
      () =>
        parseIndexedMarketRecord(
          indexedRow(chain, {
            profile,
            paymentToken: other,
          }),
          chain,
        ),
      /payment asset/,
    );
  }
});

test("catalogue rejects wrong chain and ERC20 identity without fallback", async () => {
  const rows = [
    indexedRow("assetchain"),
    indexedRow("bnb", { tokenAddress: undefined }),
    indexedRow("bnb", { tokenAddress: exchange }),
    indexedRow("bnb", { factory: other }),
  ];
  for (const row of rows) {
    const { calls, fetcher } = mockCatalogue({ rows: [row] });
    await assert.rejects(
      readTestnetMarketPage("bnb", 1, undefined, fetcher),
      /No indexed markets/,
    );
    assert.equal(calls.length, 1);
  }
});

test("a launch ahead of the indexer bookmark stays on the explore page", async () => {
  const row = indexedRow("bnb", {
    priceUsd: null,
    marketCapUsd: null,
    fdvUsd: null,
    sparkline: [],
    indexed: {
      status: "syncing",
      throughBlock: 1,
      volume24hUsd: null,
      transactionCount: null,
    },
  });
  const { fetcher } = mockCatalogue({
    rows: [row],
    indexStatus: "syncing",
  });
  const result = await readTestnetMarketPage("bnb", 1, undefined, fetcher);
  assert.equal(result.records.length, 1);
  assert.equal(result.omitted, 0);
  assert.equal(result.records[0].name, "Indexed Token");
  assert.equal(result.records[0].tokenAddress, token);
  assert.equal(result.records[0].blockNumber, "4656");
  assert.equal(result.records[0].priceUsd, undefined);
  assert.equal(result.records[0].marketCap, null);
});

test("valid records survive other bad rows and duplicate rows are counted as omitted", async () => {
  const row = indexedRow();
  const { fetcher } = mockCatalogue({
    rows: [row, { ...row, tokenAddress: undefined }, row],
  });
  const result = await readTestnetMarketPage("bnb", 1, undefined, fetcher);
  assert.equal(result.records.length, 1);
  assert.equal(result.omitted, 2);
  assert.equal(result.total, 3);
});

test("an empty index syncing response stays distinct from a genuine empty catalogue and HTTP error", async () => {
  for (const status of ["pending", "syncing", "ready"]) {
    const { fetcher } = mockCatalogue({ rows: [], indexStatus: status });
    const result = await readTestnetMarketPage("bnb", 1, undefined, fetcher);
    assert.equal(result.total, 0);
    assert.equal(result.indexStatus, status);
  }
  const { fetcher } = mockCatalogue({ httpStatus: 404 });
  await assert.rejects(
    readTestnetMarketPage("bnb", 1, undefined, fetcher),
    /indexer could not be reached/,
  );
});

test("indexer-backed metrics preserve zero while unavailable statistics remain unset", () => {
  const asset = projectMarketToken(
    parseIndexedMarketRecord(
      indexedRow("bnb", {
        marketCapUsd: 0,
        fdvUsd: null,
        priceUsd: null,
        paymentSymbol: null,
        sparkline: [],
        indexed: {
          status: "pending",
          throughBlock: null,
          volume24hUsd: 0,
          transactionCount: null,
        },
      }),
      "bnb",
    ),
  );
  assert.equal(asset.testnet.valuationUsd, 0);
  assert.equal(asset.testnet.volume24hUsd, 0);
  assert.equal(asset.testnet.transactionCount, undefined);
  assert.equal(asset.testnet.priceChange24hPercent, undefined);
  assert.equal(asset.testnet.priceUsd, undefined);
  assert.equal(asset.testnet.paymentSymbol, undefined);
  assert.equal(asset.testnet.history.status, "unavailable");
});

test("unsupported chains and invalid page bounds fail before any network request", async () => {
  const neverFetch = () => assert.fail("unexpected network request");
  for (const [chain, page] of [
    ["mainnet", 1],
    ["bnb", 0],
    ["bnb", 51],
    ["bnb", 1.5],
  ])
    await assert.rejects(
      readTestnetMarketPage(chain, page, undefined, neverFetch),
      /Invalid token page/,
    );
});

function backendRow(chain = "bnb", overrides = {}) {
  return {
    unique_id: "9d6d2ffd-d97c-4f79-a818-63a8c56a7abb",
    chain: TESTNET_MARKETS[chain].apiChain,
    contract_version: "v0.0.9",
    contract_address: exchange,
    wallet_address: creator,
    name: "Observed Token",
    symbol: "OBS",
    description: "Backend metadata, validated against the selected chain.",
    logo_url: "https://media.example.org/observed.png",
    created_at: "2026-11-02T12:00:00.000Z",
    is_verified: false,
    is_bonded: false,
    ...overrides,
  };
}

test("known zero statistics remain valid, separately from unavailable values", () => {
  const row = parseBackendToken(
    backendRow("bnb", {
      stats: {
        marketStats: {
          marketcapInUsd: 0,
          priceInUsd: "0",
          liquidityInUsd: "0",
        },
        curveStats: { currentLiquidity: 0, targetLiquidity: "50000" },
      },
    }),
    "bnb",
  );
  assert.equal(row.marketCap, 0);
  assert.equal(row.priceUsd, 0);
  assert.equal(row.liquidityUsd, 0);
  assert.equal(row.bonded, 0);
});

test("actual nested creator and curve funding fields survive projection without inventing supply or decimals", () => {
  const parsed = parseBackendToken(
    backendRow("bnb", {
      wallet_address: undefined,
      creator: { wallet_address: creator.toUpperCase().replace("0X", "0x") },
      stats: {
        curveStats: { currentLiquidity: "2500", targetLiquidity: "10000" },
      },
    }),
    "bnb",
  );
  assert.equal(parsed.owner, creator);
  assert.equal(parsed.curveFundingUsd, 2500);
  assert.equal(parsed.curveTargetUsd, 10000);
  assert.equal(parsed.bonded, 25);
  const projected = projectMarketToken({
    ...parsed,
    tokenAddress: token,
    paymentToken: TESTNET_MARKETS.bnb.payment,
    decimals: 6,
    blockNumber: observedBlock,
  });
  assert.equal(projected.owner, creator);
  assert.equal(projected.testnet.decimals, 6);
  assert.equal(projected.testnet.curveFundingUsd, 2500);
  assert.equal(projected.testnet.curveTargetUsd, 10000);
  assert.equal(projected.demoDetails, undefined);
});
