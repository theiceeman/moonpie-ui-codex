import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchTestnetBackend } from "../lib/testnet/backend-fetch.ts";

test("preview transport uses a server credential only on the exact HTTPS backend", async () => {
  const origin = "https://moonpie-fixture.ngrok-free.dev";
  const key = "a".repeat(64);
  const url = `${origin}/api/launchpad/markets?chain=BSC`;
  const secretNames = [
    "MOONPIE_TESTNET_PREVIEW_ORIGIN",
    "MOONPIE_TESTNET_PREVIEW_KEY",
  ];
  const previous = secretNames.map((name) => process.env[name]);
  let calls = 0;
  const init = { headers: { Authorization: "Bearer wallet-fixture" } };
  const upstream = async (target, options) => {
    calls++;
    assert.equal(target, url);
    assert.equal(options.headers.get("X-MoonPie-Preview-Key"), key);
    assert.equal(options.headers.get("Authorization"), "Bearer wallet-fixture");
    assert.equal(options.headers.get("ngrok-skip-browser-warning"), "1");
    assert.equal(options.redirect, "error");
    return Response.json({ error: true }, { status: 403 });
  };
  try {
    process.env[secretNames[0]] = origin;
    process.env[secretNames[1]] = key;
    assert.equal((await fetchTestnetBackend(upstream, url, init)).status, 403);
    for (const target of [
      url.replace("https:", "http:"),
      url.replace("moonpie-fixture", "rpc-fixture"),
      url.replace("/api/launchpad/markets", "/admin/tasks"),
    ]) {
      await assert.rejects(
        fetchTestnetBackend(upstream, target, init),
        /not configured/,
      );
    }
    assert.equal(calls, 1);
    const denied = () =>
      Response.json(
        { error: true },
        { status: 403, headers: { "X-MoonPie-Preview-Denied": "1" } },
      );
    await assert.rejects(fetchTestnetBackend(denied, url, init), /unavailable/);
    delete process.env[secretNames[1]];
    await assert.rejects(
      fetchTestnetBackend(upstream, url, init),
      /not configured/,
    );
  } finally {
    for (const [index, name] of secretNames.entries()) {
      if (previous[index] === undefined) delete process.env[name];
      else process.env[name] = previous[index];
    }
  }
});
