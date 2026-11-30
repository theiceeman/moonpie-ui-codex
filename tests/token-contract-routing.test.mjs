import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import {
  addMarketToken,
  createMarketSnapshot,
} from "../features/demo/market-demo.ts";
import { createDemoLaunchExecutor } from "../lib/launch-demo.ts";
import { createDemoLaunchToken } from "../lib/launch-local-token.ts";
import { sampleLaunchDetails } from "../lib/launch-sample.ts";
import { tokenHref } from "../lib/record-identity.ts";
import { getTokenChain, tokenChainKey } from "../lib/token-chains.ts";
import {
  appendTokenRouteQuery,
  isLocalTokenRoute,
  parseTokenContractRoute,
  resolveTokenRoute,
  tokenContractIdentity,
  tokenRouteMatchesCanonical,
  tokenRouteSegment,
} from "../lib/token-contract-identity.ts";
import { demoTokenDetails } from "../lib/token-detail-data.ts";

test("every fixture routes through its existing full display contract and keeps its internal identity", () => {
  const routes = new Set();
  const before = structuredClone(Tokens);
  for (const token of Tokens) {
    const identity = tokenContractIdentity(token);
    const segment = tokenRouteSegment(token);
    assert.equal(identity.source, "demo");
    assert.equal(identity.chain, getTokenChain(token));
    assert.equal(identity.address, demoTokenDetails(token).contractAddress);
    assert.match(identity.address, /^0x[\da-f]{40}$/);
    assert.notEqual(identity.address, token.owner.toLowerCase());
    assert.equal(
      tokenHref(token),
      `/token/${identity.chain}:${identity.address}`,
    );
    assert.equal(tokenHref(token.id), tokenHref(token));
    assert.equal(resolveTokenRoute(Tokens, token.id), token);
    assert.equal(resolveTokenRoute(Tokens, segment), token);
    assert.equal(resolveTokenRoute(Tokens, encodeURIComponent(segment)), token);
    assert.equal(
      resolveTokenRoute(Tokens, identity.address.toUpperCase()),
      token,
    );
    assert.equal(
      resolveTokenRoute(
        Tokens,
        `${identity.chain}:${identity.address.toUpperCase()}`,
      ),
      token,
    );
    assert.equal(routes.has(segment), false);
    routes.add(segment);
  }
  assert.deepEqual(Tokens, before);
  assert.equal(routes.size, Tokens.length);
});

test("encoded colon canonical params match once and never trigger a self redirect", () => {
  for (const token of Tokens) {
    const segment = tokenRouteSegment(token);
    const encoded = encodeURIComponent(segment);
    assert.equal(tokenRouteMatchesCanonical(token, segment), true);
    assert.equal(tokenRouteMatchesCanonical(token, encoded), true);
    assert.equal(resolveTokenRoute(Tokens, encoded), token);
    assert.equal(isLocalTokenRoute(encoded), true);
    assert.equal(tokenRouteMatchesCanonical(token, token.id), false);
    assert.equal(
      tokenRouteMatchesCanonical(token, segment.toUpperCase()),
      false,
    );
    assert.equal(
      tokenRouteMatchesCanonical(token, encodeURIComponent(encoded)),
      false,
    );
    assert.equal(tokenRouteMatchesCanonical(token, "%E0%A4%A"), false);
    assert.equal(isLocalTokenRoute(encodeURIComponent(encoded)), false);
  }
  assert.equal(isLocalTokenRoute("demo%2Dlaunch%2Dlegacy"), true);
});

test("a contract repeated across chains requires chain context; duplicate same-chain matches never choose an arbitrary token", () => {
  const address = "0x2222222222222222222222222222222222222222";
  const asset = {
    ...Tokens[0],
    id: "asset-live",
    chain: "assetchain",
    contractAddress: address,
  };
  const bnb = { ...asset, id: "bnb-live", chain: "bnb" };
  assert.equal(tokenContractIdentity(asset).source, "contract");
  assert.equal(resolveTokenRoute([asset, bnb], address), undefined);
  assert.equal(resolveTokenRoute([asset, bnb], `assetchain:${address}`), asset);
  assert.equal(resolveTokenRoute([asset, bnb], `bnb:${address}`), bnb);
  assert.notEqual(tokenHref(asset), tokenHref(bnb));
  assert.equal(
    resolveTokenRoute(
      [asset, { ...asset, id: "collision" }],
      `assetchain:${address}`,
    ),
    undefined,
  );
  assert.equal(resolveTokenRoute([asset, { ...asset }], asset.id), undefined);
  assert.equal(resolveTokenRoute([asset], asset.owner), undefined);
});

