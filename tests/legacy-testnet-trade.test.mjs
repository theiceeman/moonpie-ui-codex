import assert from "node:assert/strict";
import { test } from "node:test";
import {
  TESTNET_MARKETS,
  TESTNET_PROTECTED_DEPLOYMENTS,
} from "../lib/testnet/config.ts";
import { launchpadActionGate } from "../lib/testnet/launchpad-execution.ts";
import {
  approveLegacyTrade,
  executeLegacyTrade,
  inspectLegacyTradeSubmission,
  legacyTradeIntentKey,
  legacyTradeQuoteChanged,
  quoteLegacyTrade,
  LEGACY_TRADE_SELECTORS as S,
} from "../lib/testnet/legacy-trade.ts";

const account = `0x${"1".repeat(40)}`,
  token = `0x${"2".repeat(40)}`,
  exchange = `0x${"3".repeat(40)}`,
  other = `0x${"4".repeat(40)}`;
const bscTestnetV3Migrator = "0x46a15b0b27311cedf172ab29e4f4766fbe7f4364";
const unit = 10n ** 18n;
const blockHash = `0x${"b".repeat(64)}`;
const protectedSelectors = { buy: "0xa4ce25a7", sell: "0x709ef231" };
const word = (value) => BigInt(value).toString(16).padStart(64, "0");
const uint = (value) => `0x${word(value)}`;
const addressWord = (value) => value.slice(2).toLowerCase().padStart(64, "0");
const text = (value) =>
  `0x${word(32)}${word(Buffer.byteLength(value))}${Buffer.from(value).toString("hex").padEnd(64, "0")}`;
const topics = {
  buy: "0x7480906ebd104a6d59b01553a078610f77a08ac2216d4b046f920bed1e5108ea",
  sell: "0x5f8ccb668d2a9f5f48270b12bfb6a77914b45591e9ca6f9f8a87830918c722ed",
};

