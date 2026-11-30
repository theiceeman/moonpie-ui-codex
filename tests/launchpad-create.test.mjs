import assert from "node:assert/strict";
import { test } from "node:test";
import {
  requireTestnetCreationProfile,
  TESTNET_MARKETS,
  TESTNET_PROTECTED_DEPLOYMENTS,
} from "../lib/testnet/config.ts";
import { requestArtworkIntent } from "../lib/testnet/launch-artwork-intent.ts";
import {
  approveTestnetLaunch,
  encodeTestnetLaunch,
  executeTestnetLaunch,
  inspectTestnetLaunchSubmission,
  previewTestnetLaunchPurchase,
  quoteTestnetLaunch,
  testnetLaunchIntentKey,
} from "../lib/testnet/launchpad-create.ts";

const account = `0x${"2".repeat(40)}`,
  token = `0x${"3".repeat(40)}`,
  exchange = `0x${"4".repeat(40)}`;
const hash = `0x${"a".repeat(64)}`,
  blockHash = `0x${"b".repeat(64)}`;
const scale = 10n ** 18n;
const w = (x) => BigInt(x).toString(16).padStart(64, "0");
const aw = (x) => x.slice(2).toLowerCase().padStart(64, "0");
const uint = (x) => `0x${w(x)}`,
  addr = (x) => `0x${aw(x)}`;
const text = (x) =>
  `0x${w(32)}${w(Buffer.byteLength(x))}${Buffer.from(x)
    .toString("hex")
    .padEnd(Math.ceil(Buffer.byteLength(x) / 32) * 64, "0")}`;
const clone = (x) =>
  `0x363d3d373d3d3d363d73${x.slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3`;

test("artwork intent uses the authenticated same-origin API and retains its UUID across the prepare and hash handoff", async () => {
  const intentId = "8d1b9a0a-0dc8-4d3f-9baf-3dffa245b457";
  const calldataSuffix = `4d504931${"a".repeat(64)}`;
  const requests = [];
  const fetcher = async (url, init) => {
    requests.push({ url, ...init });
    return Response.json(
      init.method === "POST"
        ? { intentId, status: "prepared", calldataSuffix }
        : {
            intentId,
            status: "applied",
            transactionHash: hash,
            tokenAddress: token,
          },
    );
  };
  const body = {
    requestId: intentId,
    factory: account,
    paymentToken: exchange,
    name: "Artwork",
    symbol: "ART",
    data: "0x12345678",
    logoUrl:
      "https://res.cloudinary.com/ddoyuoj0l/image/upload/token/fixture.png",
  };
  const prepare = { method: "POST", body };
  assert.deepEqual(
    await requestArtworkIntent(
      "assetchain",
      "verified-token",
      prepare,
      undefined,
      fetcher,
    ),
    { intentId, status: "prepared", calldataSuffix },
  );
  const attach = {
    method: "PUT",
    id: intentId,
    body: { transactionHash: hash },
  };
  assert.deepEqual(
    await requestArtworkIntent(
      "bnb",
      "verified-token",
      attach,
      undefined,
      fetcher,
    ),
    { intentId, status: "applied", transactionHash: hash, tokenAddress: token },
  );
  assert.equal(
    requests[0].url,
    "/api/launchpad/testnet/launch/intent?chain=ASSETCHAIN",
  );
  assert.deepEqual(JSON.parse(requests[0].body), body);
  assert.equal(
    requests[1].url,
    `/api/launchpad/testnet/launch/intent?chain=BSC&id=${intentId}`,
  );
  assert.equal(requests[1].headers.Authorization, "Bearer verified-token");
  assert.equal(requests[1].keepalive, true);
  await assert.rejects(
    requestArtworkIntent(
      "bnb",
      "verified-token",
      {
        ...attach,
        body: { transactionHash: blockHash },
      },
      undefined,
      fetcher,
    ),
    /belongs to a different transaction/,
  );
});

