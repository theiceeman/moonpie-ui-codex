"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Token, TokenChain } from "@/constants/types";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useWallet } from "@/features/wallet/wallet-provider";
import {
  DEMO_WALLET_ACCOUNTS,
  type DemoWallet,
} from "@/lib/demo-wallet-identities";
import type { DemoLaunchResult, LaunchDemoScenario } from "@/lib/launch-demo";
import { createDemoLaunchToken } from "@/lib/launch-local-token";
import { DEMO_LAUNCHPAD_ACCOUNT } from "@/lib/profile-portfolio-demo";
import {
  DEMO_COMMENT_LIMIT,
  type DemoMoonTalkIncomingEvent,
} from "@/lib/token-discussion-demo";
import type { DemoTradeQuote } from "@/lib/trade-demo";
import type { LaunchFormValues } from "@/lib/validations/token-schema";
import {
  type DemoAllowanceScenario,
  useDemoWalletSession,
} from "./use-demo-wallet-session";

export type LaunchpadDemoWallet = DemoWallet;
export type LaunchpadDemoNetwork = "assetchain" | "bnb" | "unsupported";
export type LaunchpadDemoOutcome = "success" | "rejected" | "error";
export type LaunchpadTradeAvailability = "open" | "migrating" | "legacy";
export type SampleFillStatus =
  | "idle"
  | "requested"
  | "loading"
  | "filled"
  | "blocked"
  | "cancelled"
  | "error";

/** Synthetic account for frontend previews. It never grants wallet permission. */
export { DEMO_LAUNCHPAD_ACCOUNT };

type DemoMoonTalkRoom = Readonly<{
  tokenKey: string;
  contextKey: string;
  available: boolean;
}>;

type LaunchpadDemoState = {
  preview: boolean;
  revision: number;
  simulatedWallet: LaunchpadDemoWallet;
  setSimulatedWallet: (wallet: LaunchpadDemoWallet) => void;
  account?: string;
  sessionKey: string;
  connectDemo: () => void;
  disconnectDemo: () => void;
  resetDemo: () => void;
  moonTalkRoom?: DemoMoonTalkRoom;
  moonTalkIncomingEvents: readonly DemoMoonTalkIncomingEvent[];
  registerMoonTalkRoom: (room: DemoMoonTalkRoom) => () => void;
  requestMoonTalkIncoming: () => boolean;
  network: LaunchpadDemoNetwork;
  setNetwork: (network: LaunchpadDemoNetwork) => void;
  alignSampleNetwork: (chain: TokenChain) => void;
  authenticated: boolean;
  isAuthenticated: (
    expectedAccount?: string,
    expectedNetwork?: string,
  ) => boolean;
  setAuthenticated: (authenticated: boolean) => void;
  networkOutcome: "success" | "rejected";
  setNetworkOutcome: (outcome: "success" | "rejected") => void;
  authOutcome: LaunchpadDemoOutcome;
  setAuthOutcome: (outcome: LaunchpadDemoOutcome) => void;
  allowanceScenario: DemoAllowanceScenario;
  setAllowanceScenario: (scenario: DemoAllowanceScenario) => void;
  revokeTradeAllowances: () => void;
  prepareTradeAllowance: (quote: DemoTradeQuote) => boolean;
  hasTradeAllowance: (quote: DemoTradeQuote) => boolean;
  approveTradeAllowance: (quote: DemoTradeQuote) => boolean;
  settleWithAllowance: (
    quote: DemoTradeQuote,
    settle: () => boolean,
  ) => boolean;
  quoteOutcome: "success" | "error";
  setQuoteOutcome: (outcome: "success" | "error") => void;
  tradeOutcome: LaunchpadDemoOutcome;
  setTradeOutcome: (outcome: LaunchpadDemoOutcome) => void;
  tradeAvailability: LaunchpadTradeAvailability;
  setTradeAvailability: (availability: LaunchpadTradeAvailability) => void;
  launchScenario: LaunchDemoScenario;
  setLaunchScenario: (scenario: LaunchDemoScenario) => void;
  createdTokens: Token[];
  favoriteKeys: string[];
  toggleFavorite: (key: string) => void;
  registerCreatedToken: (
    details: LaunchFormValues,
    result: DemoLaunchResult,
  ) => Token;
  sampleFillRequest: number;
  sampleFillPending: boolean;
  sampleFillStatus: SampleFillStatus;
  requestSampleFill: () => void;
  consumeSampleFill: (nonce: number) => boolean;
  reportSampleFill: (
    nonce: number,
    status: "loading" | "filled" | "blocked" | "cancelled" | "error",
  ) => void;
};

const DemoContext = createContext<LaunchpadDemoState | null>(null);

