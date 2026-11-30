import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatTestnetAssetUnits,
  knownTestnetAssets,
  readKnownTestnetAssets,
  readTestnetAssetsPortfolio,
  readTradeWalletBalances,
  testnetAssetChains,
  validateAssetsWallet,
} from "../lib/testnet/wallet-assets.ts";

const account = "0x1234567890123456789012345678901234567890";
const other = "0x2234567890123456789012345678901234567890";
const payment = "0xec848af125c0c72fe7c1a01dc1257b2ff0dd1245";
const xrwa = "0xc83230dfedfdc3f59da9b5d3a5c089a66a3d5eba";
const word = (value) => `0x${BigInt(value).toString(16).padStart(64, "0")}`;
function text(value) {
  const hex = Buffer.from(value).toString("hex");
  return `0x${word(32).slice(2)}${word(Buffer.byteLength(value)).slice(2)}${hex.padEnd(Math.ceil(hex.length / 64) * 64, "0")}`;
}
function fixture(chainId = 42421, override) {
  const calls = [];
  let chains = 0;
  const fetcher = async (url, options) => {
    const request = JSON.parse(options.body);
    calls.push({ url, request, options });
    const [transaction] = request.params;
    let value;
    if (request.method === "eth_chainId") value = `0x${chainId.toString(16)}`;
    else if (request.method === "eth_blockNumber") value = "0x64";
    else if (request.method === "eth_getCode") value = "0x60006000";
    else if (request.method === "eth_getBalance") value = "0x1bc16d674ec80000";
    else if (request.method === "eth_call") {
      const address = transaction.to.toLowerCase();
      if (transaction.data === "0x06fdde03")
        value = text(address === xrwa ? "Xend Finance RWA (Bridged)" : "Token");
      else if (transaction.data === "0x95d89b41")
        value = text(address === xrwa ? "xRWA" : "TKN");
      else if (transaction.data === "0x313ce567") value = word(18);
      else if (transaction.data.startsWith("0x70a08231"))
        value = word(address === xrwa ? 1234567890123456789n : 0);
      else throw new Error(`Unexpected call ${transaction.data}`);
    } else throw new Error(`Unexpected method ${request.method}`);
    if (request.method === "eth_chainId") chains++;
    const changed = override?.({ request, value, chains });
    if (changed !== undefined) value = changed;
    return new Response(
      JSON.stringify({ jsonrpc: "2.0", id: request.id, result: value }),
      { headers: { "content-type": "application/json" } },
    );
  };
  return { fetcher, calls };
}

test("Asset Chain shows native RWA and actual distinct TKN/xRWA identities from one block", async () => {
  const { fetcher, calls } = fixture();
  const result = await readKnownTestnetAssets(account, 42421, {
    fetcher,
    now: () => "2026-11-02T12:00:00Z",
  });
  assert.equal(result.status, "ready");
  assert.equal(result.blockNumber, 100n);
  assert.equal(result.assets[0].symbol, "RWA");
  assert.equal(result.assets[1].address.toLowerCase(), payment);
  assert.equal(result.assets[1].name, "Token");
  assert.equal(result.assets[1].symbol, "TKN");
  assert.equal(result.assets[2].symbol, "xRWA");
  assert.equal(result.assets[2].balanceRaw, 1234567890123456789n);
  assert.equal(
    formatTestnetAssetUnits(result.assets[2].balanceRaw, 18),
    "1.234567890123456789",
  );
  for (const { request, url, options } of calls) {
    assert.equal(url, "https://enugu-rpc.assetchain.org");
    assert.equal(options.credentials, "omit");
    if (["eth_getCode", "eth_call", "eth_getBalance"].includes(request.method))
      assert.equal(request.params.at(-1), "0x64");
    if (
      request.method === "eth_call" &&
      request.params[0].data.startsWith("0x70a08231")
    )
      assert.equal(
        request.params[0].data,
        `0x70a08231${account.slice(2).padStart(64, "0")}`,
      );
  }
});