function setup(chain = "assetchain", state = {}) {
  const config = state.legacyReceipt
      ? TESTNET_MARKETS[chain]
      : requireTestnetCreationProfile(chain),
    tokenImplementation = config.tokenImplementation || `0x${"5".repeat(40)}`,
    oracle = config.oracle || `0x${"6".repeat(40)}`;
  const input = {
    chain,
    chainId: config.chainId,
    account,
    providerId: "brave",
    name: "Papi",
    symbol: "PAPI",
    initialPurchaseAmount: "0",
    teamAllocation: 0,
    draftKey: "image-and-metadata-v1",
  };
  const calls = [],
    sends = [],
    submissions = [];
  let mode = "testnet",
    current = true;
  const provider = {
    request: async ({ method, params }) => {
      calls.push({ wallet: method });
      if (method === "eth_chainId")
        return `0x${(state.walletChain ?? input.chainId).toString(16)}`;
      if (method === "eth_accounts") return [state.account ?? account];
      if (method === "eth_sendTransaction") {
        sends.push(params[0]);
        if (params[0].data.startsWith("0x095ea7b3") && state.confirmed)
          state.allowance = BigInt(`0x${params[0].data.slice(-64)}`);
        if (state.switchOnSend) {
          mode = "demo";
          current = false;
        }
        return hash;
      }
      throw Error(method);
    },
  };
  const fetcher = async (url, init) => {
    assert.equal(url, config.rpc);
    const { id, method, params } = JSON.parse(init.body);
    calls.push({ method, params });
    let result;
    if (method === "eth_chainId") result = `0x${input.chainId.toString(16)}`;
    else if (method === "eth_blockNumber") result = "0x66";
    else if (method === "eth_gasPrice") result = "0x3b9aca00";
    else if (method === "eth_getCode") {
      const to = params[0].toLowerCase();
      result =
        to === config.factory.toLowerCase()
          ? `0x600163${chain === "bnb" ? "5c797310" : "0f4e2456"}00`
          : to === token
            ? clone(tokenImplementation)
            : to === exchange
              ? clone(
                  state.badClone ? tokenImplementation : config.implementation,
                )
              : "0x6001600055";
    } else if (method === "eth_estimateGas") {
      if (
        params[0].to.toLowerCase() === config.factory.toLowerCase() &&
        state.gasRequiresApproval &&
        BigInt(state.allowance ?? 0) === 0n
      )
        throw Error("allowance missing");
      result =
        params[0].to.toLowerCase() === config.payment.toLowerCase()
          ? "0xc350"
          : "0x7a120";
    } else if (method === "eth_getTransactionReceipt") {
      if (!state.confirmed) result = null;
      else
        result = {
          transactionHash: hash,
          from: account,
          to: sends.at(-1)?.to,
          blockNumber: "0x64",
          blockHash,
          status: state.reverted ? "0x0" : "0x1",
          gasUsed: "0x7a120",
          effectiveGasPrice: "0x3b9aca00",
          logs:
            state.noEvent || sends.at(-1)?.data.startsWith("0x095ea7b3")
              ? []
              : [
                  {
                    address: config.factory,
                    transactionHash: hash,
                    topics: [
                      "0xd7b4770d872cf541c7302a5671e3ceb80df26b15aacab2ba0f395c3056b9ad5f",
                    ],
                    data: `0x${aw(token)}${aw(exchange)}${aw(state.wrongCreator ? token : account)}`,
                  },
                ],
        };
    } else if (method === "eth_getTransactionByHash")
      result = {
        hash,
        from: account,
        to: sends.at(-1)?.to,
        input: state.strippedCalldata
          ? sends.at(-1)?.data.slice(0, -72)
          : sends.at(-1)?.data,
        value: "0x0",
        blockNumber: "0x64",
        blockHash,
        chainId: `0x${input.chainId.toString(16)}`,
      };
    else if (method === "eth_getBlockByNumber")
      result = {
        number: params[0],
        hash: state.reorg ? hash : blockHash,
        timestamp: "0x69000000",
      };
    else if (method === "eth_call") {
      const { to: rawTo, data } = params[0],
        to = rawTo.toLowerCase(),
        selector = data.slice(0, 10);
      if (
        to === config.factory.toLowerCase() &&
        selector === "0x3013ce29" &&
        chain === "bnb"
      )
        throw Error("BSC factory has no paymentToken getter");
      if (
        to === config.factory.toLowerCase() &&
        selector === "0x1819e143" &&
        chain === "bnb"
      )
        throw Error("BSC allocation has a payment argument");
      if (selector === "0x57e08f1e") result = addr(config.implementation);
      else if (selector === "0x2f3a3d5d")
        result = addr(
          state.wrongTokenImplementation ? exchange : tokenImplementation,
        );
      else if (selector === "0x3013ce29") result = addr(config.payment);
      else if (selector === "0xb1c5578c")
        result = uint(state.unsupported ? 0 : 1);
      else if (selector === "0x313ce567") result = uint(18);
      else if (selector === "0x95d89b41")
        result = text(to === token ? input.symbol : "TKN");
      else if (selector === "0x06fdde03") result = text(input.name);
      else if (selector === "0x18160ddd") result = uint(1_000_000_000n * scale);
      else if (selector === "0x70a08231")
        result = uint(state.balance ?? 200_000n * scale);
      else if (selector === "0xdd62ed3e") result = uint(state.allowance ?? 0);
      else if (selector === "0x1819e143" || selector === "0x8528f6b4") {
        assert.equal(selector, chain === "bnb" ? "0x8528f6b4" : "0x1819e143");
        if (chain === "bnb") assert.equal(data.slice(-64), aw(config.payment));
        result = uint(input.teamAllocation === 0 ? 0 : 100n * scale);
      } else if (selector === "0xcdd78cfc")
        result = uint(chain === "bnb" ? scale : 0);
      else if (selector === "0x7dc0d1d0") result = addr(oracle);
      else if (selector === "0x7c5e2795") result = uint(4500000000000);
      else if (selector === "0x24bcdfbd")
        result = uint(chain === "bnb" ? 1 : 100);
      else if (selector === "0xd73792a9") result = uint(10000);
      else if (selector === "0x8e15f473" || selector === "0xcfed246b")
        result = `0x${w((chain === "bnb" ? 3n : 2n) * scale)}${w(1000)}`;
      else if (selector === "0xfc0c546a") result = addr(token);
      else if (selector === "0x842a2a10") result = addr(exchange);
      else if (selector === "0x095ea7b3")
        result = uint(state.approveFalse ? 0 : 1);
      else if (selector === "0x0f4e2456" || selector === "0x5c797310")
        result = state.invalidSimulation
          ? "0x"
          : `0x${aw(token)}${aw(exchange)}`;
      else throw Error(`Unexpected ${to} ${data}`);
    } else throw Error(method);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), {
      status: 200,
    });
  };
  const options = {
    provider,
    fetcher,
    mode: () => mode,
    currentIntent: () => testnetLaunchIntentKey(input),
    isCurrent: () => current,
    onSubmitted: (x) => submissions.push(x),
    receiptAttempts: 1,
    pollIntervalMs: 0,
  };
  return { input, options, state, calls, sends, submissions };
}