function fixture(
  chain = "assetchain",
  direction = "buy",
  protectedCurve = false,
) {
  const config = {
    ...TESTNET_MARKETS[chain],
    ...(protectedCurve ? TESTNET_PROTECTED_DEPLOYMENTS[chain] : {}),
  };
  const input = {
    chain,
    chainId: config.chainId,
    account,
    exchange,
    token,
    paymentToken: config.payment,
    direction,
    amount: "1",
    providerId: "brave",
    ...(protectedCurve ? { factory: config.factory } : {}),
  };
  const state = {
    mode: "testnet",
    current: true,
    walletAccount: account,
    walletChain: config.chainId,
    rpcChain: config.chainId,
    allowance: 0n,
    balance: 1000n * 10n ** 18n,
    reserve: 1000n * 10n ** 18n,
    curveTokenBalance: 1000n * unit,
    ammReserve: 200n * unit,
    paymentTokenBalance: 50n * unit,
    paymentPriceUsd: unit,
    curveInitialPrice: 4500000000000n,
    curveCurrentPrice: 4500000000000n,
    curveCoefficient: 270000000000000n,
    totalTokensSold: 0n,
    raiseTarget: 50_000n * unit,
    positionManager: bscTestnetV3Migrator,
    tokenDecimals: 18,
    paymentDecimals: 18,
    active: true,
    blockTimestamp: 1_800_000_000,
    cloneImplementation: config.implementation,
    protectedRevert: undefined,
    output: 100n * 10n ** 18n,
    fee: 10n ** 16n,
    sent: [],
    calls: [],
    reject: false,
    falseApprove: false,
    sellRevert: false,
    supportedPayment: true,
    pending: false,
    reverted: false,
    mismatch: false,
    noEvent: false,
    legacyV: false,
    mutateRead: undefined,
    onSubmitted: undefined,
  };
  const provider = {
    request: async (request) => {
      state.calls.push({ wallet: true, ...request });
      if (request.method === "eth_chainId")
        return `0x${state.walletChain.toString(16)}`;
      if (request.method === "eth_accounts") return [state.walletAccount];
      if (request.method === "eth_sendTransaction") {
        if (state.walletErrorCode !== undefined)
          throw Object.assign(new Error("Wallet error"), {
            code: state.walletErrorCode,
          });
        if (state.reject)
          throw Object.assign(new Error("Rejected"), { code: 4001 });
        const tx = request.params[0],
          hash = `0x${word(state.sent.length + 1)}`;
        state.sent.push({ ...tx, hash });
        return hash;
      }
      assert.fail(`Unexpected wallet operation ${request.method}`);
    },
  };
  const fetcher = async (url, init) => {
    assert.equal(url, config.rpc);
    assert.equal(init.credentials, "omit");
    const request = JSON.parse(init.body);
    state.calls.push(request);
    let result;
    const call = request.params?.[0],
      data = call?.data;
    if (
      state.sellRevert &&
      (data?.startsWith(S.sell) || data?.startsWith(protectedSelectors.sell))
    )
      return Response.json({
        jsonrpc: "2.0",
        id: request.id,
        error: { code: 3, data: "0x9dfde5bd" },
      });
    if (
      state.protectedRevert &&
      data?.startsWith(protectedSelectors[direction])
    )
      return Response.json({
        jsonrpc: "2.0",
        id: request.id,
        error: { code: 3, data: state.protectedRevert },
      });
    if (request.method === "eth_chainId")
      result = `0x${state.rpcChain.toString(16)}`;
    else if (request.method === "eth_blockNumber") result = "0x100";
    else if (request.method === "eth_getCode")
      result =
        request.params[0] === exchange
          ? `0x363d3d373d3d3d363d73${state.cloneImplementation.slice(2).toLowerCase()}5af43d82803e903d91602b57fd5bf3`
          : "0x60006000";
    else if (request.method === "eth_estimateGas") result = "0x100000";
    else if (request.method === "eth_call") {
      const factoryCall =
        call.to.toLowerCase() === config.factory.toLowerCase();
      if (chain === "bnb" && factoryCall && data === S.payment)
        assert.fail("BSC factory has no paymentToken() getter");
      if (chain !== "bnb" && factoryCall && data.startsWith(S.supportedPayment))
        assert.fail(
          "Asset factory uses paymentToken(), not supportedPaymentTokens(address)",
        );
      if (data === S.implementation)
        result = `0x${addressWord(config.implementation)}`;
      else if (data.startsWith(S.supportedPayment)) {
        assert.equal(factoryCall, true);
        assert.equal(
          data,
          `${S.supportedPayment}${addressWord(input.paymentToken)}`,
        );
        result = uint(state.supportedPayment ? 1 : 0);
      } else if (data === S.payment)
        result = `0x${addressWord(config.payment)}`;
      else if (data === S.token) result = `0x${addressWord(token)}`;
      else if (data === S.saleActive) result = uint(state.active ? 1 : 0);
      else if (data === S.tokenBalance) result = uint(state.curveTokenBalance);
      else if (data === S.ammReserve) result = uint(state.ammReserve);
      else if (data === S.paymentTokenBalance)
        result = uint(state.paymentTokenBalance);
      else if (data === S.paymentPriceUsd) result = uint(state.paymentPriceUsd);
      else if (data === S.curveInitialPrice)
        result = uint(state.curveInitialPrice);
      else if (data === S.curveCurrentPrice)
        result = uint(state.curveCurrentPrice);
      else if (data === S.curveCoefficient)
        result = uint(state.curveCoefficient);
      else if (data === S.totalTokensSold) result = uint(state.totalTokensSold);
      else if (data === S.raiseTarget) result = uint(state.raiseTarget);
      else if (data === S.positionManager)
        result = `0x${addressWord(state.positionManager)}`;
      else if (data === S.decimals)
        result = uint(
          call.to.toLowerCase() === token
            ? state.tokenDecimals
            : state.paymentDecimals,
        );
      else if (data === S.symbol)
        result = text(call.to.toLowerCase() === token ? "TOK" : "TKN");
      else if (data.startsWith(S.balance))
        result = uint(
          call.to.toLowerCase() === config.payment.toLowerCase() &&
            data === `${S.balance}${addressWord(exchange)}`
            ? state.reserve
            : state.balance,
        );
      else if (data.startsWith(S.allowance)) result = uint(state.allowance);
      else if (data.startsWith(S.buyQuote) || data.startsWith(S.sellQuote))
        result = `0x${word(state.output)}${word(state.fee)}`;
      else if (data.startsWith(S.approve))
        result = uint(state.falseApprove ? 0 : 1);
      else if (
        data.startsWith(S.buy) ||
        data.startsWith(S.sell) ||
        data.startsWith(protectedSelectors[direction])
      )
        result = "0x";
      else assert.fail(`Unexpected contract read ${data}`);
    } else if (request.method === "eth_getTransactionReceipt") {
      const tx = state.sent.find((value) => value.hash === request.params[0]);
      if (!tx || state.pending) result = null;
      else {
        const approval = tx.data.startsWith(S.approve);
        if (approval && !state.reverted)
          state.allowance = BigInt(`0x${tx.data.slice(-64)}`);
        result = {
          transactionHash: tx.hash,
          from: tx.from,
          to: tx.to,
          blockHash,
          blockNumber: "0x100",
          status: state.reverted ? "0x0" : "0x1",
          logs:
            approval || state.noEvent
              ? []
              : [
                  {
                    address: exchange,
                    transactionHash: tx.hash,
                    topics: [topics[direction]],
                    data: `0x${tx.data.slice(10, 74)}${word(state.output)}${word(state.fee)}${addressWord(account)}`,
                  },
                ],
        };
      }
    } else if (request.method === "eth_getTransactionByHash") {
      const tx = state.sent.find((value) => value.hash === request.params[0]);
      result = {
        ...tx,
        to: state.mismatch ? other : tx.to,
        input: tx.data,
        blockHash,
        blockNumber: "0x100",
        ...(state.legacyV
          ? {
              chainId: undefined,
              v: `0x${(BigInt(config.chainId) * 2n + 35n).toString(16)}`,
            }
          : {}),
      };
    } else if (request.method === "eth_getBlockByNumber")
      result = {
        number: "0x100",
        hash: blockHash,
        timestamp: `0x${state.blockTimestamp.toString(16)}`,
      };
    else assert.fail(`Unexpected readonly RPC ${request.method}`);
    if (state.mutateRead) result = state.mutateRead(request, result) ?? result;
    return Response.json({ jsonrpc: "2.0", id: request.id, result });
  };
  const options = {
    provider,
    mode: () => state.mode,
    currentIntent: () => legacyTradeIntentKey(input),
    isCurrent: () => state.current,
    fetcher,
    receiptAttempts: 1,
    pollIntervalMs: 0,
    wait: async () => {},
    onSubmitted: (submission) => state.onSubmitted?.(submission),
  };
  return { input, state, options };
}

