import assert from "node:assert/strict";
import { test } from "node:test";
import {
  TESTNET_MARKETS,
  TESTNET_PROTECTED_DEPLOYMENTS,
} from "../lib/testnet/config.ts";
import {
  approveGraduatedTrade,
  encodeGraduatedSwap,
  executeGraduatedTrade,
  graduatedTradeQuoteChanged,
  graduatedTradeQuoteExpired,
  inspectGraduatedTradeSubmission,
  quoteGraduatedTrade,
} from "../lib/testnet/graduated-trade.ts";
import { legacyTradeIntentKey } from "../lib/testnet/legacy-trade.ts";

const account = `0x${"2".repeat(40)}`;
const token = `0x${"1".repeat(40)}`;
const exchange = `0x${"3".repeat(40)}`;
const pool = `0x${"4".repeat(40)}`;
const deployer = `0x${"5".repeat(40)}`;
const txHash = `0x${"a".repeat(64)}`;
const blockHash = `0x${"b".repeat(64)}`;
const blockTimestamp = 0x69000000;
const q96 = 1n << 96n;
const word = (x) =>
  BigInt.asUintN(256, BigInt(x)).toString(16).padStart(64, "0");
const uint = (x) => `0x${word(x)}`;
const aw = (x) => x.slice(2).toLowerCase().padStart(64, "0");
const addr = (x) => `0x${aw(x)}`;
const symbol = (x) =>
  `0x${word(32)}${word(x.length)}${Buffer.from(x).toString("hex").padEnd(64, "0")}`;

