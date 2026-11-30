import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createLaunchpadReadonlyRpc,
  formatTestnetUnits,
  LAUNCHPAD_TESTNET,
  launchpadRpc,
  readLaunchpadBalances,
  TestnetReadError,
  validateLaunchpadDeployment,
} from "../lib/testnet/launchpad-rpc.ts";

const account = "0x1234567890123456789012345678901234567890";
const block = "0x1234";
const word = (value) => `0x${BigInt(value).toString(16).padStart(64, "0")}`;
const addressWord = (value) => `0x${value.slice(2).padStart(64, "0")}`;
const symbol = (value) =>
  `${word(32)}${word(Buffer.byteLength(value)).slice(2)}${Buffer.from(value).toString("hex").padEnd(64, "0")}`;
const getters = new Map([
  ["0x3013ce29", addressWord(LAUNCHPAD_TESTNET.paymentToken)],
  ["0x7dc0d1d0", addressWord(LAUNCHPAD_TESTNET.oracle)],
  ["0x57e08f1e", addressWord(LAUNCHPAD_TESTNET.implementation)],
  ["0x2f3a3d5d", addressWord(LAUNCHPAD_TESTNET.tokenImplementation)],
  ["0x5b549182", addressWord(LAUNCHPAD_TESTNET.dexFactory)],
  ["0xb44a2722", addressWord(LAUNCHPAD_TESTNET.positionManager)],
  ["0x85131976", word(50000n * 10n ** 18n)],
  ["0x24bcdfbd", word(100)],
  ["0xcdd78cfc", word(0)],
]);

function mockedRpc(override = () => undefined) {
  const calls = [];
  const fetcher = async (url, init) => {
    assert.equal(url, "https://enugu-rpc.assetchain.org");
    assert.equal(init.method, "POST");
    assert.equal(init.credentials, "omit");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    assert.ok(init.signal);
    const request = JSON.parse(init.body);
    calls.push(request);
    const changed = await override(request, init);
    if (changed instanceof Response) return changed;
    let result = changed;
    if (changed === undefined) {
      switch (request.method) {
        case "eth_chainId":
          result = "0xa5b5";
          break;
        case "eth_blockNumber":
          result = block;
          break;
        case "eth_getCode":
          result = "0x60016000";
          break;
        case "eth_getBalance":
          result = "0x20000000000001";
          break;
        case "eth_call": {
          const [{ to, data }] = request.params;
          if (to.toLowerCase() === LAUNCHPAD_TESTNET.factory.toLowerCase()) {
            result = getters.get(data);
          } else if (data === "0x313ce567") result = word(18);
          else if (data === "0x95d89b41") result = symbol("TKN");
          else if (data === "0x06fdde03") result = symbol("Token");
          else if (data.startsWith("0x70a08231"))
            result = word(123456789012345678901234567890n);
          break;
        }
        default:
          assert.fail(`Unexpected method ${request.method}`);
      }
    }
    return Response.json({ jsonrpc: "2.0", id: request.id, result });
  };
  return { fetcher, calls };
}

function rejectsCode(promise, code) {
  return assert.rejects(
    promise,
    (error) => error instanceof TestnetReadError && error.code === code,
  );
}

test("deployment observations validate every pinned dependency at one block and do not enable execution", async () => {
  const { fetcher, calls } = mockedRpc();
  const deployment = await validateLaunchpadDeployment({ fetcher });
  assert.equal(deployment.chainId, 42421);
  assert.equal(deployment.blockNumber, 4660n);
  assert.equal(deployment.paymentSymbol, "TKN");
  assert.equal(deployment.paymentName, "Token");
  assert.equal(deployment.paymentDecimals, 18);
  assert.equal(deployment.raiseTargetRaw, 50000n * 10n ** 18n);
  assert.equal(deployment.tradeFeeRaw, 100n);
  assert.equal(deployment.platformFeePercentageRaw, 0n);
  assert.equal(deployment.executionReady, false);
  assert.equal(deployment.transactionProtection, "unresolved");
  assert.equal(Object.keys(deployment.code).length, 7);
  for (const size of Object.values(deployment.code)) assert.equal(size, 4);
  for (const call of calls.filter((call) => call.method.startsWith("eth_"))) {
    if (!["eth_chainId", "eth_blockNumber"].includes(call.method))
      assert.equal(call.params[1], block);
  }
  assert.deepEqual(
    new Set(
      calls
        .filter((call) => call.method === "eth_getCode")
        .map((call) => call.params[0].toLowerCase()),
    ),
    new Set(
      [
        LAUNCHPAD_TESTNET.factory,
        LAUNCHPAD_TESTNET.paymentToken,
        LAUNCHPAD_TESTNET.implementation,
        LAUNCHPAD_TESTNET.tokenImplementation,
        LAUNCHPAD_TESTNET.oracle,
        LAUNCHPAD_TESTNET.dexFactory,
        LAUNCHPAD_TESTNET.positionManager,
      ].map((value) => value.toLowerCase()),
    ),
  );
});

