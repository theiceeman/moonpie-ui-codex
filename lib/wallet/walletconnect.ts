import type {
  EthereumProviderOptions,
  EthereumProvider as WalletConnectProvider,
} from "@walletconnect/ethereum-provider";
import { testnetWalletNetwork, type WalletNetwork } from "./network.ts";
import { chainIdFromHex, type EthereumProvider } from "./provider.ts";

const projectId =
  process.env.NEXT_PUBLIC_MOONPIE_WALLETCONNECT_PROJECT_ID?.trim();

type WalletConnectPeer = Pick<
  InstanceType<typeof WalletConnectProvider>,
  "request" | "on" | "removeListener" | "connect" | "disconnect" | "signer"
>;

export type WalletConnectSession = Readonly<{
  provider: EthereumProvider;
  disconnect: () => void;
}>;

function configuredNetwork(network?: WalletNetwork) {
  const candidates = [
    testnetWalletNetwork("assetchain"),
    testnetWalletNetwork("bnb"),
  ];
  return candidates.find(
    (candidate) =>
      !candidate.configurationError &&
      !network?.configurationError &&
      candidate.id === network?.id &&
      candidate.chainId === network.chainId &&
      candidate.rpcUrls[0] === network.rpcUrls[0] &&
      Boolean(candidate.rpcUrls[0]),
  );
}

export function isWalletConnectAvailable(
  network?: WalletNetwork,
  id = projectId,
) {
  return Boolean(id && /^[\da-f]{32}$/i.test(id) && configuredNetwork(network));
}

function pairingUri(value: unknown): value is string {
  if (
    typeof value !== "string" ||
    !/^wc:[\da-f]{64}@2\?[^\s]{1,2000}$/i.test(value)
  )
    return false;
  const key = new URLSearchParams(value.slice(value.indexOf("?") + 1)).get(
    "symKey",
  );
  return key !== null && /^[\da-f]{64}$/i.test(key);
}

async function initialize(options: EthereumProviderOptions) {
  const { EthereumProvider } = await import("@walletconnect/ethereum-provider");
  return EthereumProvider.init(options);
}

function supportsProviderEvent(event: string) {
  return (
    event === "accountsChanged" ||
    event === "chainChanged" ||
    event === "connect" ||
    event === "disconnect" ||
    event === "message"
  );
}

async function release(peer: WalletConnectPeer) {
  await peer.disconnect().catch(() => {});
  await peer.signer
    .cleanupPendingPairings({ deletePairings: true })
    .catch(() => {});
  await peer.signer.client.core.relayer.transportClose().catch(() => {});
  peer.signer.client.core.heartbeat.stop();
}

export async function openWalletConnect({
  network,
  signal,
  origin,
  onPairingUri,
  id = projectId,
  init = initialize,
}: {
  network?: WalletNetwork;
  signal: AbortSignal;
  origin: string;
  onPairingUri?: (uri: string) => void;
  id?: string;
  init?: (options: EthereumProviderOptions) => Promise<WalletConnectPeer>;
}): Promise<WalletConnectSession> {
  const target = configuredNetwork(network);
  if (!target || !id || !/^[\da-f]{32}$/i.test(id))
    throw Object.assign(new Error("walletconnect-unavailable"), {
      code: "walletconnect-unavailable",
    });
  const cancelled = new Error("wallet-request-cancelled");
  if (signal.aborted) throw cancelled;

  const memory = new Map<string, unknown>();
  const options: EthereumProviderOptions = {
    projectId: id,
    chains: [target.id],
    rpcMap: { [target.id]: target.rpcUrls[0] },
    methods: ["eth_sendTransaction", "personal_sign"],
    events: ["accountsChanged", "chainChanged"],
    optionalChains: [],
    optionalMethods: [],
    optionalEvents: [],
    showQrModal: false,
    telemetryEnabled: false,
    logger: "silent",
    // Isolate storage and transport from any other pairing, including a late approval.
    customStoragePrefix: `moonpie-testnet-${crypto.randomUUID()}`,
    storage: {
      getKeys: async () => [...memory.keys()],
      getEntries: async <T>() => [...memory.entries()] as [string, T][],
      getItem: async <T>(key: string) => memory.get(key) as T | undefined,
      setItem: async <T>(key: string, value: T) => {
        memory.set(key, value);
      },
      removeItem: async (key: string) => {
        memory.delete(key);
      },
    },
    metadata: {
      name: "MoonPie Launchpad",
      description: "MoonPie Launchpad Testnet",
      url: origin,
      icons: [
        new URL("/assets/branding/moonpie-app-icon-192.png", origin).href,
      ],
    },
  };
  let peer: WalletConnectPeer | undefined;
  let removeUriListener: (() => void) | undefined;
  let cancelledCleanup: Promise<void> | undefined;
  let abort: (() => void) | undefined;
  const abortPromise = new Promise<never>((_, reject) => {
    abort = () => {
      removeUriListener?.();
      if (peer) cancelledCleanup = release(peer);
      reject(cancelled);
    };
    signal.addEventListener("abort", abort, { once: true });
  });

  async function pair(): Promise<WalletConnectSession> {
    const provider = await init(options);
    peer = provider;
    const onUri = (uri: unknown) => {
      if (!signal.aborted && pairingUri(uri)) onPairingUri?.(uri);
    };
    try {
      if (signal.aborted) throw cancelled;
      provider.on("display_uri", onUri);
      removeUriListener = () => {
        provider.removeListener("display_uri", onUri);
      };
      await provider.connect();
      if (signal.aborted) throw cancelled;
      const chain = chainIdFromHex(
        await provider.request({ method: "eth_chainId" }),
      );
      if (signal.aborted) throw cancelled;
      if (chain !== options.chains?.[0])
        throw Object.assign(new Error("wrong-chain"), { code: "wrong-chain" });
      let closed = false;
      return {
        provider: {
          request: (args) => provider.request(args),
          on: (event, listener) => {
            if (supportsProviderEvent(event)) provider.on(event, listener);
          },
          removeListener: (event, listener) => {
            if (supportsProviderEvent(event))
              provider.removeListener(event, listener);
          },
        },
        disconnect: () => {
          if (closed) return;
          closed = true;
          void release(provider);
        },
      };
    } catch (error) {
      await cancelledCleanup;
      await release(provider);
      throw error;
    } finally {
      removeUriListener?.();
    }
  }

  try {
    return await Promise.race([pair(), abortPromise]);
  } finally {
    if (abort) signal.removeEventListener("abort", abort);
  }
}
