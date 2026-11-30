"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ToastProvider } from "@/components/ui/toast";
import { bottomNavItems } from "@/constants/navigation";
import { CreatorRewardProvider } from "@/features/creator-reward/creator-reward-provider";
import { LaunchpadDemoMenu } from "@/features/demo/launchpad-demo-menu";
import { LaunchpadDemoProvider } from "@/features/demo/launchpad-demo-provider";
import { MarketDemoProvider } from "@/features/demo/market-demo-provider";
import { ChainSelectionProvider } from "@/features/explore/chain-selection-provider";
import { WalletProvider } from "@/features/wallet/wallet-provider";
import { useIsMobile } from "@/hooks/use-mobile";
import { SidebarInset, SidebarProvider } from "../ui/sidebar";
import { AppSidebar } from "./app-sidebar";
import { BottomNav } from "./bottom-nav";
import { LaunchpadSmoothScrolling } from "./launchpad-smooth-scrolling";
import { NavigationContent } from "./navigation-content";
import { NavigationLoading } from "./navigation-loading";
import SiteHeader from "./site-header";
import { ThemeProvider } from "./theme-provider";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <ThemeProvider>
      <WalletProvider>
        <LaunchpadDemoProvider>
          <LaunchpadSmoothScrolling />
          <ToastProvider>
            <MarketDemoProvider>
              <ChainSelectionProvider>
                <CreatorRewardProvider>
                  <SidebarProvider className="launchpad-shell [--text-ui-control-lg:0.8125rem] [--text-ui-control:0.8125rem] [--text-ui-tab:0.875rem]">
                    <div aria-hidden="true" className="launchpad-grain" />
                    <ResponsiveBar />
                    <SidebarInset className="min-w-0">
                      <SiteHeader />
                      <NavigationContent
                        className="relative isolate z-0 flex flex-1 flex-col pt-0 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-0"
                        key={pathname}
                      >
                        {children}
                      </NavigationContent>
                    </SidebarInset>
                  </SidebarProvider>
                  <LaunchpadDemoMenu />
                </CreatorRewardProvider>
              </ChainSelectionProvider>
            </MarketDemoProvider>
          </ToastProvider>
        </LaunchpadDemoProvider>
      </WalletProvider>
    </ThemeProvider>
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
