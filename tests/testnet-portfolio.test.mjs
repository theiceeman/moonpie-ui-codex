import assert from "node:assert/strict";
import { test } from "node:test";
import { requireTestnetNetwork } from "../lib/testnet/config.ts";
import {
  loadIndexedPortfolio,
  readIndexedPortfolioPage,
} from "../lib/testnet/portfolio.ts";

const account = `0x${"1".repeat(40)}`;
const timestamp = new Date().toISOString();
const response = (result) => Response.json({ result });

function fixture(chain, complete = true) {
  const config = requireTestnetNetwork(chain);
  return {
    account,
    meta: { currentPage: 1, lastPage: 1 },
    index: {
      status: complete ? "ready" : "syncing",
      streams: Array.from({ length: 2 }, () => ({
        observedAt: timestamp,
        holderCoverage: "complete",
      })),
    },
    data: [
      {
        backendId: `market-${chain}`,
        chain: config.apiChain,
        chainId: config.chainId,
        factory: config.factory,
        tokenAddress: `0x${"2".repeat(40)}`,
        exchangeAddress: `0x${"3".repeat(40)}`,
        creatorAddress: account,
        name: "Index coin",
        symbol: "IDX",
        decimals: 18,
        paymentDecimals: 18,
        paymentToken: config.payment,
        launchBlockNumber: 10,
        launchTransactionHash: `0x${"4".repeat(64)}`,
        createdAt: timestamp,
        indexed: { status: "ready", throughBlock: 20 },
        priceUsd: 2.5,
        balance: "3000000000000000000",
      },
    ],
  };
}

test("portfolio uses indexed balances and prices for both testnets without requesting RPC", async () => {
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push(url);
    if (url.startsWith("https://")) {
      assert.match(url, /\/api\/launchpad\/accounts\/0x[0-9a-f]{40}\?/);
      assert.equal(options.method, undefined);
      return response(
        fixture(url.includes("chain=ASSETCHAIN") ? "assetchain" : "bnb"),
      );
    }
    const { searchParams } = new URL(url, "http://localhost");
    return Response.json(
      await readIndexedPortfolioPage(
        searchParams.get("chain"),
        account,
        1,
        options.signal,
        fetcher,
      ),
    );
  };
  const result = await loadIndexedPortfolio(account, "all", undefined, fetcher);
  assert.equal(calls.length, 4);
  assert.equal(result.complete, true);
  assert.equal(result.portfolio.totalUsd, "15.00");
  assert.deepEqual(
    result.holdings.map(({ quantity, valueUsd }) => [quantity, valueUsd]),
    [
      ["3", "7.50"],
      ["3", "7.50"],
    ],
  );
});

test("portfolio keeps indexed partial values separate from a complete portfolio", async () => {
  const result = await loadIndexedPortfolio(
    account,
    "all",
    undefined,
    async (url) => {
      if (url.includes("chain=bnb")) return new Response(null, { status: 503 });
      return Response.json(
        await readIndexedPortfolioPage(
          "assetchain",
          account,
          1,
          undefined,
          async () => response(fixture("assetchain", false)),
        ),
      );
    },
  );
  assert.equal(result.holdings.length, 1);
  assert.equal(result.holdingsComplete, false);
  assert.equal(result.observedValueUsd, "7.50");
  assert.equal(result.portfolio, undefined);
});
