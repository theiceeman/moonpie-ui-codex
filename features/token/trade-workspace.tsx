"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { personalPositionKey } from "@/features/demo/personal-market-demo";
import { readProfileIdentity } from "@/features/profile/use-profile-identity";
import { useWallet } from "@/features/wallet/wallet-provider";
import { generateWalletAvatar } from "@/lib/generate-avatar";
import { tokenChainKey } from "@/lib/token-chains";
import {
  createTokenPositionSession,
  type TokenPositionSession,
} from "@/lib/token-position-demo";
import {
  type TokenTradeBalanceEvidence,
  tokenTradeContextKey,
} from "@/lib/token-trade-bar";
import type {
  DemoTradeQuote,
  TradeBalances,
  TradeDirection,
} from "@/lib/trade-demo";
import { useTokenBalances } from "./use-token-balances";

type TradeWorkspaceValue = {
  realBalances?: ReturnType<typeof useTokenBalances>;
  drafts: Record<TradeDirection, string>;
  direction: TradeDirection;
  setDirection: (direction: TradeDirection) => void;
  tradeLocked: boolean;
  setTradeLocked: (locked: boolean) => void;
  slippageBps: number;
  setSlippageBps: (value: number) => void;
  tradeRoute: "curve" | "graduated" | "unknown";
  setTradeRoute: (route: "curve" | "graduated" | "unknown") => void;
  setDraft: (direction: TradeDirection, amount: string) => void;
  balances: TradeBalances;
  position?: TokenPositionSession;
  balanceEvidence?: TokenTradeBalanceEvidence;
  getBalanceEvidence: () => TokenTradeBalanceEvidence | undefined;
  settle: (quote: DemoTradeQuote) => DemoTradeQuote | undefined;
  focusDirection?: TradeDirection;
  requestHandoffFocus: (direction: TradeDirection) => void;
  clearHandoffFocus: () => void;
};

const WorkspaceContext = createContext<TradeWorkspaceValue | undefined>(
  undefined,
);

export function useTradeWorkspace() {
  return useContext(WorkspaceContext);
}

export function TradeWorkspaceProvider({
  token,
  children,
}: {
  token: Token;
  children: ReactNode;
}) {
  return (
    <Workspace key={tokenChainKey(token)} token={token}>
      {children}
    </Workspace>
  );
}

function Workspace({ children, token }: { children: ReactNode; token: Token }) {
  const [drafts, setDrafts] = useState({ buy: "", sell: "" });
  const [direction, updateDirection] = useState<TradeDirection>("buy");
  const [tradeLocked, updateTradeLocked] = useState(false);
  const lock = useRef(false);
  const setTradeLocked = useCallback((locked: boolean) => {
    lock.current = locked;
    updateTradeLocked(locked);
  }, []);
  const setDirection = useCallback((next: TradeDirection) => {
    if (!lock.current) updateDirection(next);
  }, []);
  const [slippageBps, updateSlippage] = useState(50);
  const setSlippageBps = useCallback((value: number) => {
    if (!lock.current && Number.isInteger(value) && value >= 0 && value <= 5000)
      updateSlippage(value);
  }, []);
  const [tradeRoute, setTradeRoute] = useState<
    "curve" | "graduated" | "unknown"
  >("unknown");
  const [focusDirection, setFocusDirection] = useState<TradeDirection>();
  const clearHandoffFocus = useCallback(() => setFocusDirection(undefined), []);
  const draftState = {
    drafts,
    direction,
    setDirection,
    tradeLocked,
    setTradeLocked,
    slippageBps,
    setSlippageBps,
    tradeRoute,
    setTradeRoute,
    setDraft: (nextDirection: TradeDirection, amount: string) =>
      setDrafts((current) => ({ ...current, [nextDirection]: amount })),
    focusDirection,
    requestHandoffFocus: setFocusDirection,
    clearHandoffFocus,
  };
  return (
    <Inventory draftState={draftState} token={token}>
      {children}
    </Inventory>
  );
}