test("malformed, missing, unsupported and unknown identities never use an owner wallet or another record", () => {
  for (const value of [
    "",
    "01",
    "9999",
    "constructor",
    "__proto__",
    "../1",
    "1/2",
    "%E0%A4%A",
    "0x123",
    `0x${"0".repeat(40)}`,
    "ethereum:0x2222222222222222222222222222222222222222",
    "assetchain:0x2222222222222222222222222222222222222222:extra",
  ])
    assert.equal(resolveTokenRoute(Tokens, value), undefined);
  const unknown = { ...Tokens[0], id: "unknown-token", chain: "assetchain" };
  assert.equal(tokenContractIdentity(unknown), undefined);
  assert.equal(
    tokenContractIdentity({ ...unknown, contractAddress: "0x123" }),
    undefined,
  );
  assert.equal(
    tokenContractIdentity({ ...Tokens[0], contractAddress: "0x123" }),
    undefined,
  );
  assert.equal(
    tokenContractIdentity({
      ...unknown,
      chain: "ethereum",
      contractAddress: "0x2222222222222222222222222222222222222222",
    }),
    undefined,
  );
  assert.equal(isLocalTokenRoute("9999"), false);
  assert.equal(isLocalTokenRoute("bnb:bnb"), false);
  assert.equal(isLocalTokenRoute("demo-launch-legacy"), true);
  assert.equal(isLocalTokenRoute("demo-market-1"), true);
  assert.equal(
    isLocalTokenRoute("assetchain:0x2222222222222222222222222222222222222222"),
    true,
  );
  // Swap native assets have no ERC-20 contract; their separate detail routing stays intact.
  for (const token of [
    { id: "assetchain:rwa", chain: "assetchain" },
    { id: "bnb:bnb", chain: "bnb" },
  ])
    assert.equal(tokenContractIdentity(token), undefined);
});

test("dynamic market arrivals on both chains retain canonical identity through price updates and expire with their session", () => {
  let state = createMarketSnapshot();
  state = addMarketToken(state, 1000, "assetchain");
  state = addMarketToken(state, 1001, "bnb");
  const arrivals = state.tokens.filter((token) =>
    token.id.startsWith("demo-market-"),
  );
  assert.equal(arrivals.length, 2);
  for (const token of arrivals) {
    const identity = tokenContractIdentity(token);
    const route = tokenRouteSegment(token);
    assert.equal(identity.source, "demo");
    assert.equal(identity.address, demoTokenDetails(token).contractAddress);
    assert.equal(resolveTokenRoute(state.tokens, route), token);
    assert.equal(resolveTokenRoute(state.tokens, token.id), token);
    assert.equal(resolveTokenRoute([], route), undefined);
    assert.equal(isLocalTokenRoute(route), true);
    assert.equal(
      tokenRouteSegment({ ...token, marketCap: token.marketCap * 2 }),
      route,
    );
    assert.equal(tokenChainKey(token), `${token.chain}:${token.id}`);
  }
});

test("completed Asset launches retain contract links and legacy session recovery without opening the unsupported BNB launch gate", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1792400000000 });
  const account = "0x2222222222222222222222222222222222222222";
  for (const [index, chain] of ["assetchain"].entries()) {
    const details = sampleLaunchDetails(
      new File(["sample-image"], "sample.jpg", { type: "image/jpeg" }),
      "quick",
      index + 1,
    );
    const pending = createDemoLaunchExecutor("success")({
      input: { chain, account, details },
      signal: new AbortController().signal,
      onProgress() {},
    });
    t.mock.timers.tick(7000);
    const result = await pending;
    const token = createDemoLaunchToken(details, result, "blob:local-sample");
    const segment = tokenRouteSegment(token);
    assert.equal(resolveTokenRoute([token], token.id), token);
    assert.equal(resolveTokenRoute([token], segment), token);
    assert.equal(resolveTokenRoute(Tokens, segment), undefined);
    assert.equal(tokenContractIdentity(token).source, "demo");
    assert.equal(
      tokenContractIdentity(token).address,
      demoTokenDetails(token).contractAddress,
    );
    assert.equal(tokenHref(token), `/token/${segment}`);
    assert.notEqual(tokenContractIdentity(token).address, account);
    assert.equal(token.id, result.deployment.id);
    assert.equal("contractAddress" in token, false);
    assert.equal(token.marketCap, 0);
  }
  const details = sampleLaunchDetails(
    new File(["sample-image"], "sample.jpg", { type: "image/jpeg" }),
    "quick",
    3,
  );
  await assert.rejects(
    createDemoLaunchExecutor("success")({
      input: { chain: "bnb", account, details },
      signal: new AbortController().signal,
      onProgress() {},
    }),
    (error) => error.code === "configuration-unavailable",
  );
});

test("canonical redirects preserve query values and legacy unknown links stay safely encoded", () => {
  const href = tokenHref(Tokens[0]);
  const result = appendTokenRouteQuery(href, {
    interval: "1d",
    note: ["a/b", "x & y"],
    empty: "",
    missing: undefined,
  });
  const url = new URL(result, "https://moonpie.example");
  assert.equal(url.pathname, href);
  assert.equal(url.searchParams.get("interval"), "1d");
  assert.deepEqual(url.searchParams.getAll("note"), ["a/b", "x & y"]);
  assert.equal(url.searchParams.get("empty"), "");
  assert.equal(appendTokenRouteQuery(href, {}), href);
  assert.equal(tokenHref("a/b?x=1#c"), "/token/a%2Fb%3Fx%3D1%23c");
  assert.equal(
    parseTokenContractRoute("0x2222222222222222222222222222222222222222").chain,
    undefined,
  );
});
