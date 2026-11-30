import assert from "node:assert/strict";
import { test } from "node:test";
import {
  classifyTestnetTradeRpcError,
  fetchTestnetTradeRpc,
} from "../lib/testnet/trade-rpc.ts";

const endpoint = "https://testnet.example";
const body = JSON.stringify({
  jsonrpc: "2.0",
  id: 1,
  method: "eth_chainId",
  params: [],
});

test("transient node errors, contract reverts and invalid requests remain distinct", () => {
  assert.equal(classifyTestnetTradeRpcError({ code: -32005 }), "unavailable");
  assert.equal(
    classifyTestnetTradeRpcError({ code: -32000, message: "header not found" }),
    "unavailable",
  );
  assert.equal(classifyTestnetTradeRpcError({ code: 3 }), "rejected");
  assert.equal(classifyTestnetTradeRpcError({ code: -32602 }), "invalid");
});

test("transient fetch and rate-limit failures retry the same read once", async () => {
  for (const error of [
    new TypeError("Failed to fetch"),
    Response.json({}, { status: 429 }),
  ]) {
    let attempts = 0;
    const response = await fetchTestnetTradeRpc(
      async (url, request) => {
        assert.equal(url, endpoint);
        assert.equal(request.body, body);
        assert.equal(request.credentials, "omit");
        if (++attempts === 1) {
          if (error instanceof Error) throw error;
          return error;
        }
        return Response.json({ result: "0xa5b5" });
      },
      endpoint,
      body,
      undefined,
      4_000,
    );
    assert.equal(attempts, 2);
    assert.deepEqual(await response.json(), { result: "0xa5b5" });
  }
});

test("contract results and rejected HTTP requests are returned without retry", async () => {
  for (const status of [200, 400]) {
    let attempts = 0;
    const response = await fetchTestnetTradeRpc(
      async () => {
        attempts++;
        return Response.json({ error: "Execution reverted" }, { status });
      },
      endpoint,
      body,
      undefined,
      4_000,
    );
    assert.equal(attempts, 1);
    assert.equal(response.status, status);
  }
});

test("a superseded request cannot start a retry", async () => {
  let attempts = 0;
  const controller = new AbortController();
  await assert.rejects(
    fetchTestnetTradeRpc(
      async () => {
        attempts++;
        controller.abort();
        throw new TypeError("Failed to fetch");
      },
      endpoint,
      body,
      controller.signal,
      4_000,
    ),
  );
  assert.equal(attempts, 1);
});
