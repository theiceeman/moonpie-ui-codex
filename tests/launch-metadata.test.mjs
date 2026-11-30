import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import {
  requireTestnetCreationProfile,
  requireTestnetIndexerOrigin,
  TESTNET_API_ORIGIN,
  TESTNET_MARKETS,
} from "../lib/testnet/config.ts";
import { saveTestnetLaunchMetadata } from "../lib/testnet/launch-metadata-api.ts";

const account = `0x${"2".repeat(40)}`,
  token = `0x${"3".repeat(40)}`,
  exchange = `0x${"4".repeat(40)}`;
const controller = new AbortController();
function fixture(chain = "assetchain", settings = {}) {
  const config = settings.protected
      ? requireTestnetCreationProfile(chain)
      : TESTNET_MARKETS[chain],
    calls = [];
  const submission = {
    mode: "testnet",
    route: "launch",
    action: "create",
    hash: `0x${"a".repeat(64)}`,
    context: {
      chain,
      chainId: config.chainId,
      account,
      name: "Papi",
      symbol: "PAPI",
      initialPurchaseAmount: "0",
      teamAllocation: 0,
    },
    factory: config.factory,
  };
  const deployment = {
    profileId: config.profileId,
    tokenAddress: token,
    exchangeAddress: exchange,
    creator: account,
    transactionHash: submission.hash,
    blockNumber: "100",
    chainId: config.chainId,
    name: "Papi",
    symbol: "PAPI",
    totalSupply: "1000000000",
    decimals: 18,
    paymentToken: config.payment,
  };
  const body = {
    submission,
    logoUrl: "https://res.cloudinary.com/test/image/upload/papi.png",
    description: "Papi community",
    socialLinks: {
      website: "https://example.com",
      telegram: "https://t.me/papi",
    },
  };
  const row = {
    unique_id: "new-launch-id",
    contract_address: exchange,
    contract_version: settings.protected
      ? "future-indexer-label"
      : config.contractVersion,
    chain: config.apiChain,
    payment_token: config.payment,
    name: "Papi",
    symbol: "PAPI",
    creator: { wallet_address: account },
    ...(settings.completeMetadata
      ? {
          logo_url: body.logoUrl,
          description: body.description,
          social_links: body.socialLinks,
        }
      : {}),
  };
  const indexedMarket = {
    backendId: "new-launch-id",
    chain: config.apiChain,
    chainId: config.chainId,
    factory: config.factory,
    generation: "protected",
    tokenAddress: token,
    exchangeAddress: exchange,
    creatorAddress: account,
    paymentToken: config.payment,
    decimals: 18,
    paymentDecimals: 18,
    totalSupply: "1000000000",
    launchBlockNumber: "100",
    launchTransactionHash: submission.hash,
    name: "Papi",
    symbol: "PAPI",
    createdAt: "2026-11-12T08:30:00.000Z",
    indexed: { status: "ready", throughBlock: 101 },
    ...settings.indexedMarket,
  };
  const indexOrigin = requireTestnetIndexerOrigin();
  let saved = settings.existing ?? false;
  let metadataSaved = settings.completeMetadata ?? false;
  let metadata = body;
  let metadataRequests = 0;
  let inspections = 0;
  const fetcher = async (url, init = {}) => {
    const parsed = new URL(url);
    const indexedRead = parsed.pathname.startsWith("/api/launchpad/markets/");
    assert(
      parsed.origin === TESTNET_API_ORIGIN ||
        (indexedRead && parsed.origin === indexOrigin),
    );
    assert(!url.includes("Bearer"));
    assert.equal(init.redirect, "error");
    assert.equal(init.credentials, "omit");
    assert.equal(init.cache, "no-store");
    calls.push({ url, init });
    if (parsed.pathname === "/api/user/me")
      return Response.json(
        {
          error: false,
          result: {
            unique_id: "user-id",
            wallet_address: settings.wrongAccount ? token : account,
          },
        },
        { status: settings.authStatus ?? 200 },
      );
    if (parsed.pathname.startsWith("/api/launchpad/metadata/")) {
      assert.equal(parsed.origin, TESTNET_API_ORIGIN);
      assert.equal(
        parsed.pathname,
        `/api/launchpad/metadata/${submission.hash}`,
      );
      assert.equal(parsed.searchParams.get("chain"), config.apiChain);
      assert.equal(init.headers.Authorization, "Bearer test-token");
      metadataRequests++;
      if (settings.oldWriteOrigin) return new Response(null, { status: 404 });
      if (init.method === "PUT") {
        const payload = JSON.parse(init.body);
        assert.equal(payload.tokenAddress, token);
        assert.equal(payload.exchangeAddress, exchange);
        assert.equal(payload.paymentToken, config.payment);
        assert.equal(payload.factory, config.factory);
        assert.equal(payload.blockNumber, "100");
        if (settings.putStatus)
          return Response.json({}, { status: settings.putStatus });
        metadata = payload;
        metadataSaved = settings.staleIndex !== true;
        if (settings.putTimeout)
          throw new DOMException("Timed out", "TimeoutError");
      } else {
        assert.equal(init.method, undefined);
        if (!metadataSaved && !settings.pendingStatus)
          return Response.json(
            {
              error: true,
              code: 404,
              data: "Launch metadata submission was not found.",
            },
            { status: 404 },
          );
      }
      if (settings.pendingStatus)
        return Response.json({ status: "pending" }, { status: 202 });
      return Response.json({
        status: "applied",
        backendId: "new-launch-id",
        tokenAddress: token,
        exchangeAddress: exchange,
        ...settings.metadataResult,
      });
    }
    if (init.method === "POST") {
      assert.equal(settings.protected, undefined);
      assert.equal(parsed.pathname, "/api/tokens");
      assert.equal(init.headers.Authorization, "Bearer test-token");
      const payload = JSON.parse(init.body);
      assert.equal(payload.contractAddress, exchange);
      assert.equal(payload.paymentToken, config.payment);
      assert.equal(payload.totalSupply, "1000000000");
      assert.equal(payload.chain, config.apiChain);
      assert.equal(payload.name, "Papi");
      assert.equal(payload.transactionHash, undefined);
      if (settings.insert !== false) saved = true;
      settings.abortPost?.();
      if (settings.postTimeout)
        throw new DOMException("Timed out", "TimeoutError");
      return Response.json(
        {
          error: (settings.postStatus ?? 200) !== 200,
          result: settings.postRecord ?? { uniqueId: "new-launch-id" },
        },
        { status: settings.postStatus ?? 200 },
      );
    }
    if (indexedRead) {
      assert.equal(parsed.pathname, `/api/launchpad/markets/${token}`);
      assert.equal(parsed.searchParams.get("chain"), config.apiChain);
      assert.equal(init.headers?.Authorization, undefined);
      if (settings.indexStatus)
        return Response.json(
          { error: "LAUNCHPAD_MARKET_NOT_INDEXED" },
          { status: settings.indexStatus ?? 404 },
        );
      return Response.json({
        result: {
          ...indexedMarket,
          ...(metadataSaved
            ? {
                logoUrl: metadata.logoUrl,
                description: metadata.description,
                socialLinks: metadata.socialLinks,
              }
            : {}),
        },
      });
    }
    if (parsed.pathname === "/api/tokens/new-launch-id")
      return settings.pointLookup && saved
        ? Response.json({ error: false, result: [row] })
        : new Response(null, { status: 404 });
    assert.equal(parsed.pathname, "/api/tokens");
    assert.equal(parsed.searchParams.get("chain"), config.apiChain);
    assert.equal(
      parsed.searchParams.get("contractVersion"),
      config.contractVersion ?? null,
    );
    if (settings.badCatalogue)
      return Response.json({ error: false, result: settings.badCatalogue });
    const selected = settings.camel
      ? {
          uniqueId: row.unique_id,
          contractAddress: row.contract_address,
          contractVersion: row.contract_version,
          chain: row.chain,
          paymentToken: row.payment_token,
          name: row.name,
          symbol: row.symbol,
          creator: { walletAddress: row.creator.wallet_address },
        }
      : row;
    if (settings.conflict && saved)
      selected.creator = settings.camel
        ? { walletAddress: token }
        : { wallet_address: token };
    return Response.json({
      error: false,
      result: {
        meta: {
          total: saved ? 1 : 0,
          current_page: 1,
          last_page: 1,
          per_page: 100,
        },
        data: saved ? [selected] : [],
      },
    });
  };
  const inspect = async (value, options) => {
    inspections++;
    assert.equal(value, submission);
    assert.equal(options.fetcher, fetcher);
    return {
      status: settings.receiptStatus ?? "confirmed",
      submission,
      deployment,
    };
  };
  return {
    body,
    fetcher,
    inspect,
    calls,
    row,
    deployment,
    get metadataRequests() {
      return metadataRequests;
    },
    get inspections() {
      return inspections;
    },
  };
}
const save = (f, body = f.body) =>
  saveTestnetLaunchMetadata(
    body,
    "Bearer test-token",
    controller.signal,
    f.fetcher,
    f.inspect,
  );
