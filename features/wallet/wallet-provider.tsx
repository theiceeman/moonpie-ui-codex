"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  connectSelectedWallet,
  type WalletConnectionStep,
  type WalletNetwork,
} from "@/lib/wallet/network";
import {
  type AnnouncedProvider,
  chainIdFromHex,
  type EthereumProvider,
  firstAccount,
  identifyWallet,
  type WalletCandidate,
  type WalletId,
} from "@/lib/wallet/provider";
import {
  readWalletPreference,
  saveWalletPreference,
} from "@/lib/wallet/storage";
import {
  isWalletConnectAvailable,
  openWalletConnect,
  type WalletConnectSession,
} from "@/lib/wallet/walletconnect";

const STORAGE_KEY = "moonpie:selected-wallet";
function preferenceStorage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

type WalletState = {
  address?: string;
  chainId?: number;
  walletId?: WalletId;
  /** Pinned when selected; later provider announcements cannot replace authority. */
  provider?: EthereumProvider;
  restoring: boolean;
  connecting: boolean;
  requiredNetwork?: WalletNetwork;
  networkMismatch: boolean;
  available: Partial<Record<WalletId, WalletCandidate>>;
  walletConnectAvailable: boolean;
  verificationRequest?: WalletVerificationRequest;
  connect: (
    id: WalletId,
    options?: {
      onStep?: (step: WalletConnectionStep) => void;
      onPairingUri?: (uri: string) => void;
      verifyOwnership?: boolean;
    },
  ) => Promise<number | undefined>;
  cancelPending: () => void;
  disconnect: () => void;
};

type WalletVerificationRequest = Readonly<{
  id: number;
  address: string;
  chainId: number;
  provider: EthereumProvider;
  signal: AbortSignal;
}>;

const WalletContext = createContext<WalletState | null>(null);

export function useWallet() {
  const context = useContext(WalletContext);
  if (!context) throw new Error("useWallet must be used within WalletProvider");
  return context;
}