test("wrong chain stops before factory, token or wallet reads", async () => {
  const { fetcher, calls } = mockedRpc((request) =>
    request.method === "eth_chainId" ? "0xa5b4" : undefined,
  );
  await rejectsCode(validateLaunchpadDeployment({ fetcher }), "wrong-chain");
  assert.equal(calls.length, 1);
});

test("missing deployed code is unavailable rather than a zero balance", async () => {
  const { fetcher } = mockedRpc((request) =>
    request.method === "eth_getCode" ? "0x" : undefined,
  );
  await rejectsCode(
    readLaunchpadBalances(account, { fetcher }),
    "missing-code",
  );
});

test("changed factory payment identity is rejected without querying the unreviewed token", async () => {
  const changedToken = "0x9999999999999999999999999999999999999999";
  const { fetcher, calls } = mockedRpc((request) =>
    request.method === "eth_call" && request.params[0].data === "0x3013ce29"
      ? addressWord(changedToken)
      : undefined,
  );
  await rejectsCode(
    validateLaunchpadDeployment({ fetcher }),
    "deployment-mismatch",
  );
  assert.equal(
    calls.some((call) => call.params?.[0]?.to === changedToken),
    false,
  );
});

test("native and payment balances preserve integers beyond Number precision and wallet calldata", async () => {
  const { fetcher, calls } = mockedRpc();
  const balances = await readLaunchpadBalances(
    account.toUpperCase().replace("0X", "0x"),
    { fetcher },
  );
  assert.equal(balances.nativeRaw, 9007199254740993n);
  assert.equal(balances.paymentRaw, 123456789012345678901234567890n);
  assert.equal(balances.paymentSymbol, "TKN");
  const balanceCall = calls.find((call) => call.method === "eth_getBalance");
  assert.deepEqual(balanceCall.params, [account, block]);
  const tokenCall = calls.find(
    (call) =>
      call.method === "eth_call" &&
      call.params[0].data.startsWith("0x70a08231"),
  );
  assert.equal(
    tokenCall.params[0].to.toLowerCase(),
    LAUNCHPAD_TESTNET.paymentToken.toLowerCase(),
  );
  assert.equal(
    tokenCall.params[0].data,
    `0x70a08231${account.slice(2).padStart(64, "0")}`,
  );
  assert.equal(tokenCall.params[1], block);
  assert.equal(
    calls.some((call) => /send|sign|requestAccounts/.test(call.method)),
    false,
  );
});

test("malformed and zero accounts are rejected before any request", async () => {
  const { fetcher, calls } = mockedRpc();
  for (const value of ["0x1234", "not-an-address", `0x${"0".repeat(40)}`])
    await rejectsCode(
      readLaunchpadBalances(value, { fetcher }),
      "invalid-account",
    );
  assert.equal(calls.length, 0);
});

test("RPC error, invalid id, malformed numeric result and HTTP failure never become zero", async () => {
  const errorReplies = [
    (request) =>
      Response.json({
        jsonrpc: "2.0",
        id: request.id,
        error: { code: -32000, message: "private upstream detail" },
      }),
    (request) =>
      Response.json({ jsonrpc: "2.0", id: request.id + 1, result: "0xa5b5" }),
    () => "0x00",
    () => "42421",
    () => new Response("temporary failure", { status: 503 }),
  ];
  for (const reply of errorReplies) {
    const { fetcher } = mockedRpc(reply);
    await assert.rejects(validateLaunchpadDeployment({ fetcher }), (error) => {
      assert.equal(error instanceof TestnetReadError, true);
      assert.equal(error.message.includes("private upstream"), false);
      return true;
    });
  }
});

