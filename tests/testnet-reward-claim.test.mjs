import assert from "node:assert/strict";
import { test } from "node:test";
import {
  inspectTestnetRewardClaim,
  readTestnetRewardClaim,
  submitTestnetRewardClaim,
} from "../lib/testnet/reward-claim.ts";

const account = "0x5ba6238348b436579940559095676ac39eed54e1";
const proxy = "0xe2cda9543226732281be5e6bedd239005bb34d68";
const implementation = "0xce673cf30fb3c8fe8c2d8b47724dd354f39f344a";
const mock = "0xd5f772b66a0e1707c60ca922c8e0e55a48fc4719";
const tkn = "0xec848af125c0c72fe7c1a01dc1257b2ff0dd1245";
const blockHash = `0x${"01".repeat(32)}`;
const hash = `0x${"02".repeat(32)}`;
const claimed =
  "0xf7a40077ff7a04c7e61f6f26fb13774259ddf1b6bce9ecf26a8276cdd3992683";
const transfer =
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const amount = 1_250_000_000_000_000_000n;
const word = (value) => BigInt(value).toString(16).padStart(64, "0");
const encode = (...values) => `0x${values.map(word).join("")}`;

function fixture() {
  const state = {
    claimable: [0n, amount],
    tokens: [mock, tkn],
    head: "0x101",
    receipt: undefined,
    implementation,
    walletChain: "0xa5b5",
    mode: "testnet",
    simulation: "0x",
    txInput: "0x4e71d92d",
    canonicalBlock: blockHash,
    sends: [],
    calls: [],
  };
  const header = { number: "0x100", hash: blockHash };
  const tx = {
    hash,
    from: account,
    to: proxy,
    value: "0x0",
    chainId: "0xa5b5",
    blockNumber: header.number,
    blockHash,
  };
  const fetcher = async (_url, init) => {
    assert.equal(init.credentials, "omit");
    const { method, id, params } = JSON.parse(init.body);
    state.calls.push({ method, params });
    let result;
    switch (method) {
      case "eth_chainId":
        result = "0xa5b5";
        break;
      case "eth_blockNumber":
        result = state.head;
        break;
      case "eth_getBlockByNumber":
        result = {
          ...header,
          hash: params[0] === "latest" ? blockHash : state.canonicalBlock,
        };
        break;
      case "eth_getStorageAt":
        assert.equal(params[0], proxy);
        result = encode(state.implementation);
        break;
      case "eth_getCode":
        result = "0x6000";
        break;
      case "eth_getTransactionByHash":
        result = { ...tx, input: state.txInput };
        break;
      case "eth_getTransactionReceipt":
        result = state.receipt
          ? { ...tx, transactionHash: hash, ...state.receipt }
          : null;
        break;
      case "eth_estimateGas":
        result = "0x10000";
        break;
      case "eth_call": {
        const [call, block] = params;
        if (call.data === "0x4e71d92d") {
          assert.deepEqual(call, {
            from: account,
            to: proxy,
            data: "0x4e71d92d",
            value: "0x0",
          });
          assert.equal(block, "latest");
          result = state.simulation;
          break;
        }
        assert.equal(block, "0x100");
        if (call.data === "0xd3c7c2c7") {
          assert.equal(call.to, proxy);
          result = encode(32, state.tokens.length, ...state.tokens);
        } else if (call.data === `0x7bcb4a64${word(account)}`) {
          assert.equal(call.to, proxy);
          result = encode(
            96,
            192,
            288,
            2,
            ...state.tokens,
            2,
            ...state.claimable,
            2,
            0,
            0,
          );
        } else {
          assert.equal(call.data, "0x313ce567");
          assert.ok(state.tokens.includes(call.to));
          result = encode(18);
        }
        break;
      }
      default:
        assert.fail(`Unexpected RPC call ${method}`);
    }
    return Response.json({ jsonrpc: "2.0", id, result });
  };
  const options = {
    fetcher,
    mode: () => state.mode,
    isCurrent: () => true,
    provider: {
      async request({ method, params }) {
        if (method === "eth_accounts") return [account];
        if (method === "eth_chainId") return state.walletChain;
        if (method === "eth_sendTransaction") {
          state.sends.push(params[0]);
          return hash;
        }
        assert.fail(`Unexpected wallet call ${method}`);
      },
    },
  };
  return { state, options };
}