const noChange = () => {};
const unavailable = () => false;
const noTokens: Token[] = [];
const noEvents: readonly DemoMoonTalkIncomingEvent[] = [];

/** The real product tree cannot inherit a sample account or simulation authority. */
export function LaunchpadRealContextBoundary({
  children,
}: {
  children: ReactNode;
}) {
  const base = useLaunchpadDemo();
  const wallet = useWallet();
  const mode = useExecutionMode();
  const wishlistScope = `${mode}:${wallet.address?.toLowerCase() ?? "guest"}`;
  const [wishlists, setWishlists] = useState<Record<string, string[]>>({});
  const favoriteKeys = wishlists[wishlistScope] ?? [];
  const value: LaunchpadDemoState = {
    ...base,
    preview: false,
    revision: 0,
    account: wallet.address,
    sessionKey: `${mode}:${wallet.walletId ?? "none"}:${wallet.address?.toLowerCase() ?? "disconnected"}:${wallet.chainId ?? "none"}`,
    network:
      wallet.chainId === 42421
        ? "assetchain"
        : wallet.chainId === 97
          ? "bnb"
          : "unsupported",
    createdTokens: noTokens,
    favoriteKeys,
    toggleFavorite: (key) =>
      setWishlists((current) => {
        const list = current[wishlistScope] ?? [];
        return {
          ...current,
          [wishlistScope]: list.includes(key)
            ? list.filter((item) => item !== key)
            : [...list, key],
        };
      }),
    authenticated: false,
    isAuthenticated: unavailable,
    setAuthenticated: noChange,
    connectDemo: noChange,
    disconnectDemo: noChange,
    resetDemo: noChange,
    setSimulatedWallet: noChange,
    setNetwork: noChange,
    alignSampleNetwork: noChange,
    setNetworkOutcome: noChange,
    setAuthOutcome: noChange,
    setAllowanceScenario: noChange,
    revokeTradeAllowances: noChange,
    prepareTradeAllowance: unavailable,
    hasTradeAllowance: unavailable,
    approveTradeAllowance: unavailable,
    settleWithAllowance: unavailable,
    quoteOutcome: "error",
    setQuoteOutcome: noChange,
    tradeOutcome: "error",
    setTradeOutcome: noChange,
    setTradeAvailability: noChange,
    launchScenario: "deploy-error",
    setLaunchScenario: noChange,
    moonTalkRoom: undefined,
    moonTalkIncomingEvents: noEvents,
    registerMoonTalkRoom: () => noChange,
    requestMoonTalkIncoming: unavailable,
    registerCreatedToken: () => {
      throw new Error("A simulated launch cannot be registered outside Demo.");
    },
    sampleFillRequest: 0,
    sampleFillPending: false,
    sampleFillStatus: "idle",
    requestSampleFill: noChange,
    consumeSampleFill: unavailable,
    reportSampleFill: noChange,
  };
  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useLaunchpadDemo() {
  const context = useContext(DemoContext);
  if (!context)
    throw new Error("useLaunchpadDemo requires LaunchpadDemoProvider");
  return context;
}

export function LaunchpadDemoProvider({ children }: { children: ReactNode }) {
  const wallet = useWallet();
  const remembered = useDemoWalletSession(wallet.address);
  const [createdTokens, setCreatedTokens] = useState<Token[]>([]);
  const [favoriteKeys, setFavoriteKeys] = useState<string[]>([]);
  const [moonTalkRoom, setMoonTalkRoom] = useState<DemoMoonTalkRoom>();
  const currentMoonTalkRoom = useRef<DemoMoonTalkRoom | undefined>(undefined);
  const moonTalkSerial = useRef(0);
  const [moonTalkIncomingEvents, setMoonTalkIncomingEvents] = useState<
    readonly DemoMoonTalkIncomingEvent[]
  >([]);
  const registerMoonTalkRoom = useCallback((room: DemoMoonTalkRoom) => {
    const registration = Object.freeze({ ...room });
    currentMoonTalkRoom.current = registration;
    setMoonTalkRoom(registration);
    return () => {
      if (currentMoonTalkRoom.current !== registration) return;
      currentMoonTalkRoom.current = undefined;
      setMoonTalkRoom(undefined);
    };
  }, []);
  const requestMoonTalkIncoming = useCallback(() => {
    const room = currentMoonTalkRoom.current;
    if (!room?.available) return false;
    const createdAt = Date.now();
    const event: DemoMoonTalkIncomingEvent = Object.freeze({
      id: `manual-demo:${room.contextKey}:${createdAt}:${++moonTalkSerial.current}`,
      tokenKey: room.tokenKey,
      contextKey: room.contextKey,
      createdAt,
      source: "manual-demo",
    });
    setMoonTalkIncomingEvents((current) =>
      [...current, event].slice(-DEMO_COMMENT_LIMIT),
    );
    return true;
  }, []);
  const toggleFavorite = useCallback((key: string) => {
    setFavoriteKeys((current) =>
      current.includes(key)
        ? current.filter((favorite) => favorite !== key)
        : [...current, key],
    );
  }, []);
  const createdById = useRef(new Map<string, Token>());
  const imageUrls = useRef(new Set<string>());
  const sampleSerial = useRef(0);
  const pendingSample = useRef(0);
  const [sampleFill, setSampleFill] = useState<{
    nonce: number;
    status: SampleFillStatus;
  }>({ nonce: 0, status: "idle" });
  const releaseImages = useCallback(() => {
    for (const url of imageUrls.current) URL.revokeObjectURL(url);
    imageUrls.current.clear();
    createdById.current.clear();
  }, []);
  useEffect(
    () => () => {
      releaseImages();
      ++sampleSerial.current;
      pendingSample.current = 0;
    },
    [releaseImages],
  );
  const registerCreatedToken = useCallback(
    (details: LaunchFormValues, result: DemoLaunchResult): Token => {
      const existing = createdById.current.get(result.deployment.id);
      const image = existing?.image ?? URL.createObjectURL(details.image);
      try {
        const token = createDemoLaunchToken(details, result, image);
        if (existing) return existing;
        createdById.current.set(token.id, token);
        imageUrls.current.add(image);
        setCreatedTokens((current) => [token, ...current]);
        return token;
      } catch (error) {
        if (!existing) URL.revokeObjectURL(image);
        throw error;
      }
    },
    [],
  );
  const requestSampleFill = useCallback(() => {
    const nonce = ++sampleSerial.current;
    pendingSample.current = nonce;
    setSampleFill({ nonce, status: "requested" });
  }, []);
  const consumeSampleFill = useCallback((nonce: number) => {
    if (!nonce || pendingSample.current !== nonce) return false;
    pendingSample.current = 0;
    return true;
  }, []);
  const reportSampleFill = useCallback(
    (
      nonce: number,
      status: "loading" | "filled" | "blocked" | "cancelled" | "error",
    ) => {
      if (sampleSerial.current === nonce) setSampleFill({ nonce, status });
    },
    [],
  );
  const provider = wallet.provider;
  const walletIdentity = `${wallet.walletId}:${wallet.address?.toLowerCase()}:${wallet.chainId}`;
  const [providerSession, setProviderSession] = useState({
    provider,
    identity: walletIdentity,
    revision: 0,
  });
  if (
    providerSession.provider !== provider ||
    providerSession.identity !== walletIdentity
  )
    setProviderSession({
      provider,
      identity: walletIdentity,
      revision: providerSession.revision + 1,
    });

  const preview = Boolean(remembered.connection);
  const [revision, setRevision] = useState(0);
  const [selectedWallet, setSimulatedWalletState] =
    useState<LaunchpadDemoWallet>("okx");
  const simulatedWallet = remembered.connection?.wallet ?? selectedWallet;
  const [selectedNetwork, setSelectedNetwork] =
    useState<LaunchpadDemoNetwork>("assetchain");
  const network = remembered.connection?.network ?? selectedNetwork;
  const networkRef = useRef(network);
  networkRef.current = network;
  const updateRememberedNetwork = remembered.setNetwork;
  const setNetwork = useCallback(
    (next: LaunchpadDemoNetwork) => {
      setSelectedNetwork(next);
      updateRememberedNetwork(next);
    },
    [updateRememberedNetwork],
  );
  const alignSampleNetwork = useCallback(
    (chain: TokenChain) => {
      if (!preview || wallet.address) return;
      // Unsupported is an explicit failure scenario. Supported defaults follow
      // a newly opened token without undoing later manual network choices.
      if (networkRef.current !== "unsupported") setNetwork(chain);
    },
    [preview, wallet.address, setNetwork],
  );
  const [networkOutcome, setNetworkOutcome] = useState<"success" | "rejected">(
    "success",
  );
  const [authOutcome, setAuthOutcome] =
    useState<LaunchpadDemoOutcome>("success");
  const [quoteOutcome, setQuoteOutcome] = useState<"success" | "error">(
    "success",
  );
  const [tradeOutcome, setTradeOutcome] =
    useState<LaunchpadDemoOutcome>("success");
  const [tradeAvailability, setTradeAvailability] =
    useState<LaunchpadTradeAvailability>("open");
  const [launchScenario, setLaunchScenario] =
    useState<LaunchDemoScenario>("success");
  const account =
    wallet.address ??
    (preview ? DEMO_WALLET_ACCOUNTS[simulatedWallet] : undefined);
  const sessionKey = wallet.address
    ? `wallet:${wallet.walletId}:${wallet.address.toLowerCase()}:${wallet.chainId}:${providerSession.revision}:${revision}`
    : `${preview ? `sample:${simulatedWallet}:${DEMO_WALLET_ACCOUNTS[simulatedWallet]}` : "disconnected"}:${providerSession.revision}:${revision}`;
  const {
    authenticated,
    isAuthenticated,
    setAuthenticated,
    allowanceScenario,
    setAllowanceScenario,
    revokeTradeAllowances,
    prepareTradeAllowance,
    hasTradeAllowance,
    approveTradeAllowance,
    settleWithAllowance,
  } = remembered;
  const rememberConnect = remembered.connect;
  const connectDemo = useCallback(() => {
    rememberConnect({ wallet: simulatedWallet, network });
    setRevision((current) => current + 1);
  }, [rememberConnect, simulatedWallet, network]);
  const rememberDisconnect = remembered.disconnect;
  const disconnectDemo = useCallback(() => {
    rememberDisconnect();
    setRevision((current) => current + 1);
  }, [rememberDisconnect]);
  const rememberWallet = remembered.selectWallet;
  const setSimulatedWallet = useCallback(
    (value: LaunchpadDemoWallet) => {
      setSimulatedWalletState(value);
      rememberWallet(value);
      setRevision((current) => current + 1);
    },
    [rememberWallet],
  );
  const rememberReset = remembered.reset;
  const resetDemo = useCallback(() => {
    releaseImages();
    setCreatedTokens([]);
    setFavoriteKeys([]);
    setMoonTalkIncomingEvents([]);
    ++sampleSerial.current;
    pendingSample.current = 0;
    setSampleFill({ nonce: 0, status: "idle" });
    rememberReset();
    setSimulatedWalletState("okx");
    setSelectedNetwork("assetchain");
    setNetworkOutcome("success");
    setAuthOutcome("success");
    setQuoteOutcome("success");
    setTradeOutcome("success");
    setTradeAvailability("open");
    setLaunchScenario("success");
    setRevision((current) => current + 1);
  }, [releaseImages, rememberReset]);
  const value = useMemo<LaunchpadDemoState>(
    () => ({
      preview,
      revision,
      simulatedWallet,
      setSimulatedWallet,
      account,
      sessionKey,
      connectDemo,
      disconnectDemo,
      resetDemo,
      moonTalkRoom,
      moonTalkIncomingEvents,
      registerMoonTalkRoom,
      requestMoonTalkIncoming,
      network,
      setNetwork,
      alignSampleNetwork,
      authenticated,
      isAuthenticated,
      setAuthenticated,
      networkOutcome,
      setNetworkOutcome,
      authOutcome,
      setAuthOutcome,
      allowanceScenario,
      setAllowanceScenario,
      revokeTradeAllowances,
      prepareTradeAllowance,
      hasTradeAllowance,
      approveTradeAllowance,
      settleWithAllowance,
      quoteOutcome,
      setQuoteOutcome,
      tradeOutcome,
      setTradeOutcome,
      tradeAvailability,
      setTradeAvailability,
      launchScenario,
      setLaunchScenario,
      createdTokens,
      favoriteKeys,
      toggleFavorite,
      registerCreatedToken,
      sampleFillRequest: sampleFill.nonce,
      sampleFillPending:
        sampleFill.status === "requested" || sampleFill.status === "loading",
      sampleFillStatus: sampleFill.status,
      requestSampleFill,
      consumeSampleFill,
      reportSampleFill,
    }),
    [
      preview,
      revision,
      simulatedWallet,
      setSimulatedWallet,
      account,
      sessionKey,
      connectDemo,
      disconnectDemo,
      resetDemo,
      moonTalkRoom,
      moonTalkIncomingEvents,
      registerMoonTalkRoom,
      requestMoonTalkIncoming,
      network,
      setNetwork,
      alignSampleNetwork,
      authenticated,
      isAuthenticated,
      setAuthenticated,
      networkOutcome,
      authOutcome,
      allowanceScenario,
      setAllowanceScenario,
      revokeTradeAllowances,
      prepareTradeAllowance,
      hasTradeAllowance,
      approveTradeAllowance,
      settleWithAllowance,
      quoteOutcome,
      tradeOutcome,
      tradeAvailability,
      launchScenario,
      createdTokens,
      favoriteKeys,
      toggleFavorite,
      registerCreatedToken,
      sampleFill,
      requestSampleFill,
      consumeSampleFill,
      reportSampleFill,
    ],
  );
  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}
