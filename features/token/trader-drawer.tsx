"use client";

import { type RefObject, useId, useRef, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import { useSidebar } from "@/components/ui/sidebar";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import WalletControl from "@/features/wallet/wallet-control";
import { useWallet } from "@/features/wallet/wallet-provider";
import {
  tokenTradeBarPolicy,
  tokenTradeContextKey,
} from "@/lib/token-trade-bar";
import type { TradeDirection } from "@/lib/trade-demo";
import styles from "./token-detail.module.css";
import TradeContainer, { TradeSettings } from "./trade-container";
import { TradeWorkspaceProvider, useTradeWorkspace } from "./trade-workspace";

export default function TraderDrawer({ token }: { token: Token }) {
  const workspace = useTradeWorkspace();
  const wallet = useWallet();
  const demo = useLaunchpadDemo();
  const { state } = useSidebar();
  if (!workspace)
    return (
      <TradeWorkspaceProvider token={token}>
        <TraderDrawer token={token} />
      </TradeWorkspaceProvider>
    );

  const context = {
    token,
    account: wallet.address ?? (demo.preview ? demo.account : undefined),
    source: wallet.address
      ? ("wallet" as const)
      : demo.preview
        ? ("demo" as const)
        : ("public" as const),
    sessionKey: demo.sessionKey,
  };
  const policy = tokenTradeBarPolicy(context, workspace.balanceEvidence);
  return (
    <TradeDrawerSession
      canSell={
        token.testnet
          ? Boolean(
              workspace.realBalances?.token &&
                Number(workspace.realBalances.token) > 0,
            )
          : policy.canSell
      }
      collapsed={state === "collapsed"}
      connected={policy.connected}
      key={tokenTradeContextKey(context)}
      token={token}
    />
  );
}

function TradeDrawerSession({
  token,
  connected,
  canSell,
  collapsed,
}: {
  token: Token;
  connected: boolean;
  canSell: boolean;
  collapsed: boolean;
}) {
  const { t: tr } = useLocale();

  const workspace = useTradeWorkspace();
  const [open, setOpen] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const buyRef = useRef<HTMLButtonElement>(null);
  const sellRef = useRef<HTMLButtonElement>(null);
  const lastTrigger = useRef<RefObject<HTMLButtonElement | null>>(buyRef);
  const contentId = useId();
  const launcherClass = `${styles.tradeLauncher} fixed right-0 z-10 flex items-center justify-center gap-2 bg-background/90 px-4 py-2 backdrop-blur-xl`;
  const choose = (direction: TradeDirection) => {
    if (!workspace || (direction === "sell" && !canSell)) return;
    workspace.setDirection(direction);
    workspace.clearHandoffFocus();
    lastTrigger.current = direction === "buy" ? buyRef : sellRef;
    setOpen(true);
  };
  if (!connected)
    return (
      <div
        className={launcherClass}
        data-sidebar-collapsed={collapsed || undefined}
      >
        <WalletControl
          buttonClassName="h-12.25 w-full"
          disconnectedLabel={tr("Connect to trade")}
        />
      </div>
    );

  return (
    <Drawer autoFocus onOpenChange={setOpen} open={open}>
      <div
        className={launcherClass}
        data-sidebar-collapsed={collapsed || undefined}
      >
        <Button
          aria-controls={contentId}
          aria-expanded={open && workspace?.direction === "buy"}
          aria-haspopup="dialog"
          className="h-auto min-h-12.25 min-w-0 flex-1 whitespace-normal px-3 py-2 leading-tight"
          onClick={() => choose("buy")}
          ref={buyRef}
          variant="buy"
        >
          <span className="min-w-0 break-all">
            {tr("Buy ")}
            {token.symbol}
          </span>
        </Button>
        {canSell && (
          <Button
            aria-controls={contentId}
            aria-expanded={open && workspace?.direction === "sell"}
            aria-haspopup="dialog"
            className="h-auto min-h-12.25 min-w-0 flex-1 whitespace-normal px-3 py-2 leading-tight"
            onClick={() => choose("sell")}
            ref={sellRef}
            variant="sell"
          >
            <span className="min-w-0 break-all">
              {tr("Sell ")}
              {token.symbol}
            </span>
          </Button>
        )}
      </div>
      <DrawerContent
        className="gap-3 overflow-hidden pb-[max(24px,env(safe-area-inset-bottom))]"
        id={contentId}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          const target = lastTrigger.current.current ?? buyRef.current;
          if (target?.isConnected) target.focus();
        }}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus();
        }}
      >
        <DrawerHeader className="relative px-6 pr-16 text-left">
          <div className="flex items-center justify-between gap-2">
            <DrawerTitle
              className="min-w-0 break-words font-bold text-2xl text-popover-foreground outline-none"
              ref={titleRef}
              tabIndex={-1}
            >
              {tr("Trade ")}
              {token.symbol}
            </DrawerTitle>
            <TradeSettings token={token} />
          </div>
          <DrawerDescription className="sr-only">
            {tr("Buy or sell ")}
            {token.symbol}.
          </DrawerDescription>
          <DrawerClose asChild>
            <OverlayCloseButton
              aria-label={tr("Close trade")}
              className="absolute top-2 right-4"
            />
          </DrawerClose>
        </DrawerHeader>
        <div className="min-h-0 overflow-y-auto px-2.5" data-trade-sheet-scroll>
          {open ? <TradeContainer inSheet token={token} /> : null}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