function setup(chain = "assetchain", state = {}) {
  const config = {
    ...TESTNET_MARKETS[chain],
    ...(state.protectedCurve ? TESTNET_PROTECTED_DEPLOYMENTS[chain] : {}),
  };
  const input = {
    chain,
    chainId: config.chainId,
    account,
    token,
    exchange,
    paymentToken: config.payment.toLowerCase(),
    direction: "buy",
    amount: "12.5",
    providerId: "brave",
    ...(state.protectedCurve ? { factory: config.factory } : {}),
  };
  const calls = [],
    sends = [],
    submitted = [];
  const [token0, token1] = [input.token, input.paymentToken].sort();
  const spot = token0 === token ? q96 / 8n : q96 * 8n;
  const fee = () => state.fee ?? (chain === "bnb" ? 2500 : 3000);
  const quoteOutput = () =>
    state.quoted ?? (input.direction === "buy" ? 777000000 : 19000000);
  const spendIsToken0 = () =>
    (input.direction === "buy" ? input.paymentToken : token) === token0;
  let mode = "testnet",
    current = true;
  const provider = {
    request: async ({ method, params }) => {
      calls.push({ wallet: method });
      if (method === "eth_chainId")
        return `0x${(state.walletChain ?? input.chainId).toString(16)}`;
      if (method === "eth_accounts") return [state.account ?? account];
      if (method === "eth_sendTransaction") {
        if (state.walletErrorCode !== undefined)
          throw Object.assign(new Error("Wallet error"), {
            code: state.walletErrorCode,
          });
        sends.push(params[0]);
        if (state.grantOnApprove && params[0].data.startsWith("0x095ea7b3"))
          state.allowance = BigInt(`0x${params[0].data.slice(-64)}`);
        if (state.switchOnSend) {
          mode = "demo";
          current = false;
        }
        return txHash;
      }
      throw Error(method);
    },
  };
  const fetcher = async (_url, init) => {
    const { id, method, params } = JSON.parse(init.body);
    calls.push({ method, params });
    let result;
    if (method === "eth_chainId")
      result = `0x${(state.rpcChain ?? input.chainId).toString(16)}`;
    else if (method === "eth_blockNumber") result = "0x66";
    else if (method === "eth_estimateGas") result = "0x30000";
    else if (method === "eth_getCode")
      result =
        params[0] === exchange
          ? `0x363d3d373d3d3d363d73${config.implementation.slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3`
          : "0x6001600055";
    else if (method === "eth_getBlockByNumber")
      result = {
        number: params[0] === "latest" ? "0x66" : params[0],
        hash:
          (state.reorg && params[0] === "0x64") ||
          (state.quoteReorg && params[0] === "0x66")
            ? `0x${"c".repeat(64)}`
            : blockHash,
        timestamp: `0x${(state.timestamp ?? blockTimestamp).toString(16)}`,
      };
    else if (method === "eth_getTransactionByHash")
      result = {
        hash: txHash,
        blockNumber: "0x64",
        blockHash,
        from: account,
        to: sends.at(-1)?.to,
        input: sends.at(-1)?.data,
        value: "0x0",
        ...(state.noTxChain
          ? {}
          : { chainId: `0x${input.chainId.toString(16)}` }),
      };
    else if (method === "eth_getTransactionReceipt") {
      if (!state.confirmed) result = null;
      else {
        const last = sends.at(-1),
          approval = last?.data.startsWith("0x095ea7b3");
        const out = BigInt(state.received ?? quoteOutput()),
          incoming = input.direction === "buy" ? 12500000n : 1250000000n;
        const event =
          chain === "bnb"
            ? "0x19b47279256b2a23a1665c810c8d55a1758940ee09377d4f8d26497a3577dc83"
            : "0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67";
        result = {
          transactionHash: txHash,
          from: account,
          to: last?.to,
          blockNumber: "0x64",
          blockHash,
          status: state.reverted ? "0x0" : "0x1",
          logs: approval
            ? []
            : [
                {
                  address: pool,
                  transactionHash: txHash,
                  topics: [event, addr(config.swapRouter), addr(account)],
                  data: `0x${word(spendIsToken0() ? incoming : -out)}${word(spendIsToken0() ? -out : incoming)}${word(1)}${word(1)}${word(0)}${chain === "bnb" ? word(0) + word(0) : ""}`,
                },
                ...(!state.noTransfer
                  ? [
                      {
                        address:
                          input.direction === "buy"
                            ? token
                            : input.paymentToken,
                        transactionHash: txHash,
                        topics: [
                          "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
                          addr(pool),
                          addr(account),
                        ],
                        data: uint(out),
                      },
                    ]
                  : []),
              ],
        };
      }
    } else if (method === "eth_call") {
      const { to: rawTo, data } = params[0],
        to = rawTo.toLowerCase(),
        selector = data.slice(0, 10);
      if (selector === "0x095ea7b3") result = uint(state.approveFalse ? 0 : 1);
      else if (selector === "0x414bf389" && state.simulationRevert)
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id,
            error: { message: `execution reverted: ${state.simulationRevert}` },
          }),
        );
      else if (selector === "0x414bf389")
        result = uint(state.simulated ?? quoteOutput());
      else if (selector === "0x57e08f1e") result = addr(config.implementation);
      else if (selector === "0xfc0c546a") result = addr(token);
      else if (selector === "0x3013ce29") result = addr(input.paymentToken);
      else if (selector === "0x68428a1b") result = uint(state.active ? 1 : 0);
      else if (
        selector === "0xc45a0155" ||
        (to === exchange &&
          selector === (chain === "bnb" ? "0xa99dc554" : "0x5b549182"))
      )
        result = addr(state.factory ?? config.dexFactory);
      else if (selector === "0x3119049a" || selector === "0xd5f39488")
        result = addr(
          to === config.quoter.toLowerCase() && state.wrongDeployer
            ? account
            : deployer,
        );
      else if (selector === "0xdd1b9c4a") result = uint(fee());
      else if (selector === "0xddca3f43") result = uint(state.poolFee ?? fee());
      else if (selector === "0x313ce567")
        result = uint(to === token ? 8 : (state.paymentDecimals ?? 6));
      else if (selector === "0x95d89b41")
        result = symbol(to === token ? "COIN" : "TKN");
      else if (selector === "0x1698ee82")
        result = state.missingPool ? uint(0) : addr(state.pool ?? pool);
      else if (selector === "0x0dfe1681")
        result = addr(state.wrongPair ? account : token0);
      else if (selector === "0xd21220a7") result = addr(token1);
      else if (selector === "0x3850c7bd")
        result = state.noSpot
          ? "0x"
          : `0x${[state.spot ?? spot, 0, 1, 1, 1, 0, 1].map(word).join("")}`;
      else if (selector === "0x1a686502")
        result = uint(state.empty ? 0 : 1000000);
      else if (selector === "0x70a08231") result = uint(100000000000);
      else if (selector === "0xdd62ed3e")
        result = uint(state.allowance ?? 100000000000);
      else if (selector === "0xc6a5026a")
        result = `0x${[quoteOutput(), state.spotAfter ?? (spot * (spendIsToken0() ? 97n : 103n)) / 100n, 0, 40000].map(word).join("")}`;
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
    currentIntent: () => legacyTradeIntentKey(input),
    isCurrent: () => current,
    onSubmitted: (x) => submitted.push(x),
    receiptAttempts: 1,
    pollIntervalMs: 0,
  };
  return { input, options, calls, sends, submitted, state };
}

