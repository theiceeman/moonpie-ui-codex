import assert from "node:assert/strict";
import { test } from "node:test";
import { requireTestnetCreationProfile } from "../lib/testnet/config.ts";
import {
  TESTNET_API_ORIGIN,
  TESTNET_MARKETS,
} from "../lib/testnet/market-api.ts";
import {
  readTestnetTokenDetail,
  readTestnetTokenHistory,
} from "../lib/testnet/token-detail-api.ts";
import { demoTokenDetails } from "../lib/token-detail-data.ts";
import { tokenDetailPresentation } from "../lib/token-detail-presentation.ts";
import {
  matchesTestnetTokenDetail,
  parseTestnetTokenComments,
  testnetIndexedTokenStatistics,
} from "../lib/token-testnet-data.ts";

const id = "fc9e9dd8-0366-4f48-9752-a3b736654767";
const exchange = `0x${"1".repeat(40)}`;
const address = `0x${"2".repeat(40)}`;
const wallet = `0x${"3".repeat(40)}`;
const hash = `0x${"a".repeat(64)}`;
const envelope = (result) => ({ error: false, result });
const token = {
  id: `testnet-${id}`,
  chain: "assetchain",
  contractAddress: address,
  name: "Observed",
  symbol: "OBS",
  marketCap: 0,
  bonded: 0,
  testnet: {
    chainId: 42421,
    backendId: id,
    exchangeAddress: exchange,
    paymentToken: TESTNET_MARKETS.assetchain.payment,
    decimals: 6,
  },
};

test("real presentation never invents Demo allocations, supply, socials or payment valuation", () => {
  assert.equal(demoTokenDetails(token), undefined);
  const display = tokenDetailPresentation(token);
  assert.equal(display.source, "testnet");
  for (const key of ["launch", "totalSupply", "paymentUsdExact"])
    assert.equal(display[key], undefined);
  assert.deepEqual(display.socials, []);
  assert.equal(
    display.explorerHref,
    `https://scan-testnet.assetchain.org/address/${address}`,
  );
});

test("MoonTalk keeps successful empty data distinct from malformed or wrong-token data", () => {
  assert.deepEqual(parseTestnetTokenComments(envelope([]), id), {
    status: "ready",
    data: [],
  });
  assert.deepEqual(parseTestnetTokenComments({ error: true, result: [] }, id), {
    status: "unavailable",
  });
  const row = {
    unique_id: "message",
    token_id: id,
    user: { wallet_address: wallet },
    message: "Welcome to MoonTalk.",
    created_at: "2026-08-06T12:00:00Z",
  };
  assert.equal(
    parseTestnetTokenComments(envelope([row]), id).data[0].author,
    wallet,
  );
  assert.equal(
    parseTestnetTokenComments(envelope([{ ...row, token_id: "wrong" }]), id)
      .status,
    "unavailable",
  );
});

function indexedMarket(chain, overrides = {}) {
  const config = TESTNET_MARKETS[chain];
  const now = Date.parse("2026-11-13T09:15:00Z");
  return {
    backendId: id,
    chainId: config.chainId,
    chain: config.apiChain,
    tokenAddress: address,
    exchangeAddress: exchange,
    factory: config.factory,
    generation: "legacy",
    decimals: 6,
    paymentToken: config.payment,
    paymentDecimals: 18,
    paymentSymbol: "TKN",
    totalSupply: "10.5",
    createdAt: new Date(now - 86_400_000).toISOString(),
    launchBlockNumber: "100",
    launchTransactionHash: hash,
    name: "Observed",
    symbol: "OBS",
    logoUrl: "https://res.cloudinary.com/moonpie/image/upload/token.png",
    creatorAddress: wallet,
    bonded: false,
    priceUsd: 2,
    marketCapUsd: 5,
    fdvUsd: 21,
    curveFundingUsd: 5000,
    curveTargetUsd: 50000,
    curveTokenBalance: "8",
    circulatingSupply: "2.5",
    indexed: {
      observedAt: new Date(now).toISOString(),
      throughBlock: 104,
      throughBlockHash: hash,
      status: "ready",
      coverage: {
        prices: "complete",
        trades: "complete",
        holders: "complete",
        volume24h: "complete",
      },
      priceChange24hPercent: -4.1,
      volume24hUsd: 0,
      allTimePriceHighUsd: 3,
      allTimePriceHighAt: new Date(now - 3_000).toISOString(),
      allTimeFdvHighUsd: 31.5,
      transactionCount: 1,
      holderCount: 1,
    },
    history: [
      { time: now / 1000, priceUsd: 2, paymentPrice: 1000, fdvUsd: 21 },
    ],
    trades: [
      {
        hash,
        logIndex: 0,
        blockNumber: 104,
        time: now / 1000,
        side: "buy",
        account: wallet,
        amountIn: "25000000000000000000",
        amountOut: "2500000",
        feeCollected: "0",
        paymentUsd: "0.002",
      },
    ],
    holders: [{ address: wallet, balance: "2500000" }],
    ...overrides,
  };
}