test("a complete write result returns the receipt-backed detail record without rescanning", async () => {
  const config = TESTNET_MARKETS.assetchain;
  const f = fixture("assetchain", {
    postRecord: {
      uniqueId: "new-launch-id",
      creatorId: "user-id",
      chain: config.apiChain,
      contractAddress: exchange,
      contractVersion: "v0.0.9",
      paymentToken: config.payment,
      name: "Papi",
      symbol: "PAPI",
    },
  });
  const result = await save(f);
  assert.equal(result.status, "saved");
  assert.equal(result.record.tokenAddress, token);
  assert.equal(result.record.exchangeAddress, exchange);
  assert.equal(result.record.owner, account);
  assert.equal(result.record.blockNumber, "100");
  assert.equal(f.calls.at(-1).init.method, "POST");
});

test("a partial write reply resolves by returned ID before falling back to the catalogue", async () => {
  const f = fixture("assetchain", { pointLookup: true });
  const result = await save(f);
  assert.equal(result.status, "saved");
  assert.equal(result.record.backendId, "new-launch-id");
  assert.equal(
    new URL(f.calls.at(-1).url).pathname,
    "/api/tokens/new-launch-id",
  );
  assert.equal(f.calls.filter(({ url }) => new URL(url).search).length, 1);
});