for (const chain of ["assetchain", "bnb"]) {
  test(`${chain}: graduated quote uses verified pool, QuoterV2 and each token's decimals`, async () => {
    const s = setup(chain),
      q = await quoteGraduatedTrade(s.input, s.options);
    assert.equal(q.route, "graduated");
    assert.equal(q.spendRaw, "12500000");
    assert.equal(q.receiveAmount, "7.77");
    assert.equal(q.minReceiveAmount, "7.73115");
    assert.equal(q.approvalRequired, false);
    assert.equal(q.feeAmount, undefined);
    const fee = chain === "bnb" ? 2500 : 3000;
    assert.equal(q.feeTier, fee);
    const spotOut = 12500000 * 64 * (1 - fee / 1_000_000);
    assert(
      Math.abs(q.priceImpactPct - ((spotOut - 777000000) / spotOut) * 100) <
        1e-10,
    );
    assert.equal(q.router, TESTNET_MARKETS[chain].swapRouter.toLowerCase());
    assert.equal(s.sends.length, 0);
    assert(
      s.calls
        .filter((x) => x.method === "eth_call")
        .every((x) => x.params[1] === "0x66"),
    );
    const quoter = s.calls.find((x) =>
      x.params?.[0]?.data?.startsWith("0xc6a5026a"),
    );
    assert.equal(
      quoter.params[0].data,
      `0xc6a5026a${aw(s.input.paymentToken)}${aw(token)}${word(12500000)}${word(fee)}${word(0)}`,
    );
    const data = encodeGraduatedSwap(q).slice(10);
    assert.equal(BigInt(`0x${data.slice(2 * 64, 3 * 64)}`), BigInt(fee));
    assert.equal(data.slice(3 * 64, 4 * 64), aw(account));
    assert.equal(BigInt(`0x${data.slice(5 * 64, 6 * 64)}`), 12500000n);
    assert.equal(BigInt(`0x${data.slice(6 * 64, 7 * 64)}`), 773115000n);
  });
  test(`${chain}: actual router receipt reconciles the chain-specific Swap and received transfer`, async () => {
    const s = setup(chain, { confirmed: true }),
      q = await quoteGraduatedTrade(s.input, s.options);
    const r = await executeGraduatedTrade(q, s.options);
    assert.equal(r.status, "confirmed");
    assert.equal(r.receivedAmount, "7.77");
    assert.equal(r.spentAmount, "12.5");
    assert.equal(r.submission.route, "graduated");
    assert.equal(r.submission.mode, "testnet");
    assert.equal(s.sends[0].to, q.router);
    assert(s.calls.some((x) => x.method === "eth_estimateGas"));
  });
  test(`${chain}: sell reverses the actual pool tokens and uses token input precision`, async () => {
    const s = setup(chain, { confirmed: true });
    s.input.direction = "sell";
    const q = await quoteGraduatedTrade(s.input, s.options);
    assert.equal(q.spendRaw, "1250000000");
    assert.equal(q.receiveAmount, "19");
    const spotOut = (1250000000 / 64) * (1 - q.feeTier / 1_000_000);
    assert(
      Math.abs(q.priceImpactPct - ((spotOut - 19000000) / spotOut) * 100) <
        1e-10,
    );
    const r = await executeGraduatedTrade(q, s.options);
    assert.equal(r.status, "confirmed");
    assert.equal(r.receivedAmount, "19");
    assert.equal(r.spentAmount, "12.5");
  });
}