test("BSC Testnet reads tBNB and the observed TKN contract without a USDT alias", async () => {
  const { fetcher, calls } = fixture(97);
  const result = await readKnownTestnetAssets(account, 97, { fetcher });
  assert.equal(result.chainId, 97);
  assert.equal(result.assets.length, 2);
  assert.equal(result.assets[0].symbol, "tBNB");
  assert.equal(result.assets[1].symbol, "TKN");
  assert.equal(
    result.assets[1].address,
    "0x0A0412476Ad5959eB22d6A432fc60717C409FA28",
  );
  assert.ok(
    calls.every(
      (call) => call.url === "https://bsc-testnet-dataseed.bnbchain.org",
    ),
  );
});

test("All chains retain separate TKN balances, native currencies and independently pinned blocks", async () => {
  const asset = fixture(42421, ({ request }) => {
    if (
      request.method === "eth_call" &&
      request.params[0].data.startsWith("0x70a08231") &&
      request.params[0].to.toLowerCase() === payment
    )
      return word(200000n * 10n ** 18n);
  });
  const bsc = fixture(97, ({ request }) => {
    if (request.method === "eth_blockNumber") return "0x65";
    if (
      request.method === "eth_call" &&
      request.params[0].data.startsWith("0x70a08231")
    )
      return word(50000n * 10n ** 18n);
  });
  const result = await readTestnetAssetsPortfolio(account, "all", {
    fetcher: (url, options) =>
      url === "https://enugu-rpc.assetchain.org"
        ? asset.fetcher(url, options)
        : bsc.fetcher(url, options),
  });
  assert.equal(result.status, "ready");
  assert.deepEqual(
    result.networks.map((entry) => entry.chainId),
    [42421, 97],
  );
  const snapshots = result.networks.map((entry) => entry.snapshot);
  assert.deepEqual(
    snapshots.map((entry) => entry.blockNumber),
    [100n, 101n],
  );
  assert.deepEqual(
    snapshots.map((entry) => entry.account),
    [account, account],
  );
  assert.deepEqual(
    snapshots.map((entry) => entry.assets[0].symbol),
    ["RWA", "tBNB"],
  );
  const tokens = snapshots
    .flatMap((entry) => entry.assets)
    .filter((entry) => entry.symbol === "TKN");
  assert.equal(tokens.length, 2);
  assert.notEqual(tokens[0].id, tokens[1].id);
  assert.notEqual(tokens[0].address, tokens[1].address);
  assert.deepEqual(
    tokens.map((entry) =>
      formatTestnetAssetUnits(entry.balanceRaw, entry.decimals),
    ),
    ["200,000", "50,000"],
  );
  for (const { request } of bsc.calls)
    if (["eth_getCode", "eth_call", "eth_getBalance"].includes(request.method))
      assert.equal(request.params.at(-1), "0x65");
});

test("One unavailable network does not erase verified balances or fabricate a zero on the other", async () => {
  const asset = fixture();
  const result = await readTestnetAssetsPortfolio(account, "all", {
    fetcher: (url, options) => {
      if (url !== "https://enugu-rpc.assetchain.org")
        throw new Error("offline");
      return asset.fetcher(url, options);
    },
  });
  assert.equal(result.status, "partial");
  assert.equal(result.networks[0].snapshot.status, "ready");
  assert.equal(
    result.networks[0].snapshot.assets[0].balanceRaw,
    2000000000000000000n,
  );
  assert.equal(result.networks[1].chainId, 97);
  assert.equal(result.networks[1].snapshot, undefined);
  assert.equal(
    result.networks[1].message,
    "Asset balances are temporarily unavailable. Try again.",
  );
});

test("Single-chain asset scopes cannot make a financial request to the other network", async () => {
  assert.deepEqual(testnetAssetChains("all"), [42421, 97]);
  assert.deepEqual(testnetAssetChains("assetchain"), [42421]);
  assert.deepEqual(testnetAssetChains("bnb"), [97]);
  for (const [scope, chainId] of [
    ["assetchain", 42421],
    ["bnb", 97],
  ]) {
    const source = fixture(chainId);
    const result = await readTestnetAssetsPortfolio(account, scope, {
      fetcher: source.fetcher,
    });
    assert.equal(result.status, "ready");
    assert.deepEqual(
      result.networks.map((entry) => entry.chainId),
      [chainId],
    );
    assert.equal(new Set(source.calls.map((entry) => entry.url)).size, 1);
  }
});