test("human approval enables existing Testnet create/trade while real Mainnet and Demo writes remain isolated", () => {
  for (const action of ["create", "approve", "buy", "sell"])
    assert.equal(launchpadActionGate(action, "testnet").allowed, true);
  assert.equal(launchpadActionGate("buy", "mainnet").allowed, false);
  assert.equal(launchpadActionGate("buy", "demo").allowed, false);
});

test("both networks quote exact amounts from validated deployment and actual token metadata", async () => {
  for (const chain of ["assetchain", "bnb"]) {
    const { input, state, options } = fixture(chain);
    state.tokenDecimals = 6;
    state.output = 123456789n;
    const quote = await quoteLegacyTrade(input, options);
    assert.equal(quote.amount, "1");
    assert.equal(quote.receiveAmount, "123.456789");
    assert.equal(quote.spendSymbol, "TKN");
    assert.equal(quote.receiveSymbol, "TOK");
    assert.equal(quote.approvalRequired, true);
    assert.equal(quote.feeAmount, "0.01");
    assert.equal(state.sent.length, 0);
    assert.equal("expiresAt" in quote, false);
  }
});

test("an invalid upstream HTTP body is a retryable quote read without a wallet send", async () => {
  const { input, options, state } = fixture("assetchain", "buy", true);
  await assert.rejects(
    quoteLegacyTrade(input, {
      ...options,
      fetcher: async () => new Response("Upstream connection interrupted"),
    }),
    { code: "rpc-unavailable" },
  );
  assert.equal(state.sent.length, 0);
});

test("both protected curves sign the three-word ABI with the exact reviewed net minimum and deadline", async () => {
  for (const chain of ["assetchain", "bnb"]) {
    for (const direction of ["buy", "sell"]) {
      const { input, state, options } = fixture(chain, direction, true);
      const quote = await quoteLegacyTrade(input, {
        ...options,
        slippageBps: 100,
      });
      assert.equal(quote.route, "protected-curve");
      assert.equal(quote.minReceiveRaw, (99n * unit).toString());
      assert.equal(quote.minReceiveAmount, "99");
      assert.equal(quote.blockTimestamp, state.blockTimestamp);
      assert.equal(quote.deadline, state.blockTimestamp + 1200);
      assert.equal(quote.factory, input.factory.toLowerCase());
      assert.equal(state.sent.length, 0);
      for (const call of state.calls.filter(({ method }) =>
        ["eth_call", "eth_getCode"].includes(method),
      ))
        assert.equal(call.params[1], "0x100");

      const approval = await approveLegacyTrade(quote, options);
      assert.equal(approval.status, "confirmed");
      assert.equal(approval.submission.route, "protected-curve");
      assert.equal(
        state.sent[0].data,
        `${S.approve}${addressWord(exchange)}${word(unit)}`,
      );

      state.output = 99n * unit;
      state.blockTimestamp += 10;
      const fresh = await quoteLegacyTrade(input, {
        ...options,
        slippageBps: 100,
      });
      assert.equal(legacyTradeQuoteChanged(quote, fresh), false);
      assert.notEqual(fresh.minReceiveRaw, quote.minReceiveRaw);
      assert.notEqual(fresh.deadline, quote.deadline);
      assert.equal(fresh.approvalRequired, false);
      const fill = await executeLegacyTrade(quote, options);
      assert.equal(fill.status, "confirmed");
      assert.equal(fill.quote, quote);
      assert.equal(fill.receivedAmount, "99");
      assert.equal(fill.submission.context.factory, quote.factory);
      assert.equal(fill.submission.route, "protected-curve");
      const calldata = `${protectedSelectors[direction]}${word(unit)}${word(99n * unit)}${word(quote.deadline)}`;
      assert.equal(state.sent[1].data, calldata);
      assert.equal(state.sent[1].to, exchange);
      for (const method of ["eth_call", "eth_estimateGas"]) {
        assert.ok(
          state.calls.some(
            (call) =>
              call.method === method && call.params?.[0]?.data === calldata,
          ),
        );
      }
    }
  }
});