test("pool absence, active curve, mismatched pair and no active liquidity are token-specific", async () => {
  for (const state of [
    { missingPool: true },
    { active: true },
    { wrongPair: true },
    { empty: true },
  ]) {
    const s = setup("assetchain", state);
    await assert.rejects(quoteGraduatedTrade(s.input, s.options));
    assert.equal(s.sends.length, 0);
  }
});

test("a closed protected Asset curve still needs a verified pool and recovers with the original factory", async () => {
  const s = setup("assetchain", {
    protectedCurve: true,
    missingPool: true,
    confirmed: true,
  });
  await assert.rejects(quoteGraduatedTrade(s.input, s.options), {
    code: "missing-pool",
  });
  assert.equal(s.sends.length, 0);
  s.state.missingPool = false;
  const quote = await quoteGraduatedTrade(s.input, s.options);
  assert.equal(quote.factory, s.input.factory.toLowerCase());
  assert.equal(quote.pool, pool);
  const fill = await executeGraduatedTrade(quote, s.options);
  assert.equal(fill.status, "confirmed");
  assert.equal(fill.submission.factory, quote.factory);
  const wrongFactory = await inspectGraduatedTradeSubmission(
    {
      ...fill.submission,
      factory: TESTNET_MARKETS.assetchain.factory,
    },
    { fetcher: s.options.fetcher },
  );
  assert.equal(wrongFactory.reason, "factory-profile-mismatch");
});
test("an absent, impossible or inconsistent spot leaves impact unavailable", async () => {
  for (const state of [
    { noSpot: true },
    { spot: 1 },
    { spotAfter: q96 / 9n },
    { quoted: 797600000 },
    { quoted: 900000000 },
  ]) {
    const s = setup("assetchain", state);
    const quote = await quoteGraduatedTrade(s.input, s.options);
    assert.equal(quote.priceImpactPct, undefined);
    assert.equal(s.sends.length, 0);
  }
});

