import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createSubmittedOperation,
  parseExecutionContext,
  readSubmittedOperations,
  recordSubmittedOperation,
  TESTNET_CHAIN_ID,
  TESTNET_FACTORY,
} from "../lib/execution-context.ts";
import {
  ASSET_TESTNET_NETWORK,
  assetTestnetTransactionUrl,
  CANDIDATE_LAUNCHPAD_ABI,
  decodeFactoryTokenDeployment,
  inspectSubmittedReceipt,
  launchpadActionGate,
  requestAssetTestnetNetwork,
  TOKEN_DEPLOYED_TOPIC,
  validateSelectedTestnetWallet,
} from "../lib/testnet/launchpad-execution.ts";

const account = "0x1234567890123456789012345678901234567890";
const other = "0x2234567890123456789012345678901234567890";
const token = "0x3234567890123456789012345678901234567890";
const exchange = "0x4234567890123456789012345678901234567890";
const txHash = `0x${"ab".repeat(32)}`;
const blockHash = `0x${"cd".repeat(32)}`;
const context = parseExecutionContext({
  mode: "testnet",
  chainId: TESTNET_CHAIN_ID,
  deployment: TESTNET_FACTORY,
  providerId: "okx:selection-01",
  account,
  sourceId: "enugu-v3",
});
const operation = createSubmittedOperation(
  context,
  txHash,
  { kind: "create", to: TESTNET_FACTORY, amount: "0" },
  1_800_000_000_000,
);
const receipt = {
  transactionHash: txHash,
  from: account,
  to: TESTNET_FACTORY,
  blockNumber: "0x10",
  blockHash,
  status: "0x1",
};
function provider(responder) {
  const calls = [];
  return {
    calls,
    request: async (args) => {
      calls.push(args);
      return responder(args, calls.length);
    },
  };
}
function validProvider() {
  return provider(({ method }) =>
    method === "eth_accounts" ? [account] : "0xa5b5",
  );
}
function rpcFor(overrides = {}) {
  return async (method) => {
    if (Object.hasOwn(overrides, method)) {
      const answer = overrides[method];
      return typeof answer === "function" ? answer() : answer;
    }
    if (method === "eth_chainId") return "0xa5b5";
    if (method === "eth_getTransactionReceipt") return receipt;
    if (method === "eth_blockNumber") return "0x11";
    if (method === "eth_getBlockByNumber")
      return { number: "0x10", hash: blockHash };
    throw Error(`Unexpected RPC method: ${method}`);
  };
}

test("approved existing Testnet launch/trade adapters remain separate from Mainnet and Demo", () => {
  for (const action of ["create", "approve", "buy", "sell"]) {
    assert.equal(launchpadActionGate(action).allowed, true);
    assert.deepEqual(launchpadActionGate(action).reasons, []);
    assert.deepEqual(
      launchpadActionGate(action, "mainnet").reasons.map(
        (reason) => reason.code,
      ),
      ["mainnet-disabled"],
    );
  }
  assert.equal(launchpadActionGate("buy", "demo").allowed, false);
  assert.equal(
    CANDIDATE_LAUNCHPAD_ABI.create,
    "deployToken(string,string,uint256,uint8)",
  );
  assert.equal(CANDIDATE_LAUNCHPAD_ABI.buy, "buyTokens(uint256)");
  assert.equal(CANDIDATE_LAUNCHPAD_ABI.sell, "sellTokens(uint256)");
});

test("validation reads only the selected provider/account on Asset testnet", async () => {
  const selected = validProvider();
  assert.deepEqual(
    await validateSelectedTestnetWallet({ provider: selected, context }),
    context,
  );
  assert.deepEqual(
    selected.calls.map((call) => call.method),
    ["eth_chainId", "eth_accounts", "eth_chainId"],
  );
  assert.equal(
    selected.calls.some(
      (call) =>
        call.method.startsWith("personal_") ||
        call.method.includes("sendTransaction"),
    ),
    false,
  );
});