test("Wrong RPC network is rejected before any financial read", async () => {
  const { fetcher, calls } = fixture(1);
  await assert.rejects(readKnownTestnetAssets(account, 42421, { fetcher }), {
    code: "wrong-chain",
  });
  assert.deepEqual(
    calls.map((call) => call.request.method),
    ["eth_chainId"],
  );
});

test("A token failure preserves other verified assets and never becomes a zero balance", async () => {
  const { fetcher } = fixture(42421, ({ request }) => {
    if (
      request.method === "eth_getCode" &&
      request.params[0].toLowerCase() === xrwa
    )
      return "0x";
  });
  const result = await readKnownTestnetAssets(account, 42421, { fetcher });
  assert.equal(result.status, "partial");
  assert.equal(result.assets[0].balanceRaw, 2000000000000000000n);
  assert.equal(result.assets[1].status, "ready");
  assert.equal(result.assets[1].balanceRaw, 0n);
  assert.equal(formatTestnetAssetUnits(result.assets[1].balanceRaw, 18), "0");
  assert.equal(result.assets[2].status, "error");
  assert.equal(result.assets[2].balanceRaw, undefined);
});

test("Unverified decimals are not silently treated as 18-decimal balances", async () => {
  const { fetcher } = fixture(42421, ({ request }) =>
    request.method === "eth_call" && request.params[0].data === "0x313ce567"
      ? word(6)
      : undefined,
  );
  const result = await readKnownTestnetAssets(account, 42421, { fetcher });
  assert.equal(result.assets[0].status, "ready");
  assert.ok(
    result.assets
      .slice(1)
      .every(
        (asset) => asset.status === "error" && asset.balanceRaw === undefined,
      ),
  );
});

test("Malformed/control-character token metadata is rejected per token", async () => {
  const { fetcher } = fixture(42421, ({ request }) =>
    request.method === "eth_call" && request.params[0].data === "0x95d89b41"
      ? text("TKN\n")
      : undefined,
  );
  const result = await readKnownTestnetAssets(account, 42421, { fetcher });
  assert.equal(result.status, "partial");
  assert.ok(
    result.assets
      .slice(1)
      .every((asset) => asset.status === "error" && !asset.symbol),
  );
});

test("An endpoint network change invalidates the final asset snapshot", async () => {
  const { fetcher } = fixture(42421, ({ request, chains }) =>
    request.method === "eth_chainId" && chains > 1 ? "0x61" : undefined,
  );
  await assert.rejects(readKnownTestnetAssets(account, 42421, { fetcher }), {
    code: "wrong-chain",
  });
});

test("Invalid accounts and cancelled reads never contact an RPC", async () => {
  const { fetcher, calls } = fixture();
  await assert.rejects(readKnownTestnetAssets("0x123", 42421, { fetcher }), {
    code: "invalid-account",
  });
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    readKnownTestnetAssets(account, 42421, {
      fetcher,
      signal: controller.signal,
    }),
    { code: "aborted" },
  );
  assert.deepEqual(calls, []);
});

test("Exact units retain uint256 precision, grouping and fractions without ellipsis", () => {
  const maximum = 2n ** 256n - 1n;
  const formatted = formatTestnetAssetUnits(maximum, 18);
  assert.equal(BigInt(formatted.replace(/[,.]/g, "")), maximum);
  assert.match(formatted, /,/);
  assert.equal(formatTestnetAssetUnits(1n, 18), "0.000000000000000001");
  assert.equal(formatTestnetAssetUnits(1000000000000000000n, 18), "1");
  assert.equal(formatTestnetAssetUnits(12345n, 0), "12,345");
  assert.equal(formatTestnetAssetUnits(-1n, 18), undefined);
  assert.equal(formatTestnetAssetUnits(maximum + 1n, 18), undefined);
});

