"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ToastProvider } from "@/components/ui/toast";
import { bottomNavItems } from "@/constants/navigation";
import { CreatorRewardProvider } from "@/features/creator-reward/creator-reward-provider";
import { RewardAccountProvider } from "@/features/creator-reward/reward-session-provider";
import { LaunchpadDemoMenu } from "@/features/demo/launchpad-demo-menu";
import {
  LaunchpadDemoProvider,
  LaunchpadRealContextBoundary,
} from "@/features/demo/launchpad-demo-provider";
import { MarketDemoProvider } from "@/features/demo/market-demo-provider";
import {
  LaunchpadExecutionBoundary,
  useExecutionEnvironment,
} from "@/features/execution/launchpad-execution-boundary";
import { LaunchpadExecutionProvider } from "@/features/execution/launchpad-execution-provider";
import { TestnetMarketProvider } from "@/features/execution/testnet-market-provider";
import {
  ChainSelectionProvider,
  useChainSelection,
} from "@/features/explore/chain-selection-provider";
import { TestnetAssetsProvider } from "@/features/profile/testnet-assets-provider";
import { TestnetPortfolioProvider } from "@/features/profile/testnet-portfolio-provider";
import { WalletProvider } from "@/features/wallet/wallet-provider";
import { useIsMobile } from "@/hooks/use-mobile";
import { testnetWalletNetwork } from "@/lib/wallet/network";
import { SidebarInset, SidebarProvider } from "../ui/sidebar";
import { AppSidebar } from "./app-sidebar";
import { BottomNav } from "./bottom-nav";
import { LaunchpadSmoothScrolling } from "./launchpad-smooth-scrolling";
import { NavigationContent } from "./navigation-content";
import { NavigationLoading } from "./navigation-loading";
import SiteHeader from "./site-header";
import { ThemeProvider } from "./theme-provider";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <LaunchpadExecutionBoundary>
        <DemoAppLayout>{children}</DemoAppLayout>
      </LaunchpadExecutionBoundary>
    </ThemeProvider>
  );
}

function DemoAppLayout({ children }: { children: React.ReactNode }) {
  return (
    <WalletProvider>
      <LaunchpadDemoProvider>
        <MarketDemoProvider>
          <CreatorRewardProvider>
            <ActiveProduct>{children}</ActiveProduct>
          </CreatorRewardProvider>
        </MarketDemoProvider>
      </LaunchpadDemoProvider>
    </WalletProvider>
  );
}

function ActiveProduct({ children }: { children: React.ReactNode }) {
  const { hydrated } = useExecutionEnvironment();
  if (!hydrated)
    return (
      <SidebarProvider>
        <NavigationLoading />
      </SidebarProvider>
    );
  return (
    <ChainSelectionProvider>
      <ChainScopedProduct>{children}</ChainScopedProduct>
    </ChainSelectionProvider>
  );
}

function ChainScopedProduct({ children }: { children: React.ReactNode }) {
  const { mode } = useExecutionEnvironment();
  const { chain, hydrated } = useChainSelection();
  if (!hydrated)
    return (
      <SidebarProvider>
        <NavigationLoading />
      </SidebarProvider>
    );
  const product = (
    <RewardAccountProvider>
      <ToastProvider key={mode}>
        <LaunchpadExecutionProvider>
          <TestnetMarketProvider>
            <TestnetAssetsProvider>
              <TestnetPortfolioProvider>
                <ProductShell>{children}</ProductShell>
              </TestnetPortfolioProvider>
            </TestnetAssetsProvider>
          </TestnetMarketProvider>
        </LaunchpadExecutionProvider>
      </ToastProvider>
    </RewardAccountProvider>
  );
  return mode === "demo" ? (
    product
  ) : (
    <WalletProvider
      key={mode}
      requiredNetwork={
        mode === "testnet" ? testnetWalletNetwork(chain) : undefined
      }
      storageKey={`moonpie:launchpad:selected-wallet:${mode}:v1`}
    >
      <LaunchpadRealContextBoundary>{product}</LaunchpadRealContextBoundary>
    </WalletProvider>
  );
}

function ProductShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { mode } = useExecutionEnvironment();
  return (
    <>
      <LaunchpadSmoothScrolling />
      <SidebarProvider
        className="launchpad-shell [--text-ui-control-lg:0.8125rem] [--text-ui-control:0.8125rem] [--text-ui-tab:0.875rem]"
        data-execution-mode={mode}
      >
        <div aria-hidden="true" className="launchpad-grain" />
        <ResponsiveBar />
        <SidebarInset className="min-w-0">
          <SiteHeader />
          <NavigationContent
            className="relative isolate z-0 flex flex-1 flex-col pt-0 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0"
            key={`${mode}:${pathname}`}
          >
            {children}
          </NavigationContent>
        </SidebarInset>
      </SidebarProvider>
      <LaunchpadDemoMenu />
    </>
  );
}

export function ResponsiveBar() {
  const isMobile = useIsMobile();

  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) {
    return <NavigationLoading />;
  }

  if (isMobile) {
    return <BottomNav items={bottomNavItems} />;
  }

  return <AppSidebar />;
}