test("a write reply with a conflicting creator cannot seed the token detail", async () => {
  const f = fixture("assetchain", {
    insert: false,
    postRecord: {
      unique_id: "new-launch-id",
      creator_id: "another-user",
      chain: TESTNET_MARKETS.assetchain.apiChain,
      contract_address: exchange,
      contract_version: "v0.0.9",
      wallet_address: account,
      name: "Papi",
      symbol: "PAPI",
    },
  });
  assert.equal((await save(f)).status, "checking");
});
for (const chain of ["assetchain", "bnb"]) {
  test(`${chain}: writes only confirmed chain/address metadata and reconciles canonical catalogue identity`, async () => {
    const f = fixture(chain),
      r = await save(f);
    assert.equal(r.status, "saved");
    assert.equal(r.tokenAddress, token);
    assert.equal(r.exchangeAddress, exchange);
    assert.equal(f.calls.filter((x) => x.init.method === "POST").length, 1);
  });
  test(`${chain}: existing camel DTO/creator aliases recover without POST`, async () => {
    const f = fixture(chain, { existing: true, camel: true }),
      r = await save(f);
    assert.equal(r.status, "saved");
    assert.equal(f.calls.filter((x) => x.init.method === "POST").length, 0);
  });
}
test("upstream may insert before HTTP400 or timeout; fresh GET reconciles without another POST", async () => {
  for (const settings of [{ postStatus: 400 }, { postTimeout: true }]) {
    const f = fixture("assetchain", settings),
      r = await save(f);
    assert.equal(r.status, "saved");
    const post = f.calls.find((x) => x.init.method === "POST"),
      after = f.calls.at(-1);
    assert.notEqual(after.init.signal, post.init.signal);
    assert.equal(f.calls.filter((x) => x.init.method === "POST").length, 1);
  }
});
test("ambiguous accepted save stays checking; a complete negative check is distinct and never auto-posts", async () => {
  const f = fixture("assetchain", { insert: false }),
    r = await save(f);
  assert.equal(r.status, "checking");
  const before = f.calls.filter((x) => x.init.method === "POST").length;
  const checked = await save(f, { ...f.body, checkOnly: true });
  assert.equal(checked.status, "not-saved");
  assert.equal(f.calls.filter((x) => x.init.method === "POST").length, before);
});

