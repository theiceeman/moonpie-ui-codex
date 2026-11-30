"use client";

import {
  Gift,
  InfoCircle,
  Rocket2,
  Star,
  Wallet,
} from "@solar-icons/react-perf/BoldDuotone";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Entrance } from "@/components/ui/entrance";
import { PageIntro } from "@/components/ui/page-intro";
import { LoadingRegion } from "@/components/ui/page-loading";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tab";
import { TabPanels } from "@/components/ui/tab-panels";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { ProfileRewardSummary } from "@/features/creator-reward/creator-reward-account";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import { TokenChainIcon } from "@/features/explore/token-chain-badge";
import RecordNotFound from "@/features/navigation/record-not-found";
import { useWallet } from "@/features/wallet/wallet-provider";
import {
  type ProfilePeriod,
  profilePerformanceDisplay,
} from "@/lib/profile-portfolio";
import { demoProfilePortfolio } from "@/lib/profile-portfolio-demo";
import { demoProfileStats } from "@/lib/profile-stats-demo";
import {
  filterTokensByChain,
  TOKEN_CHAINS,
  tokenChainKey,
  tokenChainSelectionFromQuery,
} from "@/lib/token-chains";
import { ProfileEditDialog } from "./profile-edit-dialog";
import { ProfileEmptyState } from "./profile-empty-state";
import ProfileOverview from "./profile-overview";
import { ProfileReferralDialog } from "./profile-referral-dialog";
import { ProfileBalanceChart } from "./profile-sparkline";
import { ProfileTokenTable } from "./profile-token-table";
import styles from "./profile-workspace.module.css";
import TokenHoldings from "./token-holdings";