test("protected curves require new review below the minimum or at expiry and reject forged bounds", async () => {
  const { input, state, options } = fixture("assetchain", "buy", true);
  const quote = await quoteLegacyTrade(input, options);
  state.allowance = unit;
  state.blockTimestamp += 1;
  const approval = await approveLegacyTrade(quote, options);
  assert.equal(approval.status, "not-required");
  assert.equal(approval.quote, quote);
  await assert.rejects(
    executeLegacyTrade({ ...quote, minReceiveRaw: "1" }, options),
    { code: "invalid-quote" },
  );
  state.output = BigInt(quote.minReceiveRaw) - 1n;
  await assert.rejects(executeLegacyTrade(quote, options), (error) => {
    assert.equal(error.code, "quote-changed");
    assert.equal(error.freshQuote.receiveRaw, state.output.toString());
    assert.ok(
      BigInt(error.freshQuote.minReceiveRaw) < BigInt(quote.minReceiveRaw),
    );
    return true;
  });
  state.output = 100n * unit;
  state.blockTimestamp = quote.deadline;
  await assert.rejects(executeLegacyTrade(quote, options), (error) => {
    assert.equal(error.code, "quote-expired");
    assert.ok(error.freshQuote.deadline > quote.deadline);
    return true;
  });
  assert.equal(state.sent.length, 0);
});

test("protected quote provenance and slippage are checked before any wallet prompt", async () => {
  const { input, state, options } = fixture("bnb", "buy", true);
  const explicit = legacyTradeIntentKey(input);
  assert.notEqual(
    explicit,
    legacyTradeIntentKey({ ...input, factory: undefined }),
  );
  assert.equal(legacyTradeIntentKey({ ...input, factory: other }), undefined);
  await assert.rejects(
    quoteLegacyTrade(input, { ...options, slippageBps: 5001 }),
    {
      code: "invalid-slippage",
    },
  );
  state.output = 1n;
  await assert.rejects(quoteLegacyTrade(input, options), {
    code: "invalid-quote",
  });
  const exact = await quoteLegacyTrade(input, { ...options, slippageBps: 0 });
  assert.equal(exact.minReceiveRaw, "1");
  state.cloneImplementation = TESTNET_MARKETS.bnb.implementation;
  await assert.rejects(quoteLegacyTrade(input, options), {
    code: "identity-mismatch",
  });
  state.cloneImplementation = TESTNET_PROTECTED_DEPLOYMENTS.bnb.implementation;
  state.mutateRead = (request) =>
    request.method === "eth_getBlockByNumber" && request.params[0] === "0x100"
      ? {
          number: "0x100",
          hash: `0x${"a".repeat(64)}`,
          timestamp: `0x${state.blockTimestamp.toString(16)}`,
        }
      : undefined;
  await assert.rejects(quoteLegacyTrade(input, options), {
    code: "quote-changed",
  });
  assert.equal(state.sent.length, 0);
});

test("protected trade preflight keeps reserve and graduation gates and explains expired or missed bounds", async () => {
  const buy = fixture("bnb", "buy", true);
  buy.state.curveTokenBalance = buy.state.output + buy.state.ammReserve - 1n;
  await assert.rejects(quoteLegacyTrade(buy.input, buy.options), {
    code: "insufficient-curve-inventory",
  });
  buy.state.curveTokenBalance += 1n;
  await assert.rejects(quoteLegacyTrade(buy.input, buy.options), {
    code: "graduation-unavailable",
  });
  assert.equal(buy.state.sent.length, 0);

  const sell = fixture("assetchain", "sell", true);
  sell.state.reserve = sell.state.output + sell.state.fee - 1n;
  await assert.rejects(quoteLegacyTrade(sell.input, sell.options), {
    code: "insufficient-curve-funds",
  });
  sell.state.reserve += 1n;
  sell.state.allowance = unit;
  const quote = await quoteLegacyTrade(sell.input, sell.options);
  for (const [revert, code] of [
    ["0xbb2875c3", "quote-changed"],
    ["0x203d82d8", "quote-expired"],
  ]) {
    sell.state.protectedRevert = revert;
    await assert.rejects(executeLegacyTrade(quote, sell.options), { code });
  }
  assert.equal(sell.state.sent.length, 0);
});