test("an aborted POST budget does not abort the fresh reconciliation read", async (t) => {
  const expired = new AbortController();
  let timedBudgets = 0;
  t.mock.method(AbortSignal, "timeout", (ms) => {
    if (ms === 20_000 && timedBudgets++ === 0) return expired.signal;
    return new AbortController().signal;
  });
  const f = fixture("assetchain", {
    postTimeout: true,
    abortPost: () =>
      expired.abort(new DOMException("Timed out", "TimeoutError")),
  });
  const result = await save(f);
  assert.equal(result.status, "saved");
  const post = f.calls.find((x) => x.init.method === "POST");
  assert.equal(post.init.signal.aborted, true);
  assert.equal(f.calls.at(-1).init.signal.aborted, false);
  assert.equal(f.calls.filter((x) => x.init.method === "POST").length, 1);
});

test("definitive insert rejection propagates 400 or 401 only after a complete negative reconciliation", async () => {
  for (const status of [400, 401]) {
    const f = fixture("assetchain", { insert: false, postStatus: status });
    await assert.rejects(save(f), { status });
    assert.equal(f.calls.filter((x) => x.init.method === "POST").length, 1);
    assert.equal(f.calls.at(-1).init.method, undefined);
  }
});
test("malformed or incomplete catalogue never grants permission to POST", async () => {
  for (const badCatalogue of [
    {},
    {
      meta: { total: 0, current_page: 1, last_page: 1, per_page: 100 },
      data: "bad",
    },
    {
      meta: { total: 2, current_page: 1, last_page: 1, per_page: 100 },
      data: [],
    },
  ]) {
    const f = fixture("assetchain", { badCatalogue });
    await assert.rejects(save(f), { status: 503 });
    assert.equal(f.calls.filter((x) => x.init.method === "POST").length, 0);
  }
});
test("auth failures, mismatched identity and pending receipt do not write metadata", async () => {
  for (const settings of [{ authStatus: 401 }, { wrongAccount: true }]) {
    const f = fixture("assetchain", settings);
    await assert.rejects(save(f), { status: 401 });
    assert.equal(f.calls.filter((x) => x.init.method === "POST").length, 0);
  }
  const f = fixture("assetchain", { receiptStatus: "pending" });
  await assert.rejects(save(f), { status: 400 });
  assert.equal(f.calls.filter((x) => x.init.method === "POST").length, 0);
});
test("an unknown factory cannot trigger metadata reconciliation or a write", async () => {
  const f = fixture("bnb");
  f.body.submission.factory = `0x${"7".repeat(40)}`;
  await assert.rejects(save(f), { status: 400 });
  assert.deepEqual(
    f.calls.map(({ url }) => new URL(url).pathname),
    ["/api/user/me"],
  );
});
for (const chain of ["assetchain", "bnb"]) {
  test(`${chain}: protected deployment metadata checks are read-only and require matching public details`, async () => {
    for (const settings of [
      {},
      { pendingStatus: true },
      { completeMetadata: true },
    ]) {
      const f = fixture(chain, { ...settings, protected: true });
      const result = await save(f, { ...f.body, checkOnly: true });
      assert(f.calls.every((x) => x.init.method === undefined));
      assert.equal(f.inspections, 0);
      assert.equal(f.metadataRequests, 1);
      assert.equal(
        result.status,
        settings.completeMetadata
          ? "saved"
          : settings.pendingStatus
            ? "checking"
            : "not-saved",
      );
      if (settings.completeMetadata) {
        assert.equal(
          result.record.factory,
          requireTestnetCreationProfile(chain).factory.toLowerCase(),
        );
        assert.equal(result.record.image, f.body.logoUrl);
      }
    }
  });
  test(`${chain}: a protected write is saved only after the exact indexed row reflects its metadata`, async () => {
    const f = fixture(chain, { protected: true });
    const result = await save(f);
    assert.equal(result.status, "saved");
    assert.equal(result.record.image, f.body.logoUrl);
    assert.equal(result.record.launchHash, f.body.submission.hash);
    assert.equal(f.calls.filter(({ init }) => init.method === "PUT").length, 1);
    assert.equal(
      new URL(f.calls.at(-1).url).origin,
      requireTestnetIndexerOrigin(),
    );
    assert.equal(f.calls.at(-1).init.method, undefined);
  });
}
test("protected metadata can be durably queued ahead of indexing", async () => {
  const f = fixture("bnb", { protected: true, pendingStatus: true });
  assert.deepEqual(await save(f), { status: "checking", queued: true });
  assert.deepEqual(await save(f, { ...f.body, checkOnly: true }), {
    status: "checking",
    queued: true,
  });
  assert.equal(f.metadataRequests, 2);
  assert.equal(f.inspections, 1);
  assert.equal(f.calls.filter(({ init }) => init.method === "PUT").length, 1);
  assert(!f.calls.some(({ url }) => url.includes("/api/launchpad/markets/")));
});