test("another chain, another first account, or mainnet context cannot pass wallet validation", async () => {
  await assert.rejects(
    validateSelectedTestnetWallet({
      provider: provider(() => "0xa5b4"),
      context,
    }),
    { code: "wrong-chain" },
  );
  await assert.rejects(
    validateSelectedTestnetWallet({
      provider: provider(({ method }) =>
        method === "eth_accounts" ? [other, account] : "0xa5b5",
      ),
      context,
    }),
    { code: "wrong-account" },
  );
  await assert.rejects(
    validateSelectedTestnetWallet({
      provider: validProvider(),
      context: { ...context, mode: "mainnet" },
    }),
    { code: "invalid-context" },
  );
});

test("wallet context invalidation while an account request is open rejects its stale result", async () => {
  let current = true;
  const selected = provider(({ method }) => {
    if (method === "eth_accounts") {
      current = false;
      return [account];
    }
    return "0xa5b5";
  });
  await assert.rejects(
    validateSelectedTestnetWallet({
      provider: selected,
      context,
      isCurrent: () => current,
    }),
    { code: "stale-context" },
  );
});

test("a network change during account reads is checked before returning a validated selection", async () => {
  let chains = 0;
  const selected = provider(({ method }) =>
    method === "eth_accounts"
      ? [account]
      : ++chains === 1
        ? "0xa5b5"
        : "0xa5b4",
  );
  await assert.rejects(
    validateSelectedTestnetWallet({ provider: selected, context }),
    { code: "wrong-chain" },
  );
});

test("explicit unknown-chain selection adds only official testnet metadata and verifies the result", async () => {
  let switchCount = 0;
  const selected = provider(({ method }) => {
    if (method === "wallet_switchEthereumChain" && switchCount++ === 0)
      throw Object.assign(new Error("unknown network"), { code: 4902 });
    return method === "eth_chainId" ? "0xa5b5" : null;
  });
  await requestAssetTestnetNetwork({ provider: selected });
  assert.deepEqual(
    selected.calls.map((call) => call.method),
    [
      "wallet_switchEthereumChain",
      "wallet_addEthereumChain",
      "wallet_switchEthereumChain",
      "eth_chainId",
    ],
  );
  assert.equal(selected.calls[1].params[0], ASSET_TESTNET_NETWORK);
  assert.equal(
    ASSET_TESTNET_NETWORK.blockExplorerUrls[0],
    "https://scan-testnet.assetchain.org",
  );
  assert(Object.isFrozen(ASSET_TESTNET_NETWORK.rpcUrls));
});

test("wallet rejection and stale selection do not trigger fallback add/sign requests", async () => {
  const rejected = provider(() => {
    throw Object.assign(new Error("declined"), { code: 4001 });
  });
  await assert.rejects(requestAssetTestnetNetwork({ provider: rejected }), {
    code: "wallet-rejected",
  });
  assert.equal(rejected.calls.length, 1);
  const stale = validProvider();
  await assert.rejects(
    requestAssetTestnetNetwork({ provider: stale, isCurrent: () => false }),
    { code: "stale-context" },
  );
  assert.equal(stale.calls.length, 0);
});

test("receipt inspection waits for matched canonical confirmations and recognizes status zero", async () => {
  const confirmed = await inspectSubmittedReceipt(operation, { rpc: rpcFor() });
  assert.equal(confirmed.status, "confirmed");
  assert.equal(confirmed.confirmations, "2");
  const reverted = await inspectSubmittedReceipt(operation, {
    rpc: rpcFor({ eth_getTransactionReceipt: { ...receipt, status: "0x0" } }),
  });
  assert.equal(reverted.status, "reverted");
  const pending = await inspectSubmittedReceipt(operation, {
    rpc: rpcFor({ eth_blockNumber: "0x10" }),
  });
  assert.equal(pending.status, "pending");
  assert.equal(pending.reason, "awaiting-confirmations");
});