test("protected recovery uses the original profile and canonical calldata, event minimum and deadline", async () => {
  const { input, state, options } = fixture("bnb", "sell", true);
  state.allowance = unit;
  state.pending = true;
  const quote = await quoteLegacyTrade(input, options);
  const result = await executeLegacyTrade(quote, options);
  assert.equal(result.status, "pending");
  const submission = JSON.parse(JSON.stringify(result.submission));
  state.pending = false;
  state.walletAccount = other;
  state.mode = "mainnet";
  const recover = (record = submission) =>
    inspectLegacyTradeSubmission(record, { fetcher: options.fetcher });
  assert.equal((await recover()).status, "confirmed");
  assert.equal(
    (await recover({ ...submission, factory: other })).reason,
    "factory-profile-mismatch",
  );
  assert.equal(
    (await recover({ ...submission, route: undefined })).reason,
    "invalid-submission",
  );
  assert.equal(
    (await recover({ ...submission, data: `${S.sell}${word(unit)}` })).reason,
    "invalid-submission",
  );
  assert.equal(
    (
      await recover({
        ...submission,
        data: `${protectedSelectors.sell}${word(unit)}${word(1n)}${word(quote.deadline)}`,
      })
    ).reason,
    "transaction-mismatch",
  );
  state.output = BigInt(quote.minReceiveRaw) - 1n;
  assert.equal((await recover()).reason, "trade-minimum-mismatch");
  state.output += 1n;
  state.blockTimestamp = quote.deadline;
  assert.equal((await recover()).status, "confirmed");
  state.blockTimestamp += 1;
  assert.equal((await recover()).reason, "trade-deadline-mismatch");
  state.blockTimestamp -= 1;
  state.cloneImplementation = TESTNET_MARKETS.bnb.implementation;
  assert.equal((await recover()).reason, "factory-profile-mismatch");
});

test("separate approval signs exactly the required amount and trading waits for explicit execute", async () => {
  const { input, state, options } = fixture();
  const quote = await quoteLegacyTrade(input, options);
  const approval = await approveLegacyTrade(quote, options);
  assert.equal(approval.status, "confirmed");
  assert.equal(state.sent.length, 1);
  assert.equal(
    state.sent[0].data,
    `${S.approve}${addressWord(exchange)}${word(10n ** 18n)}`,
  );
  const trade = await executeLegacyTrade(quote, options);
  assert.equal(trade.status, "confirmed");
  assert.equal(state.sent.length, 2);
  assert.equal(state.sent[1].data, `${S.buy}${word(10n ** 18n)}`);
  assert.equal(trade.receivedAmount, "100");
  assert.equal(trade.spentAmount, "1");
  assert.equal(trade.submissions[0].context.account, account);
});

test("sell spends the listed ERC20 using its real decimals on BSC", async () => {
  const { input, state, options } = fixture("bnb", "sell");
  state.tokenDecimals = 6;
  state.allowance = 1_000_000n;
  const quote = await quoteLegacyTrade(input, options);
  assert.equal(quote.spendRaw, "1000000");
  const result = await executeLegacyTrade(quote, options);
  assert.equal(result.status, "confirmed");
  assert.equal(state.sent[0].to, exchange);
  assert.equal(state.sent[0].data, `${S.sell}${word(1_000_000n)}`);
});

test("BSC sell submission distinguishes wallet failures and retains the approved hash", async () => {
  const cases = [
    [4100, "wallet-unauthorized", /has not authorized/],
    [4200, "wallet-unsupported", /does not support/],
    [4900, "wallet-disconnected", /lost its network connection/],
    [4901, "wrong-chain", /selected network/],
    [-32603, "wallet-unavailable", /check your wallet activity/i],
  ];
  for (const [walletErrorCode, code, message] of cases) {
    const { input, state, options } = fixture("bnb", "sell");
    const quote = await quoteLegacyTrade(input, options);
    const approval = await approveLegacyTrade(quote, options);
    assert.equal(approval.status, "confirmed");
    state.walletErrorCode = walletErrorCode;
    await assert.rejects(executeLegacyTrade(quote, options), {
      code,
      message,
      submissions: [approval.submission],
    });
    assert.equal(state.sent.length, 1);
  }
});

test("curve sells check gross payout against reserve before review and explain a preflight reserve revert", async () => {
  const { input, state, options } = fixture("bnb", "sell");
  state.allowance = 10n ** 18n;
  state.reserve = state.output + state.fee - 1n;
  const insufficient = (error) => error.code === "insufficient-curve-funds";
  await assert.rejects(quoteLegacyTrade(input, options), insufficient);
  assert.equal(state.sent.length, 0);
  state.reserve += 1n;
  const quote = await quoteLegacyTrade(input, options);
  assert.equal(quote.receiveAmount, "100");
  state.sellRevert = true;
  await assert.rejects(executeLegacyTrade(quote, options), insufficient);
  assert.equal(state.sent.length, 0);
});