test("both pool directions report zero impact for an unchanged spot within integer rounding", async () => {
  for (const chain of ["assetchain", "bnb"]) {
    for (const direction of ["buy", "sell"]) {
      const s = setup(chain);
      s.input.direction = direction;
      s.state.spotAfter =
        s.input.paymentToken < s.input.token ? q96 * 8n : q96 / 8n;
      const fee = chain === "bnb" ? 2500 : 3000;
      const spot = direction === "buy" ? 12500000 * 64 : 1250000000 / 64;
      s.state.quoted = Math.floor((spot * (1000000 - fee)) / 1000000);
      const quote = await quoteGraduatedTrade(s.input, s.options);
      assert.equal(quote.priceImpactPct, 0);
      assert.equal(s.sends.length, 0);
    }
  }
});
test("a small verified impact stays positive instead of rounding to zero", async () => {
  const s = setup("assetchain", {
    quoted: 797599999,
    spotAfter: q96 / 8n + 1n,
  });
  const quote = await quoteGraduatedTrade(s.input, s.options);
  assert(quote.priceImpactPct > 0 && quote.priceImpactPct < 0.01);
});
test("an unverified fee, pool deployer or replaced block cannot authorize a quote", async () => {
  for (const [chain, state, code] of [
    ["assetchain", { poolFee: 500 }, "identity-mismatch"],
    ["bnb", { wrongDeployer: true }, "identity-mismatch"],
    ["assetchain", { quoteReorg: true }, "invalid-quote"],
  ]) {
    const s = setup(chain, state);
    await assert.rejects(quoteGraduatedTrade(s.input, s.options), { code });
  }
});
test("a partial fill at the default V3 price limit is not a full-size quote", async () => {
  for (const [chain, spotAfter] of [
    ["assetchain", 1461446703485210103287273052203988822378723970341n],
    ["bnb", 4295128740n],
  ]) {
    const s = setup(chain, { spotAfter });
    await assert.rejects(quoteGraduatedTrade(s.input, s.options), {
      code: "invalid-quote",
    });
  }
});
test("wallet/network authority is checked before a signature", async () => {
  for (const state of [
    { walletChain: 97 },
    { account: token },
    { rpcChain: 97 },
  ]) {
    const s = setup("assetchain", state);
    await assert.rejects(quoteGraduatedTrade(s.input, s.options));
    assert.equal(s.sends.length, 0);
  }
  const s = setup(),
    q = await quoteGraduatedTrade(s.input, s.options);
  s.state.account = token;
  await assert.rejects(executeGraduatedTrade(q, s.options));
  assert.equal(s.sends.length, 0);
});
test("approval is explicit and limited to the exact input amount on the selected router", async () => {
  const s = setup("assetchain", { allowance: 0 }),
    q = await quoteGraduatedTrade(s.input, s.options);
  await assert.rejects(executeGraduatedTrade(q, s.options), {
    code: "approval-required",
  });
  assert.equal(s.sends.length, 0);
  const r = await approveGraduatedTrade(q, s.options);
  assert.equal(r.status, "pending");
  assert.equal(s.sends[0].to, s.input.paymentToken);
  assert.equal(s.sends[0].data, `0x095ea7b3${aw(q.router)}${word(12500000)}`);
});
test("ERC20 false approval simulation stops before any wallet signature", async () => {
  const s = setup("bnb", { allowance: 0, approveFalse: true });
  const q = await quoteGraduatedTrade(s.input, s.options);
  await assert.rejects(approveGraduatedTrade(q, s.options), {
    code: "approval-refused",
  });
  assert.equal(s.sends.length, 0);
  assert.equal(s.submitted.length, 0);
});
test("price below the originally reviewed minimum never silently reduces that minimum", async () => {
  const s = setup(),
    q = await quoteGraduatedTrade(s.input, s.options);
  s.state.quoted = 700000000;
  await assert.rejects(executeGraduatedTrade(q, s.options), {
    code: "quote-changed",
  });
  assert.equal(s.sends.length, 0);
});
test("either direction of material receive drift and any route or fee change require fresh review", async () => {
  for (const change of [
    { quoted: 777077700 },
    { quoted: 776922300 },
    { pool: `0x${"6".repeat(40)}` },
    { fee: 500 },
    { paymentDecimals: 7 },
  ]) {
    const s = setup(),
      q = await quoteGraduatedTrade(s.input, s.options);
    Object.assign(s.state, change);
    const fresh = await quoteGraduatedTrade(s.input, s.options);
    assert.equal(graduatedTradeQuoteChanged(q, fresh), true);
    await assert.rejects(executeGraduatedTrade(q, s.options), {
      code: "quote-changed",
    });
    assert.equal(s.sends.length, 0);
  }
});
test("an impact warning appearing or disappearing requires fresh review at the same receive", async () => {
  const s = setup();
  const previous = await quoteGraduatedTrade(s.input, s.options);
  s.state.spot = (q96 * 95n) / 800n;
  const warning = await quoteGraduatedTrade(s.input, s.options);
  assert.equal(previous.receiveRaw, warning.receiveRaw);
  assert.equal(graduatedTradeQuoteChanged(previous, warning), true);
  s.state.noSpot = true;
  const unavailable = await quoteGraduatedTrade(s.input, s.options);
  assert.equal(unavailable.priceImpactPct, undefined);
  assert.equal(graduatedTradeQuoteChanged(warning, unavailable), true);
});
test("sub-basis-point changes retain the reviewed router deadline and minimum", async () => {
  const s = setup(),
    q = await quoteGraduatedTrade(s.input, s.options);
  s.state.quoted = 777000002;
  s.state.timestamp = blockTimestamp + 600;
  const fresh = await quoteGraduatedTrade(s.input, s.options);
  assert.equal(graduatedTradeQuoteChanged(q, fresh), false);
  assert.equal(graduatedTradeQuoteExpired(q, fresh), false);
  assert.notEqual(fresh.deadline, q.deadline);
  assert.notEqual(fresh.minReceiveRaw, q.minReceiveRaw);
  await executeGraduatedTrade(q, s.options);
  assert.equal(s.sends[0].data, encodeGraduatedSwap(q));
});
test("at the reviewed deadline the chain timestamp requires fresh review", async () => {
  const s = setup(),
    q = await quoteGraduatedTrade(s.input, s.options);
  s.state.timestamp = q.deadline;
  const fresh = await quoteGraduatedTrade(s.input, s.options);
  assert.equal(graduatedTradeQuoteExpired(q, fresh), true);
  await assert.rejects(executeGraduatedTrade(q, s.options), {
    code: "quote-expired",
  });
  assert.equal(s.sends.length, 0);
});
test("latest router simulation catches a material price move after the block-pinned quote", async () => {
  for (const simulated of [777077700, 776922300]) {
    const s = setup(),
      q = await quoteGraduatedTrade(s.input, s.options);
    s.state.simulated = simulated;
    await assert.rejects(executeGraduatedTrade(q, s.options), {
      code: "quote-changed",
    });
    assert.equal(s.sends.length, 0);
  }
});
test("the router's latest minimum or deadline rejection requires fresh review", async () => {
  for (const [simulationRevert, code] of [
    ["Too little received", "quote-changed"],
    ["Transaction too old", "quote-expired"],
  ]) {
    const s = setup("assetchain", { simulationRevert }),
      q = await quoteGraduatedTrade(s.input, s.options);
    await assert.rejects(executeGraduatedTrade(q, s.options), { code });
    assert.equal(s.sends.length, 0);
  }
});
test("confirmed allowance cannot silently adopt a materially better receive quote", async () => {
  const s = setup("assetchain", {
    allowance: 0,
    confirmed: true,
    grantOnApprove: true,
  });
  const q = await quoteGraduatedTrade(s.input, s.options);
  const approval = await approveGraduatedTrade(q, s.options);
  assert.equal(approval.status, "confirmed");
  s.state.quoted = 778000000;
  await assert.rejects(executeGraduatedTrade(q, s.options), {
    code: "quote-changed",
    submissions: [approval.submission],
  });
  assert.equal(s.sends.length, 1);
});
test("graduated BSC sell tells the user when the wallet loses the selected network", async () => {
  const s = setup("bnb", {
    allowance: 0,
    confirmed: true,
    grantOnApprove: true,
  });
  s.input.direction = "sell";
  const q = await quoteGraduatedTrade(s.input, s.options);
  const approval = await approveGraduatedTrade(q, s.options);
  assert.equal(approval.status, "confirmed");
  s.state.walletErrorCode = 4901;
  await assert.rejects(executeGraduatedTrade(q, s.options), {
    code: "wrong-chain",
    message: /selected network/,
    submissions: [approval.submission],
  });
  assert.equal(s.sends.length, 1);
});
test("a submitted hash survives switching mode while the wallet prompt is open", async () => {
  const s = setup("assetchain", { switchOnSend: true }),
    q = await quoteGraduatedTrade(s.input, s.options);
  const r = await executeGraduatedTrade(q, s.options);
  assert.equal(r.status, "pending");
  assert.equal(r.hash, txHash);
  assert.equal(s.submitted[0].context.account, account);
  await assert.rejects(executeGraduatedTrade(q, s.options), {
    code: "already-submitted",
  });
});
test("receipt with a reorg, unknown transaction chain or missing output transfer never invents success", async () => {
  for (const state of [
    { reorg: true },
    { noTxChain: true },
    { noTransfer: true },
    { received: 1 },
  ]) {
    const s = setup("assetchain", { confirmed: true, ...state }),
      q = await quoteGraduatedTrade(s.input, s.options);
    const r = await executeGraduatedTrade(q, s.options);
    assert.equal(r.status, "unknown");
    assert.equal(r.hash, txHash);
  }
});
test("recovery rejects a journal record from another environment", async () => {
  const s = setup(),
    q = await quoteGraduatedTrade(s.input, s.options),
    r = await executeGraduatedTrade(q, s.options);
  const x = await inspectGraduatedTradeSubmission(
    { ...r.submission, mode: "demo" },
    { fetcher: s.options.fetcher },
  );
  assert.equal(x.status, "unknown");
  assert.equal(x.reason, "invalid-submission");
});
test("concurrent clicks cannot request two wallet signatures for one reviewed trade", async () => {
  const s = setup(),
    q = await quoteGraduatedTrade(s.input, s.options);
  const results = await Promise.allSettled([
    executeGraduatedTrade(q, s.options),
    executeGraduatedTrade(q, s.options),
  ]);
  assert.equal(s.sends.length, 1);
  assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(
    results.find((x) => x.status === "rejected").reason.code,
    "already-submitted",
  );
});