test("protected status distinguishes missing submissions from a missing API route", async () => {
  const missing = fixture("assetchain", { protected: true });
  const unavailable = fixture("assetchain", {
    protected: true,
    oldWriteOrigin: true,
  });
  assert.deepEqual(await save(missing, { ...missing.body, checkOnly: true }), {
    status: "not-saved",
  });
  assert.deepEqual(
    await save(unavailable, { ...unavailable.body, checkOnly: true }),
    {
      status: "checking",
    },
  );
  assert.equal(missing.inspections + unavailable.inspections, 0);
});

test("protected pending or conflicting index provenance never triggers a legacy registration", async () => {
  for (const settings of [
    { indexStatus: 503 },
    { receiptStatus: "pending" },
    { indexedMarket: { indexed: {} } },
  ]) {
    const f = fixture("bnb", { ...settings, protected: true });
    assert.equal((await save(f)).status, "checking");
    assert(f.calls.every(({ init }) => init.method !== "POST"));
  }
  for (const indexedMarket of [
    { launchTransactionHash: `0x${"b".repeat(64)}` },
    { launchBlockNumber: "99" },
    { exchangeAddress: account },
    { generation: "legacy" },
    { totalSupply: "3000000000" },
    { creatorAddress: exchange },
  ]) {
    const f = fixture("bnb", {
      protected: true,
      indexedMarket,
    });
    await assert.rejects(save(f), {
      status: indexedMarket.creatorAddress ? 403 : 400,
    });
    assert(f.calls.every(({ init }) => init.method !== "POST"));
  }
});

test("a separate protected indexer keeps wallet authorization on the matching write service", async (t) => {
  const original = process.env.MOONPIE_TESTNET_INDEXER_ORIGIN;
  const staging = "https://indexer.test";
  process.env.MOONPIE_TESTNET_INDEXER_ORIGIN = staging;
  t.after(() => {
    if (original === undefined)
      delete process.env.MOONPIE_TESTNET_INDEXER_ORIGIN;
    else process.env.MOONPIE_TESTNET_INDEXER_ORIGIN = original;
  });

  for (const oldWriteOrigin of [true, false]) {
    const f = fixture("bnb", {
      protected: true,
      oldWriteOrigin,
    });
    assert.equal((await save(f)).status, oldWriteOrigin ? "checking" : "saved");
    const writes = f.calls.filter(({ init }) => init.method === "PUT");
    assert.equal(writes.length, 1);
    assert.equal(new URL(writes[0].url).origin, TESTNET_API_ORIGIN);
    assert.equal(
      f.calls.some(({ url }) => new URL(url).origin === staging),
      !oldWriteOrigin,
    );
    assert(
      !f.calls.some(({ url }) =>
        new URL(url).pathname.startsWith("/api/tokens"),
      ),
    );
  }
});