test("a buy quote cannot include the AMM reserve or silently accept a capped fill", async () => {
  for (const chain of ["assetchain", "bnb"]) {
    const { input, state, options } = fixture(chain);
    state.curveTokenBalance = state.ammReserve + state.output - 1n;
    await assert.rejects(
      quoteLegacyTrade(input, options),
      (error) => error.code === "insufficient-curve-inventory",
    );
    assert.equal(state.sent.length, 0);
    state.curveTokenBalance += 1n;
    if (chain === "bnb") {
      await assert.rejects(
        quoteLegacyTrade(input, options),
        (error) => error.code === "graduation-unavailable",
      );
      state.positionManager = other;
    }
    assert.equal((await quoteLegacyTrade(input, options)).receiveAmount, "100");
    const reads = state.calls.filter(
      (call) =>
        call.method === "eth_call" &&
        [S.tokenBalance, S.ammReserve].includes(call.params[0].data),
    );
    assert.ok(reads.length >= 4);
    assert.ok(
      reads.every(
        (call) => call.params[0].to === exchange && call.params[1] === "0x100",
      ),
    );
  }
});

test("BSC quote blocks known migration at the net funding target before token approval", async () => {
  const { input, state, options } = fixture("bnb");
  assert.ok(state.output < state.curveTokenBalance - state.ammReserve);
  state.raiseTarget = state.paymentTokenBalance + unit - state.fee + 1n;
  const quote = await quoteLegacyTrade(input, options);
  assert.equal(quote.approvalRequired, true);
  state.raiseTarget -= 1n;
  await assert.rejects(
    approveLegacyTrade(quote, options),
    (error) => error.code === "graduation-unavailable",
  );
  assert.equal(state.sent.length, 0);
  assert.equal(
    state.calls.filter(
      (call) =>
        call.method === "eth_call" && call.params[0].data === S.positionManager,
    ).length,
    1,
  );
});

test("missing verified buy inventory or sell reserves cannot open review", async () => {
  for (const direction of ["buy", "sell"]) {
    const { input, state, options } = fixture("bnb", direction);
    const selector =
      direction === "buy"
        ? S.ammReserve
        : `${S.balance}${addressWord(exchange)}`;
    state.mutateRead = (request, result) =>
      request.method === "eth_call" && request.params[0].data === selector
        ? "0x"
        : result;
    await assert.rejects(
      quoteLegacyTrade(input, options),
      (error) => error.code === "invalid-data",
    );
    assert.equal(state.sent.length, 0);
  }
});

test("buys and sells revalidate after approval and require review when the net receive or fee changes", async () => {
  for (const direction of ["buy", "sell"]) {
    for (const changed of ["output", "fee"]) {
      const { input, state, options } = fixture("bnb", direction);
      const reviewed = await quoteLegacyTrade(input, options);
      const approval = await approveLegacyTrade(reviewed, options);
      assert.equal(approval.status, "confirmed");
      assert.equal(
        legacyTradeQuoteChanged(
          reviewed,
          await quoteLegacyTrade(input, options),
        ),
        false,
      );
      state[changed] += 1n;
      let refreshed;
      await assert.rejects(executeLegacyTrade(reviewed, options), (error) => {
        refreshed = error.freshQuote;
        return (
          error.code === "quote-changed" &&
          error.submissions[0].hash === approval.hash &&
          refreshed.approvalRequired === false &&
          legacyTradeQuoteChanged(reviewed, refreshed)
        );
      });
      assert.equal(state.sent.length, 1);
      const trade = await executeLegacyTrade(refreshed, options);
      assert.equal(trade.status, "confirmed");
      assert.equal(state.sent.length, 2);
    }
  }
});

test("a quote that becomes reserve-limited after approval cannot prompt a trade signature", async () => {
  for (const direction of ["buy", "sell"]) {
    const { input, state, options } = fixture("bnb", direction);
    const reviewed = await quoteLegacyTrade(input, options);
    const approval = await approveLegacyTrade(reviewed, options);
    state.curveTokenBalance = state.ammReserve;
    state.reserve = state.output + state.fee - 1n;
    await assert.rejects(
      executeLegacyTrade(reviewed, options),
      (error) =>
        error.code ===
          (direction === "buy"
            ? "insufficient-curve-inventory"
            : "insufficient-curve-funds") &&
        error.submissions[0].hash === approval.hash &&
        error.freshQuote === undefined,
    );
    assert.equal(state.sent.length, 1);
  }
});

test("wrong network/account, stale intent, Demo/Mainnet and inactive exchanges never sign", async () => {
  for (const change of [
    (state) => {
      state.walletChain = 1;
    },
    (state) => {
      state.walletAccount = other;
    },
    (state) => {
      state.current = false;
    },
    (state) => {
      state.mode = "demo";
    },
    (state) => {
      state.mode = "mainnet";
    },
    (state) => {
      state.active = false;
    },
  ]) {
    const { input, state, options } = fixture();
    change(state);
    await assert.rejects(quoteLegacyTrade(input, options));
    assert.equal(state.sent.length, 0);
  }
});

