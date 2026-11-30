"use client";

import { type ComponentProps, useRef } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import type { Button } from "@/components/ui/button";
import { Button as DisabledButton } from "@/components/ui/button";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import { ConnectedAccountControl } from "@/features/wallet/connected-account-control";
import WalletControl from "@/features/wallet/wallet-control";
import { useWallet } from "@/features/wallet/wallet-provider";
import { demoProfilePortfolio } from "@/lib/profile-portfolio-demo";
import { useLaunchpadDemo } from "./launchpad-demo-provider";
import { useMarketDemo } from "./market-demo-provider";

export function LaunchpadWalletControl({
  disconnectedLabel = "Connect Wallet",
  buttonClassName,
  buttonSize = "sm",
  hideDisconnected = false,
  compactOnMobile = false,
}: {
  disconnectedLabel?: string;
  buttonClassName?: string;
  buttonSize?: ComponentProps<typeof Button>["size"];
  hideDisconnected?: boolean;
  compactOnMobile?: boolean;
}) {
  const wallet = useWallet();
  const executionMode = useExecutionMode();
  const { t: tr } = useLocale();
  const demo = useLaunchpadDemo();
  const market = useMarketDemo();
  const selection = useChainSelection();
  const chain = selection.chain;
  const triggerRef = useRef<HTMLButtonElement>(null);
  if (executionMode === "mainnet")
    return (
      <DisabledButton className={buttonClassName} disabled size={buttonSize}>
        {tr("Mainnet is not enabled")}
      </DisabledButton>
    );
  if (hideDisconnected && !wallet.address && (!demo.preview || !demo.account))
    return null;
  if (wallet.address || !demo.preview || !demo.account)
    return (
      <WalletControl
        buttonClassName={buttonClassName}
        buttonSize={buttonSize}
        compactOnMobile={compactOnMobile}
        controlRef={triggerRef}
        disconnectedLabel={disconnectedLabel}
      />
    );

  return (
    <ConnectedAccountControl
      address={demo.account}
      buttonClassName={buttonClassName}
      buttonSize={buttonSize}
      compactOnMobile={compactOnMobile}
      onDisconnect={demo.disconnectDemo}
      portfolio={
        selection.hydrated
          ? demoProfilePortfolio({
              account: demo.account,
              source: "demo",
              chain,
              tokens: market.tokens,
            })?.snapshot
          : undefined
      }
      source="demo"
      triggerRef={triggerRef}
      walletId={demo.simulatedWallet}
    />
  );
}