test("reads the verified programme's exact assets and distinguishes a zero entitlement from an unavailable read", async () => {
  const { state, options } = fixture();
  const review = await readTestnetRewardClaim(
    account.toUpperCase().replace("0X", "0x"),
    options,
  );
  assert.deepEqual(
    review.amounts.map(({ symbol, amount }) => [symbol, amount]),
    [
      ["MOCK", "0"],
      ["TKN", "1.25"],
    ],
  );
  state.claimable[1] = 0n;
  const zero = await readTestnetRewardClaim(account, options);
  assert.ok(zero.amounts.every(({ raw }) => raw === 0n));
  await assert.rejects(submitTestnetRewardClaim(zero, options), {
    code: "changed",
  });
  assert.equal(state.sends.length, 0);
  state.implementation = account;
  await assert.rejects(readTestnetRewardClaim(account, options), {
    code: "unavailable",
  });
});

test("a valid review simulates and requests one claim-all transaction from the selected Asset Chain wallet", async () => {
  const { state, options } = fixture();
  state.claimable[0] = amount / 5n;
  const review = await readTestnetRewardClaim(account, options);
  assert.deepEqual(await submitTestnetRewardClaim(review, options), {
    account,
    hash,
  });
  assert.deepEqual(state.sends, [
    {
      from: account,
      to: proxy,
      data: "0x4e71d92d",
      value: "0x0",
      chainId: "0xa5b5",
    },
  ]);
  assert.ok(state.calls.some(({ method }) => method === "eth_estimateGas"));
});

test("changed scope, a different chain or Demo prevent signing", async () => {
  const { state, options } = fixture();
  const review = await readTestnetRewardClaim(account, options);
  state.claimable[0] = 2n;
  await assert.rejects(submitTestnetRewardClaim(review, options), {
    code: "changed",
  });
  state.claimable[0] = 0n;
  state.walletChain = "0x61";
  await assert.rejects(submitTestnetRewardClaim(review, options), {
    code: "changed",
  });
  state.walletChain = "0xa5b5";
  state.mode = "demo";
  await assert.rejects(submitTestnetRewardClaim(review, options), {
    code: "changed",
  });
  state.mode = "testnet";
  state.simulation = "0x01";
  await assert.rejects(submitTestnetRewardClaim(review, options), {
    code: "unavailable",
  });
  assert.equal(state.sends.length, 0);
});

test("receipt inspection distinguishes pending, reverted, empty and confirmed payouts", async () => {
  const { state, options } = fixture();
  const submission = { account, hash };
  const inspect = () => inspectTestnetRewardClaim(submission, options);
  assert.deepEqual(await inspect(), { status: "pending" });
  state.receipt = { status: "0x0", logs: [] };
  state.head = "0x100";
  assert.deepEqual(await inspect(), { status: "pending" });
  state.head = "0x101";
  assert.deepEqual(await inspect(), { status: "reverted" });
  state.receipt.status = "0x1";
  assert.deepEqual(await inspect(), { status: "empty" });
  const log = (address, topics, value = amount) => ({
    address,
    transactionHash: hash,
    data: encode(value),
    topics,
  });
  const claimLog = log(proxy, [claimed, encode(account), encode(tkn)]);
  const transferLog = log(tkn, [transfer, encode(proxy), encode(account)]);
  state.receipt.logs = [claimLog, transferLog];
  assert.deepEqual(await inspect(), {
    status: "confirmed",
    amounts: [{ token: tkn, symbol: "TKN", raw: amount, amount: "1.25" }],
  });
  state.receipt.logs = [
    claimLog,
    { ...transferLog, data: encode(amount + 1n) },
  ];
  assert.deepEqual(await inspect(), { status: "unknown" });
  state.receipt.logs = [claimLog, transferLog];
  state.txInput = "0x12345678";
  assert.deepEqual(await inspect(), { status: "unknown" });
  state.txInput = "0x4e71d92d";
  state.canonicalBlock = `0x${"03".repeat(32)}`;
  assert.deepEqual(await inspect(), { status: "unknown" });
});