test("null receipt stays pending while RPC failure/abort stay unresolved", async () => {
  assert.equal(
    (
      await inspectSubmittedReceipt(operation, {
        rpc: rpcFor({ eth_getTransactionReceipt: null }),
      })
    ).status,
    "pending",
  );
  assert.equal(
    (
      await inspectSubmittedReceipt(operation, {
        rpc: async () => {
          throw Error("offline");
        },
      })
    ).status,
    "unknown",
  );
  const abort = new AbortController();
  abort.abort();
  const result = await inspectSubmittedReceipt(operation, {
    rpc: async () => {
      throw Error("must not read");
    },
    signal: abort.signal,
  });
  assert.deepEqual(result, { status: "unknown", reason: "aborted" });
});

test("foreign account, hash, recipient, malformed status or canonical block cannot claim completion", async () => {
  for (const patch of [
    { from: other },
    { to: other },
    { transactionHash: `0x${"ef".repeat(32)}` },
    { status: "0x2" },
    { blockNumber: "0x00" },
  ]) {
    const result = await inspectSubmittedReceipt(operation, {
      rpc: rpcFor({ eth_getTransactionReceipt: { ...receipt, ...patch } }),
    });
    assert.equal(result.status, "unknown");
    assert.equal(result.reason, "receipt-mismatch");
  }
  const changedBlock = await inspectSubmittedReceipt(operation, {
    rpc: rpcFor({
      eth_getBlockByNumber: { number: "0x10", hash: `0x${"ef".repeat(32)}` },
    }),
  });
  assert.equal(changedBlock.reason, "canonical-block-unavailable");
  assert.equal(
    (
      await inspectSubmittedReceipt(operation, {
        rpc: rpcFor({ eth_chainId: "0xa5b4" }),
      })
    ).reason,
    "wrong-chain",
  );
});

test("changing RPC chain during receipt inspection prevents a completion claim", async () => {
  let chains = 0;
  const result = await inspectSubmittedReceipt(operation, {
    rpc: rpcFor({ eth_chainId: () => (++chains === 1 ? "0xa5b5" : "0xa5b4") }),
  });
  assert.deepEqual(result, { status: "unknown", reason: "wrong-chain" });
});

test("a submitted hash persists under original context even after the visible account changes", async () => {
  const entries = new Map(),
    storage = {
      getItem: (key) => entries.get(key) ?? null,
      setItem: (key, value) => entries.set(key, value),
    };
  const nextContext = { ...context, account: other };
  assert.equal(recordSubmittedOperation(storage, operation).status, "ok");
  assert.equal(readSubmittedOperations(storage, nextContext).status, "empty");
  const original = readSubmittedOperations(storage, context).value[0];
  assert.equal(original.hash, txHash);
  assert.equal(
    (await inspectSubmittedReceipt(original, { rpc: rpcFor() })).status,
    "confirmed",
  );
});

test("deployment decoding matches one factory receipt event instead of the first block-wide log", () => {
  const word = (address) => address.slice(2).padStart(64, "0");
  const log = {
    address: TESTNET_FACTORY,
    transactionHash: txHash,
    topics: [TOKEN_DEPLOYED_TOPIC],
    data: `0x${[token, exchange, account].map(word).join("")}`,
  };
  const deployment = { ...receipt, logs: [{ ...log, address: other }, log] };
  assert.deepEqual(decodeFactoryTokenDeployment(deployment), {
    token,
    exchange,
    creator: account,
  });
  assert.equal(
    decodeFactoryTokenDeployment({ ...receipt, logs: [log, log] }),
    undefined,
  );
  assert.equal(
    decodeFactoryTokenDeployment({
      ...receipt,
      logs: [{ ...log, removed: true }],
    }),
    undefined,
  );
  assert.equal(
    decodeFactoryTokenDeployment({
      ...receipt,
      logs: [{ ...log, transactionHash: `0x${"ef".repeat(32)}` }],
    }),
    undefined,
  );
  assert.equal(
    decodeFactoryTokenDeployment({
      ...receipt,
      logs: [
        { ...log, data: `0x${[token, exchange, other].map(word).join("")}` },
      ],
    }),
    undefined,
  );
});

test("transaction links accept only a full hash on the testnet explorer", () => {
  assert.equal(
    assetTestnetTransactionUrl(txHash),
    `https://scan-testnet.assetchain.org/tx/${txHash}`,
  );
  assert.equal(assetTestnetTransactionUrl("javascript:alert(1)"), undefined);
});