test("insufficient balance, invalid decimals and reconfigured exchange identity are token-specific failures", async () => {
  for (const change of [
    (state) => {
      state.balance = 0n;
    },
    (state) => {
      state.tokenDecimals = 37;
    },
    (state) => {
      state.mutateRead = (request, result) =>
        request.method === "eth_call" && request.params[0].data === S.token
          ? `0x${addressWord(other)}`
          : result;
    },
  ]) {
    const { input, state, options } = fixture();
    change(state);
    await assert.rejects(quoteLegacyTrade(input, options));
    assert.equal(state.sent.length, 0);
  }
});

test("wallet rejection cannot become success or lose already submitted hashes", async () => {
  const { input, state, options } = fixture();
  state.allowance = 10n ** 18n;
  const quote = await quoteLegacyTrade(input, options);
  state.reject = true;
  await assert.rejects(
    executeLegacyTrade(quote, options),
    (error) => error.code === "wallet-rejected",
  );
  assert.equal(state.sent.length, 0);
});

test("mode change after approval preserves original receipt context but blocks the later trade signature", async () => {
  const { input, state, options } = fixture();
  const quote = await quoteLegacyTrade(input, options);
  state.onSubmitted = () => {
    state.mode = "demo";
    state.walletAccount = other;
  };
  const approval = await approveLegacyTrade(quote, options);
  assert.equal(approval.status, "confirmed");
  assert.equal(approval.submission.context.account, account);
  await assert.rejects(
    executeLegacyTrade(quote, options),
    (error) => error.code === "wrong-mode",
  );
  assert.equal(state.sent.length, 1);
});

test("pending submissions retain hashes and recover read-only after wallet/mode changes", async () => {
  const { input, state, options } = fixture("bnb");
  state.allowance = 10n ** 18n;
  state.pending = true;
  const quote = await quoteLegacyTrade(input, options),
    result = await executeLegacyTrade(quote, options);
  assert.equal(result.status, "pending");
  assert.ok(result.hash);
  assert.equal(result.submission.factory, quote.factory);
  state.pending = false;
  state.mode = "mainnet";
  state.walletAccount = other;
  state.walletChain = 1;
  state.legacyV = true;
  const before = state.calls.filter((call) => call.wallet).length;
  const recovered = await inspectLegacyTradeSubmission(result.submission, {
    fetcher: options.fetcher,
  });
  assert.equal(recovered.status, "confirmed");
  assert.equal(recovered.receivedAmount, "100");
  const mismatched = await inspectLegacyTradeSubmission(
    { ...result.submission, factory: account },
    { fetcher: options.fetcher },
  );
  assert.equal(mismatched.reason, "factory-profile-mismatch");
  assert.equal(state.calls.filter((call) => call.wallet).length, before);
  await assert.rejects(
    executeLegacyTrade(quote, options),
    (error) => error.code === "already-submitted",
  );
});

test("reverted, wrong-calldata and missing-event receipts never simulate successful settlement", async () => {
  for (const change of [
    (state) => {
      state.reverted = true;
    },
    (state) => {
      state.mismatch = true;
    },
    (state) => {
      state.noEvent = true;
    },
  ]) {
    const { input, state, options } = fixture();
    state.allowance = 10n ** 18n;
    const quote = await quoteLegacyTrade(input, options);
    change(state);
    const result = await executeLegacyTrade(quote, options);
    assert.ok(["reverted", "unknown"].includes(result.status));
    assert.ok(result.hash);
  }
});

test("zero or over-precision amounts and missing allowance cannot reach a trade signature", async () => {
  for (const amount of ["0", "0.0000000000000000001", "-1", "1e2"]) {
    const { input, state, options } = fixture();
    input.amount = amount;
    await assert.rejects(quoteLegacyTrade(input, options));
    assert.equal(state.sent.length, 0);
  }
  const { input, state, options } = fixture();
  const quote = await quoteLegacyTrade(input, options);
  await assert.rejects(
    executeLegacyTrade(quote, options),
    (error) => error.code === "approval-required",
  );
  assert.equal(state.sent.length, 0);
});

test("concurrent clicks cannot submit the same reviewed request twice", async () => {
  const { input, state, options } = fixture();
  state.allowance = 10n ** 18n;
  const quote = await quoteLegacyTrade(input, options);
  const first = executeLegacyTrade(quote, options);
  await assert.rejects(
    executeLegacyTrade(quote, options),
    (error) => error.code === "request-pending",
  );
  assert.equal((await first).status, "confirmed");
  assert.equal(state.sent.length, 1);
});

test("a token returning false from approval simulation cannot prompt a signature", async () => {
  const { input, state, options } = fixture();
  const quote = await quoteLegacyTrade(input, options);
  state.falseApprove = true;
  await assert.rejects(
    approveLegacyTrade(quote, options),
    (error) => error.code === "approval-failed",
  );
  assert.equal(state.sent.length, 0);
});

