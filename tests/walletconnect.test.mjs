import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { testnetWalletNetwork } from "../lib/wallet/network.ts";
import {
  isWalletConnectAvailable,
  openWalletConnect,
} from "../lib/wallet/walletconnect.ts";

const id = "a".repeat(32);
const uri = `wc:${"b".repeat(64)}@2?relay-protocol=irn&symKey=${"c".repeat(64)}`;
const origin = "http://localhost:3001";
const network = testnetWalletNetwork("assetchain");

function mockPeer({ chain = network.chainId, approval } = {}) {
  const events = new EventEmitter();
  const waiting = Promise.withResolvers();
  const released = Promise.withResolvers();
  const calls = [];
  const peer = {
    on: events.on.bind(events),
    removeListener: events.removeListener.bind(events),
    async connect() {
      calls.push("connect");
      events.emit("display_uri", "https://unexpected.example");
      events.emit("display_uri", uri);
      waiting.resolve();
      await approval;
    },
    async request({ method }) {
      calls.push(method);
      assert.equal(method, "eth_chainId");
      return chain;
    },
    async disconnect() {
      calls.push("disconnect");
    },
    signer: {
      async cleanupPendingPairings(options) {
        assert.deepEqual(options, { deletePairings: true });
        calls.push("remove-pairings");
      },
      client: {
        core: {
          relayer: {
            async transportClose() {
              calls.push("close-relay");
            },
          },
          heartbeat: {
            stop() {
              calls.push("stop-heartbeat");
              released.resolve();
            },
          },
        },
      },
    },
  };
  return {
    peer,
    calls,
    events,
    waiting: waiting.promise,
    released: released.promise,
  };
}

test("WalletConnect initializes only on an explicit configured Testnet pairing", async () => {
  let calls = 0;
  const options = {
    origin,
    signal: new AbortController().signal,
    id,
    init: async () => {
      calls++;
    },
  };
  assert.equal(isWalletConnectAvailable(network, id), true);
  assert.equal(isWalletConnectAvailable(undefined, id), false);
  assert.equal(isWalletConnectAvailable(network, "invalid"), false);
  await assert.rejects(openWalletConnect({ ...options, network, id: "" }), {
    code: "walletconnect-unavailable",
  });
  await assert.rejects(
    openWalletConnect({
      ...options,
      network: { ...network, id: 56, chainId: "0x38" },
    }),
    { code: "walletconnect-unavailable" },
  );
  await assert.rejects(
    openWalletConnect({
      ...options,
      network: { ...network, rpcUrls: ["https://unapproved.example/"] },
    }),
    { code: "walletconnect-unavailable" },
  );
  assert.equal(calls, 0);
});

test("pairing scopes the SDK to the chosen chain and hands only a valid QR URI to the UI", async () => {
  const bnb = testnetWalletNetwork("bnb");
  const fixture = mockPeer({ chain: bnb.chainId });
  const values = [];
  const session = await openWalletConnect({
    network: bnb,
    id,
    origin,
    signal: new AbortController().signal,
    onPairingUri: (value) => values.push(value),
    init: async (config) => {
      assert.equal(config.showQrModal, false);
      assert.deepEqual(config.chains, [97]);
      assert.deepEqual(config.optionalChains, []);
      assert.deepEqual(config.rpcMap, { [bnb.id]: bnb.rpcUrls[0] });
      assert.deepEqual(config.methods, [
        "eth_sendTransaction",
        "personal_sign",
      ]);
      assert.equal(config.metadata.url, origin);
      assert.deepEqual(await config.storage.getKeys(), []);
      return fixture.peer;
    },
  });
  assert.equal(
    await session.provider.request({ method: "eth_chainId" }),
    bnb.chainId,
  );
  const onChainChanged = () => {};
  session.provider.on("chainChanged", onChainChanged);
  assert.equal(fixture.events.listenerCount("chainChanged"), 1);
  session.provider.removeListener("chainChanged", onChainChanged);
  assert.equal(fixture.events.listenerCount("chainChanged"), 0);
  assert.deepEqual(values, [uri]);
  assert.equal(fixture.events.listenerCount("display_uri"), 0);
  session.disconnect();
  session.disconnect();
  await fixture.released;
  assert.deepEqual(fixture.calls, [
    "connect",
    "eth_chainId",
    "eth_chainId",
    "disconnect",
    "remove-pairings",
    "close-relay",
    "stop-heartbeat",
  ]);
});

test("cancel rejects immediately, detaches the URI listener and cleans up a late approval", async () => {
  const controller = new AbortController();
  const approval = Promise.withResolvers();
  const fixture = mockPeer({ approval: approval.promise });
  const values = [];
  const opened = openWalletConnect({
    network,
    id,
    origin,
    signal: controller.signal,
    onPairingUri: (value) => values.push(value),
    init: async () => fixture.peer,
  });
  await fixture.waiting;
  controller.abort();
  await assert.rejects(opened, /wallet-request-cancelled/);
  assert.equal(fixture.events.listenerCount("display_uri"), 0);
  fixture.events.emit("display_uri", uri);
  assert.deepEqual(values, [uri]);
  await fixture.released;
  approval.resolve();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(fixture.calls.filter((call) => call === "disconnect").length, 2);
  assert.equal(fixture.calls.includes("eth_chainId"), false);
});

test("a wallet approving the wrong network is discarded without a switch or add request", async () => {
  const fixture = mockPeer({ chain: "0x38" });
  await assert.rejects(
    openWalletConnect({
      network,
      id,
      origin,
      signal: new AbortController().signal,
      init: async () => fixture.peer,
    }),
    { code: "wrong-chain" },
  );
  assert.deepEqual(fixture.calls, [
    "connect",
    "eth_chainId",
    "disconnect",
    "remove-pairings",
    "close-relay",
    "stop-heartbeat",
  ]);
});