test("Asset manifests are bounded and keep the two payment contracts separate", () => {
  assert.equal(knownTestnetAssets(42421).length, 3);
  assert.equal(knownTestnetAssets(97).length, 2);
  assert.equal(
    new Set(knownTestnetAssets(42421).map((asset) => asset.id)).size,
    3,
  );
});

test("Wallet validation is read-only and rejects changed account or chain", async () => {
  const calls = [];
  const provider = {
    request: async ({ method }) => {
      calls.push(method);
      return method === "eth_accounts" ? [other] : "0xa5b5";
    },
  };
  await assert.rejects(validateAssetsWallet(provider, account, 42421), {
    code: "stale-wallet",
  });
  assert.deepEqual(calls, ["eth_chainId", "eth_accounts", "eth_chainId"]);
  await assert.rejects(
    validateAssetsWallet(
      {
        request: async ({ method }) =>
          method === "eth_accounts" ? [account] : "0x61",
      },
      account,
      42421,
    ),
    { code: "stale-wallet" },
  );
});

test("A wallet change cancelled mid-read cannot be accepted", async () => {
  const controller = new AbortController();
  const calls = [];
  const provider = {
    request: async ({ method }) => {
      calls.push(method);
      if (method === "eth_accounts") {
        controller.abort();
        return [account];
      }
      return "0xa5b5";
    },
  };
  await assert.rejects(
    validateAssetsWallet(provider, account, 42421, controller.signal),
    { code: "aborted" },
  );
  assert.deepEqual(calls, ["eth_chainId", "eth_accounts"]);
});

test("the trade panel reads only its two assets in parallel on both selected networks", async () => {
  for (const chainId of [42421, 97]) {
    const token = xrwa;
    const payment = knownTestnetAssets(chainId)[1].address;
    const started = new Set();
    const calls = [];
    const observed = Promise.withResolvers();
    const provider = {
      request: async ({ method, params }) => {
        calls.push(method);
        if (method === "eth_chainId") return `0x${chainId.toString(16)}`;
        if (method === "eth_accounts") return [account];
        assert.equal(method, "eth_call");
        const [{ to, data }, tag] = params;
        assert.equal(tag, "latest");
        if (data === "0x313ce567") return word(18);
        if (data === "0x95d89b41") return text("TKN");
        assert.equal(data, `0x70a08231${account.slice(2).padStart(64, "0")}`);
        started.add(to.toLowerCase());
        if (started.size === 2) observed.resolve();
        await observed.promise;
        return word(to.toLowerCase() === token ? 7419960n * 10n ** 18n : 0n);
      },
    };
    const [tokenResult, paymentResult] = await readTradeWalletBalances(
      provider,
      account,
      chainId,
      { address: token, decimals: 18 },
      { address: payment },
      AbortSignal.timeout(1_000),
    );
    assert.equal(tokenResult.value.raw, 7419960n * 10n ** 18n);
    assert.deepEqual(paymentResult.value, {
      raw: 0n,
      decimals: 18,
      symbol: "TKN",
    });
    assert.deepEqual([...started], [token, payment.toLowerCase()]);
    assert.equal(calls.filter((method) => method === "eth_accounts").length, 2);
  }
});

test("one failed trade asset leaves the other verified, while account changes discard both", async () => {
  let selected = account;
  let changeAccount = false;
  const provider = {
    request: async ({ method, params }) => {
      if (method === "eth_chainId") return "0xa5b5";
      if (method === "eth_accounts") return [selected];
      if (params[0].to === xrwa) throw Error("Unavailable");
      if (changeAccount) selected = other;
      return word(123456n);
    },
  };
  const read = () =>
    readTradeWalletBalances(
      provider,
      account,
      42421,
      { address: xrwa, decimals: 18 },
      { address: payment, decimals: 6, symbol: "TKN" },
    );
  const [tokenResult, paymentResult] = await read();
  assert.equal(tokenResult.status, "rejected");
  assert.equal(paymentResult.value.raw, 123456n);
  changeAccount = true;
  await assert.rejects(read(), { code: "stale-wallet" });
});