test("both Testnet chains read canonical indexed statistics through bounded public GETs", async () => {
  for (const chain of ["assetchain", "bnb"]) {
    const row = indexedMarket(chain);
    const calls = [];
    const fetcher = async (url, init) => {
      const target = new URL(url);
      assert.equal(target.origin, TESTNET_API_ORIGIN);
      assert.equal(init.method ?? "GET", "GET");
      assert.equal(target.searchParams.get("chain"), row.chain);
      assert.equal(new Headers(init.headers).get("authorization"), null);
      assert.equal(new Headers(init.headers).get("cookie"), null);
      assert.equal(init.redirect, "error");
      calls.push(target.pathname);
      if (target.pathname.startsWith("/api/token/comments/")) {
        return Response.json(envelope([]));
      }
      assert.equal(target.pathname, `/api/launchpad/markets/${address}`);
      return Response.json(envelope(row));
    };
    const detail = await readTestnetTokenDetail(
      chain,
      address,
      undefined,
      fetcher,
    );
    const listed = {
      ...token,
      chain,
      testnet: {
        ...token.testnet,
        backendId: undefined,
        factory: detail.factory,
        chainId: row.chainId,
      },
    };
    assert.equal(matchesTestnetTokenDetail(listed, detail), true);
    assert.equal(detail.totalSupply, row.totalSupply);
    assert.equal(detail.image, row.logoUrl);
    assert.equal(detail.paymentSymbol, row.paymentSymbol);
    assert.equal(detail.history.status, "ready");
    assert.equal(detail.history.data[0].paymentPrice, 1000);
    assert.equal(detail.history.data[0].fdvUsd, 21);
    assert.equal(detail.trades.data[0].tokenAmount, "2.5");
    assert.equal(detail.trades.data[0].paymentRaw, "25000000000000000000");
    assert.equal(detail.holders.data[0].quantity, "2.5");
    const stats = testnetIndexedTokenStatistics(
      listed,
      detail,
      Date.parse(row.indexed.observedAt),
    );
    assert.equal(stats.priceUsd, 2);
    assert.equal(stats.valuationUsd, 21);
    assert.equal(stats.marketCapUsd, 5);
    assert.equal(stats.allTimeValuationHigh, 31.5);
    assert.equal(stats.curve.fundingProgress, 10);
    assert.equal(stats.movement.change, -4.1);
    assert.equal(stats.volume24hUsd, 0);
    assert.equal(stats.transactionCount, 1);
    assert.equal(stats.holderCount, 1);
    assert.ok(calls.length === 1 || calls.length === 2);
  }
});

test("unindexed history cannot report zero activity or a complete ATH", async () => {
  const ready = indexedMarket("assetchain");
  const row = {
    ...ready,
    history: [],
    trades: [],
    holders: [],
    indexed: {
      ...ready.indexed,
      coverage: {
        prices: "partial",
        trades: "partial",
        holders: "unavailable",
        volume24h: "partial",
      },
      priceChange24hPercent: null,
      volume24hUsd: null,
      allTimePriceHighUsd: null,
      allTimePriceHighAt: null,
      allTimeFdvHighUsd: null,
      transactionCount: null,
      holderCount: null,
    },
  };
  const detail = await readTestnetTokenDetail(
    "assetchain",
    address,
    undefined,
    async (url) =>
      Response.json(
        envelope(new URL(url).pathname.includes("/comments/") ? [] : row),
      ),
  );
  const listed = {
    ...token,
    testnet: { ...token.testnet, factory: detail.factory },
  };
  const stats = testnetIndexedTokenStatistics(listed, detail);
  assert.equal(stats.movement, undefined);
  assert.equal(stats.volume24hUsd, undefined);
  assert.equal(stats.allTimePriceHigh, undefined);
  assert.equal(stats.transactionCount, undefined);
  assert.equal(stats.holderCount, undefined);
  assert.equal(stats.curve.graduated, false);
});

test("indexed details and history reject wrong factory, chain, or address without making RPC calls", async () => {
  for (const chain of ["assetchain", "bnb"]) {
    const expected = TESTNET_MARKETS[chain];
    const protectedProfile = requireTestnetCreationProfile(chain);
    const cases = [
      [indexedMarket(chain), protectedProfile.factory],
      [
        indexedMarket(chain, { chainId: chain === "bnb" ? 42421 : 97 }),
        expected.factory,
      ],
      [indexedMarket(chain, { tokenAddress: wallet }), expected.factory],
    ];
    for (const [row, factory] of cases) {
      let calls = 0;
      const fetcher = async (url, init) => {
        const target = new URL(url);
        assert.equal(target.origin, TESTNET_API_ORIGIN);
        assert.equal(target.pathname, `/api/launchpad/markets/${address}`);
        assert.equal(init.method ?? "GET", "GET");
        calls++;
        return Response.json(envelope(row));
      };
      for (const read of [readTestnetTokenDetail, readTestnetTokenHistory])
        await assert.rejects(
          read(chain, address, undefined, fetcher, factory),
          /indexed (?:market|token) identity/i,
        );
      assert.equal(calls, 2);
    }
  }
});