test("payment balance error cannot silently return a partial zero result", async () => {
  const { fetcher } = mockedRpc((request) =>
    request.method === "eth_call" &&
    request.params[0].data.startsWith("0x70a08231")
      ? "0x"
      : undefined,
  );
  await rejectsCode(
    readLaunchpadBalances(account, { fetcher }),
    "invalid-rpc-response",
  );
});

test("unverified decimals and malformed symbol ABI are rejected", async () => {
  const { fetcher } = mockedRpc((request) =>
    request.method === "eth_call" && request.params[0].data === "0x313ce567"
      ? word(6)
      : undefined,
  );
  await rejectsCode(
    validateLaunchpadDeployment({ fetcher }),
    "invalid-token-metadata",
  );
  const invalidSymbol = mockedRpc((request) =>
    request.method === "eth_call" && request.params[0].data === "0x95d89b41"
      ? `${word(64)}${word(3).slice(2)}${"544b4e".padEnd(64, "0")}`
      : undefined,
  );
  await rejectsCode(
    validateLaunchpadDeployment(invalidSymbol),
    "invalid-rpc-response",
  );
});

test("caller cancellation before and after transport rejects stale data", async () => {
  const before = new AbortController();
  before.abort();
  const unused = mockedRpc();
  await rejectsCode(
    validateLaunchpadDeployment({
      fetcher: unused.fetcher,
      signal: before.signal,
    }),
    "aborted",
  );
  assert.equal(unused.calls.length, 0);
  const after = new AbortController();
  const mocked = mockedRpc((request) => {
    if (request.method === "eth_chainId") after.abort();
  });
  await rejectsCode(
    validateLaunchpadDeployment({
      fetcher: mocked.fetcher,
      signal: after.signal,
    }),
    "aborted",
  );
});

test("exact display keeps tiny fractions and does not introduce rounding or ellipsis", () => {
  assert.equal(
    formatTestnetUnits(123456789012345678901234567890n, 18),
    "123456789012.34567890123456789",
  );
  assert.equal(formatTestnetUnits(1n, 18), "0.000000000000000001");
  assert.equal(formatTestnetUnits(0n, 18), "0");
  assert.equal(formatTestnetUnits(125n, 0), "125");
  for (const [value, decimals] of [
    [-1n, 18],
    [1, 18],
    [1n, 1.2],
    [1n, 37],
  ])
    assert.throws(() => formatTestnetUnits(value, decimals), RangeError);
});

test("recovery transport validates the RPC chain and refuses signing or transaction submission", async () => {
  const hash = `0x${"1".repeat(64)}`;
  const { fetcher, calls } = mockedRpc((request) =>
    request.method === "eth_getTransactionReceipt"
      ? new Response(
          JSON.stringify({ jsonrpc: "2.0", id: request.id, result: null }),
          { headers: { "content-type": "application/json" } },
        )
      : undefined,
  );
  assert.equal(
    await launchpadRpc("eth_getTransactionReceipt", [hash], { fetcher }),
    null,
  );
  assert.deepEqual(
    calls.map((call) => call.method),
    ["eth_chainId", "eth_getTransactionReceipt"],
  );
  for (const method of [
    "eth_sendTransaction",
    "eth_sendRawTransaction",
    "personal_sign",
    "wallet_switchEthereumChain",
  ])
    await rejectsCode(
      launchpadRpc(method, [], { fetcher }),
      "invalid-rpc-response",
    );
  assert.equal(calls.length, 2);
});

test("readonly recovery wrapper preserves outer and operation cancellation", async () => {
  const { fetcher, calls } = mockedRpc();
  const outer = new AbortController();
  const operation = new AbortController();
  const rpc = createLaunchpadReadonlyRpc({ fetcher, signal: outer.signal });
  assert.equal(await rpc("eth_blockNumber", [], operation.signal), block);
  operation.abort();
  await rejectsCode(rpc("eth_blockNumber", [], operation.signal), "aborted");
  await rejectsCode(rpc("eth_sendTransaction", []), "invalid-rpc-response");
  outer.abort();
  await rejectsCode(rpc("eth_blockNumber", []), "aborted");
  assert.equal(calls.length, 2);
});