test("protected canonical write rejections are actionable and ambiguous replies can be retried", async () => {
  for (const status of [400, 401, 403, 409]) {
    const f = fixture("assetchain", {
      protected: true,
      putStatus: status,
    });
    await assert.rejects(save(f), { status });
  }
  for (const [settings, expected] of [
    [{ putStatus: 503 }, { status: "checking" }],
    [{ putTimeout: true }, { status: "checking" }],
    [{ staleIndex: true }, { status: "checking", queued: true }],
  ]) {
    const f = fixture("assetchain", {
      protected: true,
      ...settings,
    });
    assert.deepEqual(await save(f), expected);
    assert.equal(f.calls.filter(({ init }) => init.method === "PUT").length, 1);
  }
});

test("a protected metadata write can be recovered by owner status after its reply times out", async () => {
  const f = fixture("bnb", { protected: true, putTimeout: true });
  assert.deepEqual(await save(f), { status: "checking" });
  assert.equal((await save(f, { ...f.body, checkOnly: true })).status, "saved");
  assert.equal(f.inspections, 1);
  assert.equal(f.calls.filter(({ init }) => init.method === "PUT").length, 1);
});

test("protected metadata only reads the indexed address confirmed by its authenticated backend", async () => {
  const f = fixture("bnb", {
    protected: true,
    metadataResult: { tokenAddress: account },
  });
  await assert.rejects(save(f), { status: 400 });
  assert(!f.calls.some(({ url }) => url.includes("/api/launchpad/markets/")));
});
test("a saved record for another creator is not accepted or replaced", async () => {
  const f = fixture("bnb", { existing: true, conflict: true });
  await assert.rejects(save(f), { status: 503 });
  assert.equal(f.calls.filter((x) => x.init.method === "POST").length, 0);
});
test("invalid logo/canonical URL length and checkOnly type reject before any network request", async () => {
  for (const change of [
    { logoUrl: "data:image/png;base64,a" },
    { logoUrl: `https://example.com/${"é".repeat(80)}` },
    { checkOnly: "true" },
    { socialLinks: { website: "javascript:alert(1)" } },
  ]) {
    const f = fixture();
    await assert.rejects(save(f, { ...f.body, ...change }), { status: 400 });
    assert.equal(f.calls.length, 0);
  }
});
test("parallel same-deployment saves coalesce to one upstream POST", async () => {
  const f = fixture(),
    results = await Promise.all([save(f), save(f)]);
  assert(results.every((x) => x.status === "saved"));
  assert.equal(f.calls.filter((x) => x.init.method === "POST").length, 1);
});
test("metadata route preserves400/401 and private headers without Next runtime aliases", async () => {
  const path = new URL(
    "../app/api/launchpad/testnet/launch/metadata/route.ts",
    import.meta.url,
  );
  let source = await readFile(path, "utf8");
  for (const name of ["request-origin", "launch-metadata-api"])
    source = source.replace(
      `"@/lib/testnet/${name}"`,
      JSON.stringify(
        new URL(`../lib/testnet/${name}.ts`, import.meta.url).href,
      ),
    );
  const module = await import(
    `data:text/javascript,${encodeURIComponent(stripTypeScriptTypes(source))}`
  );
  const request = (body, headers = {}) =>
    new Request("http://localhost:3101/api/launchpad/testnet/launch/metadata", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        host: "localhost:3001",
        origin: "http://localhost:3001",
        ...headers,
      },
      body,
    });
  assert.equal((await module.POST(request("bad-json"))).status, 400);
  const f = fixture();
  const response = await module.POST(request(JSON.stringify(f.body)));
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("vary"), "Authorization");
  assert.equal(
    (
      await module.POST(
        request(JSON.stringify(f.body), { origin: "https://attacker.invalid" }),
      )
    ).status,
    400,
  );
});
