"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";
import Link from "@/components/layout/navigation-link";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingRegion } from "@/components/ui/page-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { LaunchpadWalletControl } from "@/features/demo/launchpad-wallet-control";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useTestnetMarkets } from "@/features/execution/testnet-market-provider";
import { tokenRouteChain } from "@/features/explore/chain-selection-storage";
import { getTokenChain } from "@/lib/token-chains";
import { resolveTokenRoute } from "@/lib/token-contract-identity";
import { cn } from "@/lib/utils";
import Icon from "@/public/icons";
import HeaderChainPicker from "./header-chain-picker";
import LaunchpadAnnouncement from "./launchpad-announcement";
import LiveTradeActivity from "./live-trade-activity";
import { useLocale } from "./locale-provider";
import styles from "./site-header.module.css";
import SiteSettings from "./site-settings";
import TokenSearch from "./token-search";

export default function SiteHeader() {
  const { t } = useLocale();
  const pathname = usePathname();
  const isCreate = pathname === "/create";
  const isProfile = pathname.startsWith("/profile/");
  const isToken = pathname.startsWith("/token/");
  const isReward = pathname === "/reward";
  const { tokens } = useMarketDemo();
  const { createdTokens } = useLaunchpadDemo();
  const mode = useExecutionMode();
  const real = useTestnetMarkets();
  const records =
    mode === "testnet"
      ? real.tokens
      : mode === "demo"
        ? [...createdTokens, ...tokens]
        : [];
  const tokenId = isToken ? pathname.split("/")[2] : undefined;
  const token = tokenId ? resolveTokenRoute(records, tokenId) : undefined;
  const hasPageTitle = isCreate || isProfile || isToken || isReward;
  return (
    <header className="sticky top-0 z-20 min-w-0 border-border border-b bg-background/95 backdrop-blur-xl">
      <LaunchpadAnnouncement />
      <div className={cn(styles.row, hasPageTitle && styles.createRow)}>
        {hasPageTitle ? (
          <PageHeader
            backHref={isReward || isProfile ? undefined : "/"}
            backLabel={t("Back to launchpad")}
            className={cn(styles.createTitle, isToken && styles.tokenTitle)}
            title={
              token ? (
                <span className={styles.tokenTitleText}>
                  <span>{token.name}</span>
                  <span>({token.symbol})</span>
                </span>
              ) : (
                t(
                  isReward
                    ? "Creator Reward"
                    : isProfile
                      ? "Profile"
                      : isToken
                        ? "Token"
                        : "Launch a token",
                )
              )
            }
          />
        ) : (
          <Link
            aria-label={t("MoonPie home")}
            className="shrink-0 max-[360px]:hidden lg:hidden"
            href="/"
          >
            <Icon.MoonPieIcon className="size-6 sm:hidden" />
            <img
              alt="MoonPie"
              className="hidden h-6 w-auto sm:block"
              src="/assets/logo/logo.svg"
            />
          </Link>
        )}
        {pathname === "/" && (
          <h1 className="sr-only shrink-0 whitespace-nowrap font-semibold text-base text-card-foreground sm:not-sr-only">
            {t("Explore tokens")}
          </h1>
        )}
        <div className={styles.search}>
          <Suspense fallback={<Skeleton className="h-9 w-full rounded-full" />}>
            <TokenSearch />
          </Suspense>
        </div>
        <div className={styles.actions}>
          <Suspense
            fallback={<Skeleton className="h-9 w-9 rounded-full lg:w-14" />}
          >
            <HeaderChainPicker
              supportedOnly={isCreate}
              tokenChain={
                isReward
                  ? "assetchain"
                  : (tokenRouteChain(pathname) ??
                    (token && getTokenChain(token)))
              }
            />
          </Suspense>
          <Suspense
            fallback={<Skeleton className="h-10 w-9 rounded-full lg:w-14" />}
          >
            <LaunchpadWalletControl
              buttonClassName="h-10 shrink-0 px-3 text-[13px]"
              compactOnMobile
              disconnectedLabel={t("Connect your wallet")}
            />
          </Suspense>
          <SiteSettings />
        </div>
      </div>
      {!isCreate && !isProfile && !isReward && (
        <Suspense
          fallback={
            <LoadingRegion
              className="flex h-10 items-center gap-7 overflow-hidden border-border border-t px-6"
              label={t("Loading recent activity")}
            >
              {[0, 1, 2].map((key) => (
                <Skeleton
                  className="h-3 w-48 shrink-0 rounded-full"
                  key={key}
                />
              ))}
            </LoadingRegion>
          }
        >
          <LiveTradeActivity />
        </Suspense>
      )}
    </header>
  );
}
