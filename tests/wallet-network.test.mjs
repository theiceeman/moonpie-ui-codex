import assert from "node:assert/strict";
import { test } from "node:test";
import {
  connectSelectedWallet,
  testnetWalletNetwork,
} from "../lib/wallet/network.ts";
import { identifyWallet, walletErrorMessage } from "../lib/wallet/provider.ts";

const account = "0x1234567890123456789012345678901234567890";
const another = "0xabcdefabcdefabcdefabcdefabcdefabcdefabcd";
const asset = testnetWalletNetwork("assetchain");
function wallet(initial = "0x1", action = async () => {}) {
  let chain = initial;
  const calls = [];
  const provider = {
    isBraveWallet: true,
    isMetaMask: true,
    async request(request) {
      calls.push(request);
      const override = await action(request, calls);
      if (override !== undefined) return override;
      if (
        request.method === "eth_requestAccounts" ||
        request.method === "eth_accounts"
      )
        return [account];
      if (request.method === "eth_chainId") return chain;
      if (request.method === "wallet_switchEthereumChain") {
        chain = request.params[0].chainId;
        return null;
      }
      if (request.method === "wallet_addEthereumChain") return null;
      throw Error(`Unexpected method ${request.method}`);
    },
  };
  return { provider, calls };
}

test("Brave connection selects the exact Asset testnet before becoming connected", async () => {
  const { provider, calls } = wallet();
  assert.equal(identifyWallet(provider), "brave");
  assert.deepEqual(await connectSelectedWallet({ provider, network: asset }), {
    address: account,
    chainId: 42421,
  });
  assert.deepEqual(
    calls.map((call) => call.method),
    [
      "eth_requestAccounts",
      "eth_chainId",
      "wallet_switchEthereumChain",
      "eth_chainId",
      "eth_accounts",
      "eth_chainId",
    ],
  );
  assert.deepEqual(calls[2].params, [{ chainId: "0xa5b5" }]);
});

test("unknown testnet is added using official metadata then explicitly selected", async () => {
  let unknown = true;
  const steps = [];
  const { provider, calls } = wallet("0x1", async (request) => {
    if (request.method === "wallet_switchEthereumChain" && unknown) {
      unknown = false;
      throw { code: 4902 };
    }
  });
  await connectSelectedWallet({
    provider,
    network: asset,
    onStep: (step) => steps.push([step, calls.length]),
  });
  assert.deepEqual(steps, [
    ["requesting-accounts", 0],
    ["checking-connection", 1],
    ["switching-network", 2],
    ["adding-network", 3],
    ["switching-network", 4],
    ["checking-connection", 5],
  ]);
  assert.deepEqual(calls.map((call) => call.method).slice(2, 5), [
    "wallet_switchEthereumChain",
    "wallet_addEthereumChain",
    "wallet_switchEthereumChain",
  ]);
  assert.deepEqual(calls[3].params, [
    {
      chainId: "0xa5b5",
      chainName: "Asset Chain Testnet",
      nativeCurrency: { name: "RWA", symbol: "RWA", decimals: 18 },
      rpcUrls: ["https://enugu-rpc.assetchain.org"],
      blockExplorerUrls: ["https://scan-testnet.assetchain.org"],
    },
  ]);
});

test("a user rejection never falls back to adding a chain or a different provider", async () => {
  const { provider, calls } = wallet("0x1", async (request) => {
    if (request.method === "wallet_switchEthereumChain") throw { code: 4001 };
  });
  await assert.rejects(
    connectSelectedWallet({ provider, network: asset }),
    (error) => error.code === 4001,
  );
  assert.equal(
    calls.some((call) => call.method === "wallet_addEthereumChain"),
    false,
  );
});

test("a wallet's successful return cannot claim a connection on the wrong network", async () => {
  const { provider } = wallet("0x1", async (request) =>
    request.method === "wallet_switchEthereumChain" ? null : undefined,
  );
  await assert.rejects(
    connectSelectedWallet({ provider, network: asset }),
    (error) => error.code === "wrong-chain",
  );
  assert.match(walletErrorMessage({ code: "wrong-chain" }), /selected testnet/);
});

test("an account changed during the network prompt cannot commit the original connection", async () => {
  const { provider } = wallet("0x1", async (request) =>
    request.method === "eth_accounts" ? [another] : undefined,
  );
  await assert.rejects(
    connectSelectedWallet({ provider, network: asset }),
    (error) => error.code === "wrong-account",
  );
});

test("chain changes during final account validation are rejected", async () => {
  let chainReads = 0;
  const { provider } = wallet("0xa5b5", async (request) => {
    if (request.method === "eth_chainId")
      return ++chainReads === 1 ? "0xa5b5" : "0x1";
  });
  await assert.rejects(
    connectSelectedWallet({ provider, network: asset }),
    (error) => error.code === "wrong-chain",
  );
});

test("stale context after an unknown-chain reply cannot open an add-network prompt", async () => {
  let current = true;
  const { provider, calls } = wallet("0x1", async (request) => {
    if (request.method === "wallet_switchEthereumChain") {
      current = false;
      throw { code: 4902 };
    }
  });
  await assert.rejects(
    connectSelectedWallet({
      provider,
      network: asset,
      isCurrent: () => current,
    }),
    (error) => error.message === "wallet-request-cancelled",
  );
  assert.equal(
    calls.some((call) => call.method === "wallet_addEthereumChain"),
    false,
  );
});

test("an already selected network does not prompt and BNB selection uses97", async () => {
  assert.equal(testnetWalletNetwork("all").id, 42421);
  const network = testnetWalletNetwork("bnb");
  assert.equal(network.id, 97);
  const { provider, calls } = wallet("0x61");
  await connectSelectedWallet({ provider, network });
  assert.equal(
    calls.some((call) => call.method.startsWith("wallet_")),
    false,
  );
});

test("Demo wallet connection does not request a network switch", async () => {
  const { provider, calls } = wallet("0x38");
  assert.equal((await connectSelectedWallet({ provider })).chainId, 56);
  assert.equal(
    calls.some((call) => call.method.startsWith("wallet_")),
    false,
  );
});