test("BSC factory-supported payment identity is required without calling Asset-only factory getters", async () => {
  const { input, state, options } = fixture("bnb");
  await quoteLegacyTrade(input, options);
  assert.ok(
    state.calls.some(
      (call) =>
        call.method === "eth_call" &&
        call.params[0].data.startsWith(S.supportedPayment),
    ),
  );
  state.supportedPayment = false;
  await assert.rejects(
    quoteLegacyTrade(input, options),
    (error) => error.code === "identity-mismatch",
  );
  assert.equal(state.sent.length, 0);
});

test("both factory generations estimate same-block buy and sell spot movement on both chains", async () => {
  for (const chain of ["assetchain", "bnb"]) {
    for (const protectedCurve of [false, true]) {
      for (const direction of ["buy", "sell"]) {
        const { input, state, options } = fixture(
          chain,
          direction,
          protectedCurve,
        );
        state.totalTokensSold = 500000000n * unit;
        state.curveCurrentPrice = 72000000000000n;
        if (direction === "buy") {
          state.output = 29110000n * unit;
          state.curveTokenBalance = 300000000n * unit;
        } else {
          input.amount = "29110000";
          state.balance = 50000000n * unit;
        }
        const quote = await quoteLegacyTrade(input, options);
        const expected = direction === "buy" ? 11.2340220375 : 10.5984779625;
        assert.ok(Math.abs(quote.priceImpactPct - expected) < 1e-10);
        const selectors = new Set([
          S.curveInitialPrice,
          S.curveCurrentPrice,
          S.curveCoefficient,
          S.totalTokensSold,
        ]);
        const reads = state.calls.filter((call) =>
          selectors.has(call.params?.[0]?.data),
        );
        assert.equal(reads.length, 4);
        assert.ok(
          reads.every(
            (call) =>
              call.params[0].to === exchange && call.params[1] === "0x100",
          ),
        );
        assert.equal(state.sent.length, 0);
      }
    }
  }
});

test("curve impact is optional when pricing cannot be verified and newly high impact requires review", async () => {
  const { input, state, options } = fixture("assetchain", "buy", true);
  state.curveCurrentPrice = 0n;
  const unverified = await quoteLegacyTrade(input, options);
  assert.equal(unverified.priceImpactPct, undefined);
  assert.equal(unverified.minReceiveAmount, "99.5");
  assert.equal(
    legacyTradeQuoteChanged(unverified, { ...unverified, priceImpactPct: 4.9 }),
    false,
  );
  assert.equal(
    legacyTradeQuoteChanged(unverified, { ...unverified, priceImpactPct: 5 }),
    true,
  );
  assert.equal(state.sent.length, 0);
});

test("repeat quotes reuse bounded static metadata while rereading balances, allowance and active exchange identity", async () => {
  const { input, state, options } = fixture();
  await quoteLegacyTrade(input, options);
  state.balance = 2n * 10n ** 18n;
  state.allowance = 10n ** 18n;
  const again = await quoteLegacyTrade(input, options);
  assert.equal(again.spendBalance, "2");
  assert.equal(again.approvalRequired, false);
  assert.equal(
    state.calls.filter(
      (call) =>
        call.method === "eth_call" &&
        call.params[0].to === token &&
        call.params[0].data === S.decimals,
    ).length,
    1,
  );
  assert.equal(
    state.calls.filter(
      (call) =>
        call.method === "eth_call" && call.params[0].data.startsWith(S.balance),
    ).length,
    2,
  );
  state.active = false;
  await assert.rejects(
    quoteLegacyTrade(input, options),
    (error) => error.code === "inactive",
  );
});

test("the last capped curve purchase confirms its actual lower spend only when both canonical transfers reconcile", async () => {
  for (const includeTransfers of [true, false]) {
    const { input, state, options } = fixture();
    state.allowance = 10n ** 18n;
    const actualSpend = 5n * 10n ** 17n;
    state.mutateRead = (request, result) => {
      if (request.method !== "eth_getTransactionReceipt" || !result)
        return result;
      result.logs[0].data = `0x${word(actualSpend)}${word(state.output)}${word(state.fee)}${addressWord(account)}`;
      if (includeTransfers)
        for (const [asset, from, to, amount] of [
          [input.paymentToken, account, exchange, actualSpend],
          [token, exchange, account, state.output],
        ])
          result.logs.push({
            address: asset,
            transactionHash: result.transactionHash,
            topics: [
              "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef",
              `0x${addressWord(from)}`,
              `0x${addressWord(to)}`,
            ],
            data: uint(amount),
          });
      return result;
    };
    const quote = await quoteLegacyTrade(input, options),
      result = await executeLegacyTrade(quote, options);
    assert.equal(result.status, includeTransfers ? "confirmed" : "unknown");
    if (includeTransfers) assert.equal(result.spentAmount, "0.5");
  }
});