for (const chain of ["assetchain", "bnb"]) {
  test(`${chain}: artwork must be durably prepared before create simulation and wallet submission`, async () => {
    const s = setup(chain, { confirmed: true });
    const q = await quoteTestnetLaunch(s.input, s.options);
    const suffix = `4d504931${"a".repeat(64)}`;
    let prepared = false;
    await assert.rejects(
      executeTestnetLaunch(q, {
        ...s.options,
        beforeCreate: async () => "malformed",
      }),
      { code: "intent-unavailable" },
    );
    assert.deepEqual(s.sends, []);
    const result = await executeTestnetLaunch(q, {
      ...s.options,
      beforeCreate: async (fresh) => {
        assert.equal(fresh.data, q.data);
        assert.deepEqual(s.sends, []);
        prepared = true;
        return suffix;
      },
      beforeWallet: () => {
        assert.equal(prepared, true);
        for (const method of ["eth_call", "eth_estimateGas"])
          assert.ok(
            s.calls.some(
              (call) =>
                call.method === method &&
                call.params[0].data === q.data + suffix,
            ),
          );
      },
      onSubmitted: (record) => {
        assert.equal(
          s.calls.some((call) => call.method === "eth_getTransactionReceipt"),
          false,
        );
        s.submissions.push(record);
      },
    });
    assert.equal(result.status, "confirmed");
    assert.equal(result.submission.data, q.data + suffix);
    assert.equal(s.sends.length, 1);
    assert.equal(s.sends[0].data, result.submission.data);
    assert.deepEqual(s.submissions, [result.submission]);
    s.state.strippedCalldata = true;
    assert.equal(
      (
        await inspectTestnetLaunchSubmission(result.submission, {
          fetcher: s.options.fetcher,
        })
      ).status,
      "unknown",
    );
  });

  test(`${chain}: launch preview estimates both Quick units and Structured without wallet writes or gas checks`, async () => {
    const s = setup(chain);
    const quote = (details) =>
      previewTestnetLaunchPurchase({ ...s.input, ...details }, s.options);
    const payment = await quote({ initialPurchaseAmount: "10" });
    assert.deepEqual(payment, {
      tokenAmount: chain === "bnb" ? "6666000" : "4400000",
      purchaseCost: "10",
      paymentSymbol: "TKN",
    });
    const requested = await quote({
      initialPurchaseAmount: "10.5",
      initialPurchaseUnit: "token",
    });
    assert.equal(requested.tokenAmount, "11");
    assert.ok(Number(requested.purchaseCost) > 0);
    const saturated = await quote({ initialPurchaseAmount: "34548" });
    assert.equal(
      saturated.tokenAmount,
      chain === "bnb" ? "792000000" : "800000000",
    );
    s.input.teamAllocation = 2;
    const structured = await quote({});
    assert.deepEqual(structured, {
      tokenAmount: "200000000",
      purchaseCost: "100",
      paymentSymbol: "TKN",
    });
    assert.deepEqual(s.sends, []);
    assert.equal(
      s.calls.some((entry) => entry.method === "eth_estimateGas"),
      false,
    );
  });

  test(`${chain}: zero-purchase launch quotes actual fees and sends the correct factory ABI`, async () => {
    const s = setup(chain, { confirmed: true }),
      q = await quoteTestnetLaunch(s.input, s.options);
    assert.equal(q.balanceSufficient, true);
    assert.equal(q.approvalRequired, false);
    assert.equal(q.paymentRequiredAmount, "0");
    assert.equal(q.paymentSymbol, "TKN");
    assert.equal(q.creationFeeAmount, "0");
    assert.equal(
      q.factory,
      TESTNET_PROTECTED_DEPLOYMENTS[chain].factory.toLowerCase(),
    );
    assert.equal(q.transactionFeeNative, "0.0005");
    assert.equal(q.nativeSymbol, TESTNET_MARKETS[chain].nativeSymbol);
    assert.equal(
      q.data.slice(0, 10),
      chain === "bnb" ? "0x5c797310" : "0x0f4e2456",
    );
    assert.equal(
      BigInt(`0x${q.data.slice(10, 74)}`),
      chain === "bnb" ? 160n : 128n,
    );
    if (chain === "bnb")
      assert.equal(q.data.slice(10 + 4 * 64, 10 + 5 * 64), aw(q.paymentToken));
    const r = await executeTestnetLaunch(q, s.options);
    assert.equal(r.status, "confirmed");
    assert.equal(r.deployment.profileId, "protected-v1");
    assert.equal(r.deployment.tokenAddress, token);
    assert.equal(r.deployment.exchangeAddress, exchange);
    assert.equal(r.deployment.creator, account);
    assert.equal(r.deployment.totalSupply, "1000000000");
    assert.equal(s.sends.length, 1);
    assert.equal(s.sends[0].to, q.factory);
    assert.equal(s.sends[0].value, "0x0");
  });
  test(`${chain}: the original legacy journal still verifies after creation switches factories`, async () => {
    const s = setup(chain, { confirmed: true, legacyReceipt: true });
    const config = TESTNET_MARKETS[chain],
      factory = config.factory.toLowerCase(),
      paymentToken = config.payment.toLowerCase(),
      data = encodeTestnetLaunch(s.input, "0", paymentToken);
    s.sends.push({ to: factory, data });
    const result = await inspectTestnetLaunchSubmission(
      {
        mode: "testnet",
        route: "launch",
        action: "create",
        hash,
        context: s.input,
        to: factory,
        data,
        factory,
        paymentToken,
        paymentRequiredRaw: "0",
        implementation: config.implementation.toLowerCase(),
        tokenImplementation: (
          config.tokenImplementation || `0x${"5".repeat(40)}`
        ).toLowerCase(),
        submittedAt: Date.now(),
      },
      { fetcher: s.options.fetcher },
    );
    assert.equal(result.status, "confirmed");
    assert.equal(result.deployment.profileId, "legacy-v0.0.9");
  });
  test(`${chain}: structured allocation calls its own payment-aware factory getter`, async () => {
    const s = setup(chain);
    s.input.teamAllocation = 1;
    const q = await quoteTestnetLaunch(s.input, s.options);
    assert.equal(q.allocationCostAmount, "100");
    assert.equal(q.paymentRequiredAmount, "100");
    assert.equal(q.approvalRequired, true);
    assert.equal(q.data.slice(10 + 3 * 64, 10 + 4 * 64), w(1));
  });
  test(`${chain}: token quantity is converted to actual payment units with contract fee rounding`, async () => {
    const s = setup(chain);
    s.input.initialPurchaseAmount = "10";
    s.input.initialPurchaseUnit = "token";
    const q = await quoteTestnetLaunch(s.input, s.options);
    assert.equal(q.initialTokenAmount, "10");
    assert.equal(
      q.initialPurchaseRaw,
      chain === "assetchain" ? "22727272727273" : "15001500150016",
    );
    assert.notEqual(q.paymentRequiredAmount, "10");
  });
}
test("insufficient initial buy remains a truthful quote with actual fees and a specific balance problem", async () => {
  const s = setup();
  s.input.initialPurchaseAmount = "345533434";
  const q = await quoteTestnetLaunch(s.input, s.options);
  assert.equal(q.balanceSufficient, false);
  assert.match(q.problem, /Insufficient/);
  assert.equal(q.paymentBalance, "200000");
  assert.equal(q.creationFeeAmount, "0");
  await assert.rejects(executeTestnetLaunch(q, s.options), {
    code: "insufficient-balance",
  });
  assert.equal(s.sends.length, 0);
});
test("approval is explicit, exact and separate from deployToken", async () => {
  const s = setup("bnb", { confirmed: true, gasRequiresApproval: true });
  s.input.initialPurchaseAmount = "12.5";
  const q = await quoteTestnetLaunch(s.input, s.options);
  assert.equal(q.transactionFeeNative, undefined);
  assert.equal(q.approvalTransactionFeeNative, "0.00005");
  assert.match(q.gasUnavailableReason, /after token approval/);
  await assert.rejects(executeTestnetLaunch(q, s.options), {
    code: "approval-required",
  });
  const approved = await approveTestnetLaunch(q, s.options);
  assert.equal(approved.status, "confirmed");
  assert.equal(approved.action, "approve");
  assert.equal(approved.deployment, undefined);
  assert.equal(
    s.sends[0].data,
    `0x095ea7b3${aw(q.factory)}${w((125n * scale) / 10n)}`,
  );
  const created = await executeTestnetLaunch(q, s.options);
  assert.equal(created.status, "confirmed");
  assert.equal(created.deployment.tokenAddress, token);
  assert.equal(s.sends.length, 2);
});
test("false ERC20 approval and stale selected-wallet/draft context stop before a signature", async () => {
  const s = setup("bnb", { approveFalse: true });
  s.input.initialPurchaseAmount = "1";
  const q = await quoteTestnetLaunch(s.input, s.options);
  await assert.rejects(approveTestnetLaunch(q, s.options), {
    code: "approval-refused",
  });
  assert.equal(s.sends.length, 0);
  s.state.approveFalse = false;
  s.input.draftKey = "changed-image";
  await assert.rejects(approveTestnetLaunch(q, s.options), {
    code: "stale-context",
  });
  assert.equal(s.sends.length, 0);
});
test("created hash survives switching mode while wallet confirmation is open", async () => {
  const s = setup("assetchain", { switchOnSend: true }),
    q = await quoteTestnetLaunch(s.input, s.options),
    r = await executeTestnetLaunch(q, s.options);
  assert.equal(r.status, "pending");
  assert.equal(r.hash, hash);
  assert.equal(s.submissions[0].context.account, account);
  assert.equal(s.submissions[0].route, "launch");
  await assert.rejects(executeTestnetLaunch(q, s.options), {
    code: "already-submitted",
  });
});
test("canonical receipt, creator, event and both clone identities are required for actual deployment", async () => {
  for (const invalid of [
    { reorg: true },
    { wrongCreator: true },
    { noEvent: true },
    { badClone: true },
  ]) {
    const s = setup("assetchain", { confirmed: true, ...invalid }),
      q = await quoteTestnetLaunch(s.input, s.options),
      r = await executeTestnetLaunch(q, s.options);
    assert.equal(r.status, "unknown");
    assert.equal(r.deployment, undefined);
    assert.equal(r.hash, hash);
  }
});
test("duplicate clicks cannot submit two deployments for one reviewed launch", async () => {
  const s = setup(),
    q = await quoteTestnetLaunch(s.input, s.options);
  const r = await Promise.allSettled([
    executeTestnetLaunch(q, s.options),
    executeTestnetLaunch(q, s.options),
  ]);
  assert.equal(s.sends.length, 1);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
});
test("invalid mixed allocation and initial-purchase units cannot create a different request", async () => {
  const s = setup();
  s.input.teamAllocation = 1;
  s.input.initialPurchaseAmount = "1";
  assert.equal(testnetLaunchIntentKey(s.input), undefined);
  await assert.rejects(quoteTestnetLaunch(s.input, s.options));
  assert.equal(s.sends.length, 0);
});
test("journal recovery cannot reinterpret a Demo record as a real launch", async () => {
  const s = setup(),
    q = await quoteTestnetLaunch(s.input, s.options),
    r = await executeTestnetLaunch(q, s.options);
  const x = await inspectTestnetLaunchSubmission(
    { ...r.submission, mode: "demo" },
    { fetcher: s.options.fetcher },
  );
  assert.equal(x.status, "unknown");
  assert.equal(x.reason, "invalid-submission");
});
test("launch recovery rejects a foreign factory or mismatched implementation before reading its receipt", async () => {
  const s = setup("bnb"),
    q = await quoteTestnetLaunch(s.input, s.options),
    r = await executeTestnetLaunch(q, s.options),
    factory = `0x${"7".repeat(40)}`;
  let rpcCalls = 0;
  for (const change of [
    { factory, to: factory },
    { implementation: factory },
    { tokenImplementation: factory },
  ]) {
    const result = await inspectTestnetLaunchSubmission(
      { ...r.submission, ...change },
      {
        fetcher: async () => {
          rpcCalls++;
          return new Response(null, { status: 503 });
        },
      },
    );
    assert.equal(result.status, "unknown");
    assert.equal(result.reason, "invalid-submission");
  }
  assert.equal(rpcCalls, 0);
});
test("a wrong protected token implementation or invalid factory simulation cannot request a signature", async () => {
  const s = setup("assetchain", { wrongTokenImplementation: true });
  await assert.rejects(quoteTestnetLaunch(s.input, s.options), {
    code: "identity-mismatch",
  });
  s.state.wrongTokenImplementation = false;
  const quote = await quoteTestnetLaunch(s.input, s.options);
  s.state.invalidSimulation = true;
  await assert.rejects(executeTestnetLaunch(quote, s.options), {
    code: "launch-unavailable",
  });
  assert.equal(s.sends.length, 0);
});
test("dynamic UTF-8 token strings use byte offsets, never JavaScript character counts", () => {
  const s = setup();
  s.input.name = "Pápí";
  const data = encodeTestnetLaunch(
    s.input,
    "0",
    TESTNET_MARKETS.assetchain.payment,
  );
  assert.equal(BigInt(`0x${data.slice(10 + 128 * 2, 10 + 128 * 2 + 64)}`), 6n);
});
