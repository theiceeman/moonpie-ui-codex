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
import { useRewardAccount } from "@/features/creator-reward/reward-session-provider";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import { useTestnetMarkets } from "@/features/execution/testnet-market-provider";
import { useChainSelection } from "@/features/explore/chain-selection-provider";
import { TokenChainIcon } from "@/features/explore/token-chain-badge";
import RecordNotFound from "@/features/navigation/record-not-found";
import { useWallet } from "@/features/wallet/wallet-provider";
import { accountPortfolioDisplay } from "@/lib/account-portfolio";
import {
  type ProfilePeriod,
  profilePerformanceDisplay,
} from "@/lib/profile-portfolio";
import { demoProfilePortfolio } from "@/lib/profile-portfolio-demo";
import { demoProfileStats } from "@/lib/profile-stats-demo";
import { profileTabFromQuery, profileTabSearch } from "@/lib/profile-tabs";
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
import {
  TestnetPortfolioProvider,
  useOptionalTestnetPortfolio,
} from "./testnet-portfolio-provider";
import { testnetProfileCollections } from "./testnet-profile-data";
import TokenHoldings from "./token-holdings";

export function ProfileWorkspace({
  address,
  initialTokens = [],
}: {
  address: string;
  initialTokens?: Token[];
}) {
  const mode = useExecutionMode();
  const portfolio = useOptionalTestnetPortfolio();
  const wallet = useWallet();
  const workspace = (
    <ProfileWorkspaceSession address={address} initialTokens={initialTokens} />
  );
  return mode === "testnet" &&
    wallet.address?.toLowerCase() === address.toLowerCase() &&
    portfolio?.account !== address.toLowerCase() ? (
    <TestnetPortfolioProvider address={address}>
      {workspace}
    </TestnetPortfolioProvider>
  ) : (
    workspace
  );
}