export function ProfileWorkspace({
  address,
  initialTokens = [],
}: {
  address: string;
  initialTokens?: Token[];
}) {
  const { t: tr } = useLocale();

  const demo = useLaunchpadDemo();
  const market = useMarketDemo();
  const wallet = useWallet();
  const selection = useChainSelection();
  const params = useSearchParams();
  const chain =
    tokenChainSelectionFromQuery(params.get("chain")) ?? selection.chain;
  const chainName = chain === "all" ? "all chains" : TOKEN_CHAINS[chain].name;
  const ownAccount = demo.account?.toLowerCase() === address.toLowerCase();
  const identitySource = ownAccount
    ? wallet.address
      ? "wallet"
      : "demo"
    : "public";
  const [tab, setTab] = useState("created");
  const [period, setPeriod] = useState<ProfilePeriod>("24h");
  const [dialog, setDialog] = useState<{
    kind: "edit" | "share";
    session: string;
  }>();
  const activeDialog =
    ownAccount && dialog?.session === demo.sessionKey ? dialog.kind : undefined;
  // Public records and the connected account's private preview never share a fallback.
  const records = [
    ...new Map(
      [...initialTokens, ...market.tokens, ...demo.createdTokens].map(
        (token) => [tokenChainKey(token), token],
      ),
    ).values(),
  ];

  const createdTokens = filterTokensByChain(
    records.filter(
      (token) => token.owner.toLowerCase() === address.toLowerCase(),
    ),
    chain,
  );
  const favoriteTokens = ownAccount
    ? filterTokensByChain(
        records.filter((token) =>
          demo.favoriteKeys.includes(tokenChainKey(token)),
        ),
        chain,
      )
    : [];
  const portfolio =
    ownAccount && selection.hydrated
      ? demoProfilePortfolio({
          account: demo.account,
          source: wallet.address ? "wallet" : demo.preview ? "demo" : "public",
          chain,
          tokens: market.tokens,
        })
      : undefined;
  const performance = portfolio?.performance[period];
  const stats =
    ownAccount && selection.hydrated
      ? demoProfileStats({
          account: demo.account,
          source: identitySource,
          chain,
        })
      : undefined;
  const balance = profilePerformanceDisplay(performance, portfolio?.source);
  const balanceHistory = performance?.valuationHistory;
  const periodLabel =
    period === "1y" ? tr("1 year") : period === "30d" ? tr("1 month") : period;
  const launchHref = `/create${chain !== "all" ? `?chain=${chain}` : ""}`;
  const tabs = [
    {
      value: "created",
      label: "Created",
      count: createdTokens.length,
      icon: Rocket2,
    },
    {
      value: "holdings",
      label: "Holdings",
      count: portfolio?.holdings.length,
      icon: Wallet,
    },
    {
      value: "favorites",
      label: "Favorites",
      count: ownAccount ? favoriteTokens.length : undefined,
      icon: Star,
    },
    { value: "rewards", label: "Creator Reward", count: undefined, icon: Gift },
  ];

  if (
    !ownAccount &&
    !records.some(
      (token) => token.owner.toLowerCase() === address.toLowerCase(),
    )
  ) {
    return <RecordNotFound kind="Creator" />;
  }

  return (
    <div className={styles.workspace}>
      <Entrance>
        <PageIntro
          description={
            ownAccount
              ? tr(
                  "Manage your profile and track the tokens you create, hold and favorite.",
                )
              : tr("Discover the tokens created by this wallet.")
          }
          title={
            ownAccount
              ? tr("Your tokens, in one place.")
              : tr("Explore this creator’s collection.")
          }
        />
      </Entrance>
      <Entrance
        className={`${styles.overview} ${!ownAccount ? styles.publicOverview : ""}`}
        key={address.toLowerCase()}
      >
        <ProfileOverview
          address={address}
          chain={chain}
          createdCount={createdTokens.length}
          holdingsCount={portfolio?.holdings.length}
          onEdit={() => setDialog({ kind: "edit", session: demo.sessionKey })}
          onShare={() => setDialog({ kind: "share", session: demo.sessionKey })}
          ownAccount={ownAccount}
          source={identitySource}
          stats={stats}
          walletId={
            ownAccount
              ? wallet.address
                ? wallet.walletId
                : demo.simulatedWallet
              : undefined
          }
        />

        {ownAccount && (
          <section
            aria-label={tr("Portfolio balance")}
            className={`${styles.balanceCard} ${balanceHistory ? styles.balanceWithChart : ""}`}
          >
            <div className={styles.balanceHeading}>
              <span>{tr("Portfolio balance")}</span>
              <div className={styles.balanceControls}>
                <Select
                  disabled={!portfolio}
                  onValueChange={(value) => {
                    if (
                      value === "24h" ||
                      value === "7d" ||
                      value === "30d" ||
                      value === "1y"
                    )
                      setPeriod(value);
                  }}
                  value={period}
                >
                  <SelectTrigger
                    aria-label={tr("Portfolio balance period")}
                    className={styles.periodSelect}
                    size="sm"
                  >
                    {periodLabel}
                  </SelectTrigger>
                  <SelectPopup align="end">
                    <SelectItem value="24h">{tr("24 hours")}</SelectItem>
                    <SelectItem value="7d">{tr("7 days")}</SelectItem>
                    <SelectItem value="30d">{tr("1 month")}</SelectItem>
                    <SelectItem value="1y">{tr("1 year")}</SelectItem>
                  </SelectPopup>
                </Select>
                <Tooltip>
                  <TooltipTrigger
                    aria-label={tr("About portfolio balance")}
                    render={<button className={styles.info} type="button" />}
                  >
                    <InfoCircle aria-hidden="true" size={16} />
                  </TooltipTrigger>
                  <TooltipContent>
                    {chain === "all"
                      ? tr(
                          "The USD value of tokens held by this wallet across all chains. This is separate from your payment-token balance.",
                        )
                      : tr(
                          "The USD value of tokens held by this wallet on {chain}. This is separate from your payment-token balance.",
                          { chain: chainName },
                        )}
                  </TooltipContent>
                </Tooltip>
              </div>
            </div>
            {!selection.hydrated ? (
              <LoadingRegion label={tr("Loading portfolio balance")}>
                <Skeleton className="my-3 h-10 w-44 max-w-full rounded-xl" />
                <Skeleton className="h-4 w-36 rounded-full" />
                <Skeleton className="mt-12 h-20 rounded-2xl" />
              </LoadingRegion>
            ) : (
              <strong className={styles.balance}>
                <AnimatedNumber value={balance?.total ?? "—"} />
              </strong>
            )}
            {balance && (
              <p aria-live="polite" className={styles.totalPnl}>
                <span data-direction={balance.direction}>
                  <AnimatedNumber
                    value={`${balance.pnl}${balance.percentage ? ` (${balance.percentage})` : ""}`}
                  />
                </span>
                <span>{tr("{period} P&L", { period: periodLabel })}</span>
              </p>
            )}
            {selection.hydrated && !balance && (
              <p className={styles.balanceUnavailable}>
                {tr("Wallet holdings will appear when balances are available.")}
              </p>
            )}
            {balanceHistory && (
              <ProfileBalanceChart
                direction={balance?.direction}
                history={balanceHistory}
                period={periodLabel}
              />
            )}
          </section>
        )}
      </Entrance>
      <Entrance delay={0.08}>
        <section
          aria-label={tr("Profile tokens")}
          className={styles.collection}
        >
          <div className={styles.collectionHead}>
            <h2 className={styles.collectionTitle}>
              {ownAccount ? tr("Your collection") : tr("Token collection")}
            </h2>
            <span className={styles.chainLabel}>
              {chain !== "all" && <TokenChainIcon chain={chain} size={20} />}
              {chain === "all" ? tr("All chains") : TOKEN_CHAINS[chain].name}
            </span>
          </div>
          <Tabs onValueChange={(value) => setTab(String(value))} value={tab}>
            <TabsList
              aria-label={tr("Profile tokens")}
              className={styles.tabList}
            >
              {tabs.map(({ value, label, count, icon: Icon }) => (
                <TabsTrigger className={styles.tab} key={value} value={value}>
                  <Icon aria-hidden="true" size={16} />
                  {tr(label)}
                  {count !== undefined && (
                    <AnimatedNumber
                      className={styles.count}
                      value={String(count)}
                    />
                  )}
                </TabsTrigger>
              ))}
            </TabsList>
            <TabPanels value={tab}>
              <TabsContent keepMounted value="created">
                {createdTokens.length ? (
                  <ProfileTokenTable tokens={createdTokens} />
                ) : (
                  <ProfileEmptyState
                    chainName={chainName}
                    kind="created"
                    launchHref={launchHref}
                    ownAccount={ownAccount}
                  />
                )}
              </TabsContent>
              <TabsContent keepMounted value="holdings">
                {ownAccount && !selection.hydrated ? (
                  <LoadingRegion
                    className="space-y-3 p-5"
                    label={tr("Loading holdings")}
                  >
                    {[0, 1, 2].map((key) => (
                      <Skeleton className="h-14 rounded-xl" key={key} />
                    ))}
                  </LoadingRegion>
                ) : portfolio?.holdings.length ? (
                  <TokenHoldings
                    holdings={portfolio.holdings}
                    source={portfolio.source}
                  />
                ) : (
                  <ProfileEmptyState
                    chainName={chainName}
                    kind="holdings"
                    launchHref={launchHref}
                    ownAccount={ownAccount}
                  />
                )}
              </TabsContent>
              <TabsContent keepMounted value="favorites">
                {favoriteTokens.length ? (
                  <ProfileTokenTable tokens={favoriteTokens} />
                ) : (
                  <ProfileEmptyState
                    chainName={chainName}
                    kind="favorites"
                    launchHref={launchHref}
                    ownAccount={ownAccount}
                  />
                )}
              </TabsContent>
              <TabsContent keepMounted value="rewards">
                <ProfileRewardSummary ownAccount={ownAccount} />
              </TabsContent>
            </TabPanels>
          </Tabs>
        </section>
      </Entrance>
      {ownAccount && (
        <>
          <ProfileEditDialog
            address={address}
            key={`edit:${demo.sessionKey}`}
            onOpenChange={(open) => {
              if (!open) setDialog(undefined);
            }}
            open={activeDialog === "edit"}
            source={wallet.address ? "wallet" : "demo"}
          />

          <ProfileReferralDialog
            address={address}
            key={`share:${demo.sessionKey}`}
            onOpenChange={(open) => {
              if (!open) setDialog(undefined);
            }}
            open={activeDialog === "share"}
            source={wallet.address ? "wallet" : "demo"}
          />
        </>
      )}
    </div>
  );
}
