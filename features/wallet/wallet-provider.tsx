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
  type AnnouncedProvider,
  chainIdFromHex,
  type EthereumProvider,
  firstAccount,
  identifyWallet,
  type WalletCandidate,
  type WalletId,
} from "@/lib/wallet/provider";

const STORAGE_KEY = "moonpie:selected-wallet";

type WalletState = {
  address?: string;
  chainId?: number;
  walletId?: WalletId;
  connecting: boolean;
  available: Partial<Record<WalletId, WalletCandidate>>;
  connect: (id: WalletId) => Promise<void>;
  cancelPending: () => void;
  disconnect: () => void;
};

const WalletContext = createContext<WalletState | null>(null);

export function useWallet() {
  const context = useContext(WalletContext);
  if (!context) throw new Error("useWallet must be used within WalletProvider");
  return context;
}

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const [available, setAvailable] = useState<WalletState["available"]>({});
  const [address, setAddress] = useState<string>();
  const [chainId, setChainId] = useState<number>();
  const [walletId, setWalletId] = useState<WalletId>();
  const [connecting, setConnecting] = useState(false);
  const attemptRef = useRef(0);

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
    return () =>
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
  }, []);

  useEffect(() => {
    const selected = window.localStorage.getItem(
      STORAGE_KEY,
    ) as WalletId | null;
    if (!selected || !available[selected] || address || connecting) return;
    const candidate = available[selected];
    let cancelled = false;
    Promise.all([
      candidate.provider.request({ method: "eth_accounts" }),
      candidate.provider.request({ method: "eth_chainId" }),
    ])
      .then(([accounts, chain]) => {
        if (cancelled) return;
        const account = firstAccount(accounts);
        if (account) {
          setWalletId(selected);
          setAddress(account);
          setChainId(chainIdFromHex(chain));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [available, address, connecting]);

  useEffect(() => {
    if (!walletId) return;
    const provider = available[walletId]?.provider;
    if (!provider?.on) return;
    const onAccountsChanged = (accounts: unknown) => {
      const next = firstAccount(accounts);
      if (next) setAddress(next);
      else {
        setAddress(undefined);
        setChainId(undefined);
        setWalletId(undefined);
        window.localStorage.removeItem(STORAGE_KEY);
      }
    };
    const onChainChanged = (chain: unknown) =>
      setChainId(chainIdFromHex(chain));
    const onDisconnect = () => {
      setAddress(undefined);
      setChainId(undefined);
      setWalletId(undefined);
      window.localStorage.removeItem(STORAGE_KEY);
    };
    provider.on("accountsChanged", onAccountsChanged);
    provider.on("chainChanged", onChainChanged);
    provider.on("disconnect", onDisconnect);
    return () => {
      provider.removeListener?.("accountsChanged", onAccountsChanged);
      provider.removeListener?.("chainChanged", onChainChanged);
      provider.removeListener?.("disconnect", onDisconnect);
    };
  }, [available, walletId]);

  const connect = useCallback(
    async (id: WalletId) => {
      const candidate = available[id];
      if (!candidate) throw new Error("wallet-not-installed");
      const attempt = ++attemptRef.current;
      setConnecting(true);
      try {
        const accounts = await candidate.provider.request({
          method: "eth_requestAccounts",
        });
        if (attempt !== attemptRef.current)
          throw new Error("wallet-request-cancelled");
        const account = firstAccount(accounts);
        if (!account) throw new Error("wallet-no-account");
        const chain = await candidate.provider.request({
          method: "eth_chainId",
        });
        if (attempt !== attemptRef.current)
          throw new Error("wallet-request-cancelled");
        setAddress(account);
        setChainId(chainIdFromHex(chain));
        setWalletId(id);
        window.localStorage.setItem(STORAGE_KEY, id);
      } catch (error) {
        if (attempt !== attemptRef.current)
          throw new Error("wallet-request-cancelled");
        throw error;
      } finally {
        if (attempt === attemptRef.current) setConnecting(false);
      }
    },
    [available],
  );

  const cancelPending = useCallback(() => {
    attemptRef.current += 1;
    setConnecting(false);
  }, []);

  const disconnect = useCallback(() => {
    attemptRef.current += 1;
    setConnecting(false);
    setAddress(undefined);
    setChainId(undefined);
    setWalletId(undefined);
    window.localStorage.removeItem(STORAGE_KEY);
  }, []);

  return (
    <WalletContext.Provider
      value={{
        address,
        chainId,
        walletId,
        connecting,
        available,
        connect,
        cancelPending,
        disconnect,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}