/** The environment supplies records and execution authority to the same designed workspace. */
function ProfileWorkspaceSession({
  address,
  initialTokens,
}: {
  address: string;
  initialTokens: Token[];
}) {
  const { t: tr } = useLocale();

  const demo = useLaunchpadDemo();
  const market = useMarketDemo();
  const wallet = useWallet();
  const mode = useExecutionMode();
  const realMarkets = useTestnetMarkets();
  const livePortfolio = useOptionalTestnetPortfolio();
  const reward = useRewardAccount();
  const isDemo = mode === "demo";
  const selection = useChainSelection();
  const params = useSearchParams();
  const chain =
    tokenChainSelectionFromQuery(params.get("chain")) ?? selection.chain;
  const chainName = chain === "all" ? "all chains" : TOKEN_CHAINS[chain].name;
  const ownAccount =
    (isDemo ? demo.account : wallet.address)?.toLowerCase() ===
    address.toLowerCase();
  const identitySource = ownAccount
    ? wallet.address
      ? "wallet"
      : isDemo
        ? "demo"
        : "wallet"
    : "public";
  const tab = profileTabFromQuery(params.get("tab"));
  const [period, setPeriod] = useState<ProfilePeriod>("24h");
  const [dialog, setDialog] = useState<{
    kind: "edit" | "share";
    session: string;
  }>();
  const sessionKey = `${mode}:${demo.sessionKey}:${wallet.walletId}:${wallet.address?.toLowerCase()}:${wallet.chainId}:${chain}`;
  const activeDialog =
    ownAccount && dialog?.session === sessionKey ? dialog.kind : undefined;
  // Public records and the connected account's private preview never share a fallback.
  const records = [
    ...new Map(
      (isDemo
        ? [...initialTokens, ...market.tokens, ...demo.createdTokens]
        : realMarkets.tokens
      ).map((token) => [tokenChainKey(token), token]),
    ).values(),
  ];
  const realCollections = testnetProfileCollections({
    mode,
    tokens: realMarkets.tokens,
    feeds: realMarkets.feeds,
    chain,
    address,
    favoriteKeys: ownAccount ? demo.favoriteKeys : [],
  });
  const recordsPending = !isDemo && realCollections.pending;
  const recordsUnavailable = !isDemo && realCollections.unavailable;
  const createdUnknown = !isDemo && realCollections.createdUnknown;
  const liveSnapshot =
    mode === "testnet" &&
    ownAccount &&
    livePortfolio?.account === address.toLowerCase() &&
    livePortfolio.chain === chain
      ? livePortfolio.snapshot
      : undefined;
  const observedHoldings = liveSnapshot?.holdings ?? [];
  const observedHistory = liveSnapshot ? livePortfolio?.history : undefined;
  const holdingsPending =
    ownAccount &&
    (!selection.hydrated ||
      (mode === "testnet" &&
        (!livePortfolio ||
          livePortfolio.status === "idle" ||
          livePortfolio.status === "loading")));
  const historyPending =
    mode === "testnet" &&
    ownAccount &&
    (holdingsPending || Boolean(livePortfolio?.historyPending));
  const performancePending = historyPending && period === "24h";
  const referralsPending =
    mode === "testnet" &&
    ownAccount &&
    reward?.authenticated &&
    reward.loadState === "loading" &&
    !reward.snapshot;
  const balancePending =
    !selection.hydrated || (!isDemo && holdingsPending && !liveSnapshot);
  const pagePending =
    mode === "testnet" &&
    (wallet.restoring ||
      recordsPending ||
      holdingsPending ||
      historyPending ||
      referralsPending);

  const createdTokens = isDemo
    ? filterTokensByChain(
        records.filter(
          (token) => token.owner.toLowerCase() === address.toLowerCase(),
        ),
        chain,
      )
    : realCollections.createdTokens;
  const favoriteTokens = !isDemo
    ? realCollections.favoriteTokens
    : ownAccount
      ? filterTokensByChain(
          records.filter((token) =>
            demo.favoriteKeys.includes(tokenChainKey(token)),
          ),
          chain,
        )
      : [];
  const portfolio =
    isDemo && ownAccount && selection.hydrated
      ? demoProfilePortfolio({
          account: demo.account,
          source: wallet.address ? "wallet" : demo.preview ? "demo" : "public",
          chain,
          tokens: market.tokens,
        })
      : undefined;
  const performance = portfolio?.performance[period];
  const stats =
    isDemo && ownAccount && selection.hydrated
      ? demoProfileStats({
          account: demo.account,
          source: identitySource,
          chain,
        })
      : mode === "testnet" && ownAccount
        ? {
            source: "live" as const,
            chain,
            tradedVolume24hUsd: observedHistory?.volumeUsd,
            referredUsers:
              reward?.snapshot?.account.account.toLowerCase() ===
              address.toLowerCase()
                ? reward.snapshot.account.totalReferrals
                : undefined,
          }
        : undefined;
  const partialValue = !liveSnapshot?.complete
    ? liveSnapshot?.observedValueUsd
    : undefined;
  const balanceLabel = tr(
    partialValue !== undefined
      ? "Verified holdings value"
      : "Portfolio balance",
  );
  const actualPerformance =
    period === "24h" ? observedHistory?.portfolio : undefined;
  const liveBalance = liveSnapshot?.portfolio;
  const balance = isDemo
    ? profilePerformanceDisplay(performance, portfolio?.source)
    : accountPortfolioDisplay(
        liveBalance?.source === "live"
          ? { ...liveBalance, performance24h: actualPerformance }
          : partialValue !== undefined
            ? { source: "live", totalUsd: partialValue }
            : undefined,
      );
  const holdingsCount = isDemo
    ? portfolio?.holdings.length
    : liveSnapshot?.holdingsComplete
      ? observedHoldings.length
      : undefined;
  const balanceHistory =
    performance?.valuationHistory ??
    (actualPerformance && liveBalance
      ? [
          { step: 0, valueUsd: actualPerformance.previousUsd },
          { step: 1, valueUsd: actualPerformance.currentUsd },
        ]
      : undefined);
  const periodLabel =
    period === "1y" ? tr("1 year") : period === "30d" ? tr("1 month") : period;
  const launchHref = `/create${chain !== "all" ? `?chain=${chain}` : ""}`;
  const tabs = [
    {
      value: "created",
      label: "Created",
      count: createdUnknown ? undefined : createdTokens.length,
      icon: Rocket2,
    },
    {
      value: "holdings",
      label: "Holdings",
      count: holdingsCount,
      icon: Wallet,
    },
    {
      value: "wishlist",
      label: "Wishlist",
      count:
        ownAccount && !recordsPending && !recordsUnavailable
          ? favoriteTokens.length
          : undefined,
      icon: Star,
    },
    { value: "rewards", label: "Creator Reward", count: undefined, icon: Gift },
  ];

  if (
    isDemo &&
    !ownAccount &&
    !records.some(
      (token) => token.owner.toLowerCase() === address.toLowerCase(),
    )
  ) {
    return <RecordNotFound kind="Creator" />;
  }

  return (
    <div
      className={styles.workspace}
      data-navigation-pending={pagePending || undefined}
    >
      <Entrance>
        <PageIntro
          description={
            ownAccount
              ? tr(
                  "Manage your profile and track the tokens you create, hold and save to your wishlist.",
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
          createdCount={createdUnknown ? undefined : createdTokens.length}
          createdPending={recordsPending && !createdTokens.length}
          holdingsCount={holdingsCount}
          holdingsPending={holdingsPending && !liveSnapshot}
          onEdit={() => setDialog({ kind: "edit", session: sessionKey })}
          onShare={() => setDialog({ kind: "share", session: sessionKey })}
          ownAccount={ownAccount}
          referralsPending={referralsPending}
          source={identitySource}
          stats={stats}
          testnet={mode === "testnet"}
          volumePending={historyPending}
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
            aria-label={balanceLabel}
            className={`${styles.balanceCard} ${balanceHistory || !isDemo ? styles.balanceWithChart : ""}`}
          >
            <div className={styles.balanceHeading}>
              <span>{balanceLabel}</span>
              <div className={styles.balanceControls}>
                <Select
                  disabled={isDemo && !portfolio}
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
                    {partialValue !== undefined
                      ? tr("Some balances could not be verified.")
                      : chain === "all"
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
            {balancePending ? (
              <LoadingRegion label="Loading portfolio balance">
                <Skeleton className="my-3 h-10 w-44 max-w-full rounded-xl" />
              </LoadingRegion>
            ) : (
              <strong className={styles.balance}>
                <AnimatedNumber value={balance?.total ?? "—"} />
              </strong>
            )}
            {performancePending ? (
              <LoadingRegion
                className={styles.totalPnl}
                label="Loading portfolio balance"
              >
                <Skeleton className="h-4 w-20 rounded-full" />
                <span>{tr("{period} P&L", { period: periodLabel })}</span>
              </LoadingRegion>
            ) : (
              (balance || !isDemo) && (
                <p aria-live="polite" className={styles.totalPnl}>
                  <span
                    data-direction={balance?.direction}
                    data-flat={
                      (balance?.direction === "neutral" &&
                        balance.percentage !== undefined) ||
                      undefined
                    }
                  >
                    <AnimatedNumber
                      value={
                        balance?.direction === "neutral" &&
                        balance.percentage !== undefined
                          ? "0%"
                          : balance?.pnl !== undefined
                            ? `${balance.pnl}${balance.percentage ? ` (${balance.percentage})` : ""}`
                            : "—"
                      }
                    />
                  </span>
                  <span>{tr("{period} P&L", { period: periodLabel })}</span>
                </p>
              )
            )}
            {selection.hydrated && !balance && !holdingsPending && (
              <p className={styles.balanceUnavailable}>
                {tr("Wallet holdings will appear when balances are available.")}
              </p>
            )}
            {performancePending ? (
              <LoadingRegion
                className={styles.balanceChart}
                label="Loading chart"
              >
                <Skeleton className="h-16 rounded-2xl" />
              </LoadingRegion>
            ) : (
              (balanceHistory || !isDemo) && (
                <ProfileBalanceChart
                  direction={balance?.direction}
                  history={balanceHistory ?? []}
                  period={periodLabel}
                />
              )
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
          <Tabs
            onValueChange={(value) => {
              const next = profileTabFromQuery(String(value));
              window.history.replaceState(
                null,
                "",
                `${window.location.pathname}${profileTabSearch(window.location.search, next)}${window.location.hash}`,
              );
            }}
            value={tab}
          >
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
                {recordsPending && !createdTokens.length ? (
                  <CollectionLoading label={tr("Loading tokens")} />
                ) : createdTokens.length ? (
                  <ProfileTokenTable tokens={createdTokens} />
                ) : (
                  <ProfileEmptyState
                    chainName={chainName}
                    kind="created"
                    launchHref={launchHref}
                    onRetry={
                      mode === "testnet" ? realMarkets.refresh : undefined
                    }
                    ownAccount={ownAccount}
                    unavailable={createdUnknown}
                  />
                )}
                {createdTokens.length > 0 && createdUnknown && (
                  <p className={styles.balanceUnavailable}>
                    {tr(
                      recordsPending
                        ? "Loading tokens"
                        : "Token data is unavailable",
                    )}
                  </p>
                )}
              </TabsContent>
              <TabsContent keepMounted value="holdings">
                {holdingsPending && !observedHoldings.length ? (
                  <LoadingRegion
                    className="space-y-3 p-5"
                    label={tr("Loading holdings")}
                  >
                    {[0, 1, 2].map((key) => (
                      <Skeleton className="h-14 rounded-xl" key={key} />
                    ))}
                  </LoadingRegion>
                ) : ownAccount && observedHoldings.length ? (
                  <TokenHoldings
                    historyPending={historyPending}
                    listed={observedHoldings}
                    performance={observedHistory?.holdings}
                    source="live"
                  />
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
                    unavailable={
                      ownAccount && !isDemo && !liveSnapshot?.complete
                    }
                  />
                )}
                {ownAccount && !isDemo && livePortfolio?.message && (
                  <div className="p-5">
                    <output className={styles.balanceUnavailable}>
                      {tr(livePortfolio.message)}
                    </output>
                  </div>
                )}
              </TabsContent>
              <TabsContent keepMounted value="wishlist">
                {ownAccount && recordsPending && !favoriteTokens.length ? (
                  <CollectionLoading label={tr("Loading tokens")} />
                ) : favoriteTokens.length ? (
                  <ProfileTokenTable tokens={favoriteTokens} />
                ) : (
                  <ProfileEmptyState
                    chainName={chainName}
                    kind="favorites"
                    launchHref={launchHref}
                    onRetry={
                      mode === "testnet" ? realMarkets.refresh : undefined
                    }
                    ownAccount={ownAccount}
                    unavailable={ownAccount && recordsUnavailable}
                  />
                )}
                {favoriteTokens.length > 0 && recordsUnavailable && (
                  <p className={styles.balanceUnavailable}>
                    {tr("Token data is unavailable")}
                  </p>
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
            key={`edit:${sessionKey}`}
            onOpenChange={(open) => {
              if (!open) setDialog(undefined);
            }}
            open={activeDialog === "edit"}
            source={identitySource === "demo" ? "demo" : "wallet"}
            testnet={mode === "testnet"}
          />

          <ProfileReferralDialog
            address={address}
            key={`share:${sessionKey}`}
            onOpenChange={(open) => {
              if (!open) setDialog(undefined);
            }}
            open={activeDialog === "share"}
            source={identitySource === "demo" ? "demo" : "wallet"}
          />
        </>
      )}
    </div>
  );
}

function CollectionLoading({ label }: { label: string }) {
  return (
    <LoadingRegion className="space-y-3 p-5" label={label}>
      {[0, 1, 2].map((key) => (
        <Skeleton className="h-14 rounded-xl" key={key} />
      ))}
    </LoadingRegion>
  );
}