export function WalletProvider({
  children,
  storageKey = STORAGE_KEY,
  requiredNetwork,
}: {
  children: React.ReactNode;
  storageKey?: string;
  requiredNetwork?: WalletNetwork;
}) {
  const [available, setAvailable] = useState<WalletState["available"]>({});
  const [address, setAddress] = useState<string>();
  const [chainId, setChainId] = useState<number>();
  const [walletId, setWalletId] = useState<WalletId>();
  const [selectedProvider, setSelectedProvider] = useState<EthereumProvider>();
  const [connecting, setConnecting] = useState(false);
  const [discovered, setDiscovered] = useState(false);
  const [restoredStorageKey, setRestoredStorageKey] = useState<string>();
  const [verificationRequest, setVerificationRequest] =
    useState<WalletVerificationRequest>();
  const attemptRef = useRef(0);
  const providerAuthority = useRef<EthereumProvider | undefined>(undefined);
  const pending = useRef<AbortController | undefined>(undefined);
  const pendingVerification = useRef<AbortController | undefined>(undefined);
  const activeSession = useRef<WalletConnectSession | undefined>(undefined);
  const invalidateAttempt = useCallback(() => {
    attemptRef.current += 1;
    pending.current?.abort();
    pending.current = undefined;
    pendingVerification.current?.abort();
    pendingVerification.current = undefined;
  }, []);
  const releaseSession = useCallback(() => {
    const session = activeSession.current;
    activeSession.current = undefined;
    session?.disconnect();
  }, []);
  useEffect(
    () => () => {
      invalidateAttempt();
      providerAuthority.current = undefined;
      releaseSession();
    },
    [invalidateAttempt, releaseSession],
  );

  // Changing the product's target chain cancels an uncommitted wallet intent.
  // biome-ignore lint/correctness/useExhaustiveDependencies: The target chain itself invalidates an existing connection attempt.
  useEffect(() => {
    invalidateAttempt();
    setConnecting(false);
  }, [invalidateAttempt, requiredNetwork]);

  useEffect(() => {
    const register = (
      provider: EthereumProvider,
      info?: AnnouncedProvider["info"],
    ) => {
      if (!provider || typeof provider.request !== "function") return;
      const id = identifyWallet(provider, info);
      if (!id) return;
      setAvailable((current) => {
        if (current[id]?.provider === provider) return current;
        // A named EIP-6963 announcement takes precedence over a generic
        // window.ethereum flag when several extensions are installed.
        if (!info && current[id]) return current;
        return { ...current, [id]: { id, provider, icon: info?.icon } };
      });
    };
    const onAnnounce = (event: Event) => {
      const detail = (event as CustomEvent<AnnouncedProvider>).detail;
      if (detail?.info && detail?.provider)
        register(detail.provider, detail.info);
    };
    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    const injected = (window as Window & { ethereum?: EthereumProvider })
      .ethereum;
    if (injected) {
      for (const provider of injected.providers?.length
        ? injected.providers
        : [injected])
        register(provider);
    }
    setDiscovered(true);
    return () =>
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
  }, []);

  useEffect(() => {
    if (!discovered) return;
    const selected = readWalletPreference(preferenceStorage(), storageKey);
    if (!selected || !available[selected] || address || connecting) {
      setRestoredStorageKey(storageKey);
      return;
    }
    const candidate = available[selected];
    const attempt = attemptRef.current;
    let cancelled = false;
    const finish = () => {
      if (!cancelled) setRestoredStorageKey(storageKey);
    };
    const timer = window.setTimeout(finish, 8_000);
    void Promise.resolve()
      .then(() =>
        Promise.all([
          candidate.provider.request({ method: "eth_accounts" }),
          candidate.provider.request({ method: "eth_chainId" }),
        ]),
      )
      .then(([accounts, chain]) => {
        if (cancelled || attempt !== attemptRef.current) return;
        const account = firstAccount(accounts);
        if (account) {
          providerAuthority.current = candidate.provider;
          setWalletId(selected);
          setSelectedProvider(() => candidate.provider);
          setAddress(account);
          setChainId(chainIdFromHex(chain));
        }
      })
      .catch(() => {})
      .finally(() => {
        window.clearTimeout(timer);
        finish();
      });
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [available, address, connecting, discovered, storageKey]);

  useEffect(() => {
    if (!walletId) return;
    const provider = selectedProvider;
    if (!provider?.on) return;
    const onAccountsChanged = (accounts: unknown) => {
      if (providerAuthority.current !== provider) return;
      const next = firstAccount(accounts);
      if (next?.toLowerCase() !== address?.toLowerCase()) {
        invalidateAttempt();
        setConnecting(false);
      }
      if (next) setAddress(next);
      else {
        providerAuthority.current = undefined;
        releaseSession();
        setAddress(undefined);
        setChainId(undefined);
        setWalletId(undefined);
        setSelectedProvider(undefined);
        saveWalletPreference(preferenceStorage(), storageKey);
      }
    };
    const onChainChanged = (chain: unknown) => {
      if (providerAuthority.current !== provider) return;
      // A chainChanged emitted by our requested switch is expected; the helper
      // verifies the final account and chain before committing that connection.
      setChainId(chainIdFromHex(chain));
    };
    const onDisconnect = () => {
      if (providerAuthority.current !== provider) return;
      invalidateAttempt();
      providerAuthority.current = undefined;
      releaseSession();
      setConnecting(false);
      setAddress(undefined);
      setChainId(undefined);
      setWalletId(undefined);
      setSelectedProvider(undefined);
      saveWalletPreference(preferenceStorage(), storageKey);
    };
    provider.on("accountsChanged", onAccountsChanged);
    provider.on("chainChanged", onChainChanged);
    provider.on("disconnect", onDisconnect);
    return () => {
      provider.removeListener?.("accountsChanged", onAccountsChanged);
      provider.removeListener?.("chainChanged", onChainChanged);
      provider.removeListener?.("disconnect", onDisconnect);
    };
  }, [
    selectedProvider,
    walletId,
    storageKey,
    address,
    invalidateAttempt,
    releaseSession,
  ]);

  const connect = useCallback<WalletState["connect"]>(
    async (id, options) => {
      const candidate =
        id === walletId && selectedProvider
          ? { id, provider: selectedProvider }
          : available[id];
      if (!candidate && id !== "walletconnect")
        throw new Error("wallet-not-installed");
      invalidateAttempt();
      const attempt = attemptRef.current;
      const controller = new AbortController();
      pending.current = controller;
      setConnecting(true);
      let session: WalletConnectSession | undefined;
      const closeStaleSession = () => session?.disconnect();
      controller.signal.addEventListener("abort", closeStaleSession, {
        once: true,
      });
      try {
        if (id === "walletconnect") {
          options?.onStep?.("requesting-accounts");
          session = await openWalletConnect({
            network: requiredNetwork,
            signal: controller.signal,
            origin: window.location.origin,
            onPairingUri: options?.onPairingUri,
          });
        }
        const provider = session?.provider ?? candidate?.provider;
        if (!provider) throw new Error("wallet-not-installed");
        const connection = await connectSelectedWallet({
          provider,
          network: requiredNetwork,
          isCurrent: () => attempt === attemptRef.current,
          onStep: options?.onStep,
        });
        if (attempt !== attemptRef.current)
          throw new Error("wallet-request-cancelled");
        providerAuthority.current = provider;
        releaseSession();
        activeSession.current = session;
        setAddress(connection.address);
        setChainId(connection.chainId);
        setWalletId(id);
        setSelectedProvider(() => provider);
        saveWalletPreference(
          preferenceStorage(),
          storageKey,
          id === "walletconnect" ? undefined : id,
        );
        if (options?.verifyOwnership && requiredNetwork && !address) {
          const verification = new AbortController();
          pendingVerification.current = verification;
          setVerificationRequest({
            id: attempt,
            ...connection,
            provider,
            signal: verification.signal,
          });
          return attempt;
        }
      } catch (error) {
        session?.disconnect();
        if (attempt !== attemptRef.current)
          throw new Error("wallet-request-cancelled");
        throw error;
      } finally {
        controller.signal.removeEventListener("abort", closeStaleSession);
        if (attempt === attemptRef.current) {
          pending.current = undefined;
          setConnecting(false);
        }
      }
    },
    [
      address,
      available,
      invalidateAttempt,
      releaseSession,
      storageKey,
      requiredNetwork,
      selectedProvider,
      walletId,
    ],
  );

  const cancelPending = useCallback(() => {
    invalidateAttempt();
    setConnecting(false);
  }, [invalidateAttempt]);

  const disconnect = useCallback(() => {
    invalidateAttempt();
    providerAuthority.current = undefined;
    releaseSession();
    setConnecting(false);
    setAddress(undefined);
    setChainId(undefined);
    setWalletId(undefined);
    setSelectedProvider(undefined);
    saveWalletPreference(preferenceStorage(), storageKey);
  }, [invalidateAttempt, releaseSession, storageKey]);

  return (
    <WalletContext.Provider
      value={{
        address,
        chainId,
        walletId,
        provider: selectedProvider,
        connecting,
        requiredNetwork,
        networkMismatch: Boolean(
          address && requiredNetwork && chainId !== requiredNetwork.id,
        ),
        available,
        walletConnectAvailable: isWalletConnectAvailable(requiredNetwork),
        restoring: restoredStorageKey !== storageKey,
        verificationRequest,
        connect,
        cancelPending,
        disconnect,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}