function Inventory({
  draftState,
  children,
  token,
}: {
  draftState: Omit<
    TradeWorkspaceValue,
    | "realBalances"
    | "balances"
    | "settle"
    | "position"
    | "balanceEvidence"
    | "getBalanceEvidence"
  >;
  children: ReactNode;
  token?: Token;
}) {
  const demo = useLaunchpadDemo();
  const market = useMarketDemo();
  const wallet = useWallet();
  const realBalances = useTokenBalances(token);
  const contextKey = token
    ? tokenTradeContextKey({
        token,
        account: wallet.address ?? demo.account,
        source: wallet.address ? "wallet" : demo.preview ? "demo" : "public",
        sessionKey: demo.sessionKey,
      })
    : undefined;
  const resetKey = JSON.stringify([
    contextKey,
    demo.network,
    market.generation,
  ]);
  const seedInventory = () => ({
    resetKey,
    contextKey,
    position:
      token && !wallet.address && demo.preview && demo.account
        ? (market.positions[
            personalPositionKey(
              wallet.address ?? demo.account ?? "",
              tokenChainKey(token),
            )
          ] ??
          createTokenPositionSession({
            account: wallet.address ?? demo.account,
            source: wallet.address
              ? "wallet"
              : demo.preview
                ? "demo"
                : "public",
            token,
            tokens: market.tokens,
            quantity:
              market.holderLedgers[tokenChainKey(token)]?.nodes.find(
                (row) => row.address === demo.account?.toLowerCase(),
              )?.quantity ?? "0",
          }))
        : undefined,
  });
  const [inventory, setInventory] = useState(seedInventory);
  const inventoryRef = useRef(inventory);
  const settledRef = useRef(new WeakSet<DemoTradeQuote>());
  // Reset private financial state before children render without remounting
  // the drawer/page. Wallet and network handoffs retain their nonfinancial UI.
  if (inventory.resetKey !== resetKey) setInventory(seedInventory());
  useLayoutEffect(() => {
    inventoryRef.current = inventory;
  }, [inventory]);
  const getBalanceEvidence = useCallback(() => {
    const current = inventoryRef.current;
    if (
      current.resetKey !== resetKey ||
      !current.contextKey ||
      !current.position
    )
      return;
    return {
      contextKey: current.contextKey,
      quantity: current.position.balances.token,
    };
  }, [resetKey]);
  const settle = (quote: DemoTradeQuote) => {
    const position = inventoryRef.current.position;
    if (
      token?.testnet ||
      !position ||
      inventoryRef.current.resetKey !== resetKey ||
      wallet.address ||
      !demo.preview ||
      !demo.authenticated ||
      demo.account?.toLowerCase() !== position.account.toLowerCase() ||
      demo.network !== position.chain ||
      quote.network !== position.chain ||
      demo.tradeAvailability === "migrating" ||
      (demo.tradeAvailability === "legacy" && quote.direction === "buy") ||
      settledRef.current.has(quote)
    )
      return undefined;
    try {
      const avatar =
        readProfileIdentity(quote.account, demo.preview ? "demo" : "public")
          ?.avatar ?? generateWalletAvatar(quote.account);
      return market.settlePersonal(
        quote,
        position,
        avatar,
        (_fill, nextPosition) => {
          const next = { ...inventoryRef.current, position: nextPosition };
          settledRef.current.add(quote);
          inventoryRef.current = next;
          setInventory(next);
        },
      );
    } catch {
      return undefined;
    }
  };
  return (
    <WorkspaceContext.Provider
      value={{
        ...draftState,
        realBalances: token?.testnet ? realBalances : undefined,
        balances: token?.testnet
          ? {
              payment: realBalances.payment ?? "0",
              token: realBalances.token ?? "0",
            }
          : (inventory.position?.balances ?? { payment: "0", token: "0" }),
        position: inventory.position,
        getBalanceEvidence,
        balanceEvidence:
          inventory.position && inventory.contextKey
            ? {
                contextKey: inventory.contextKey,
                quantity: inventory.position.balances.token,
              }
            : undefined,
        settle,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}
