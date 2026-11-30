"use client";

import {
  AltArrowLeft,
  AltArrowRight,
  ArrowRightUp,
  Magnifer,
  Ranking,
  UsersGroupRounded,
  Wallet,
} from "@solar-icons/react-perf/BoldDuotone";
import { useState } from "react";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LoadingRegion } from "@/components/ui/page-loading";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tab";
import { TabPanels } from "@/components/ui/tab-panels";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  formatRewardAmount,
  type LeaderboardRow,
  type RewardClaimHistory,
} from "@/lib/creator-reward";
import { generateWalletAvatar } from "@/lib/generate-avatar";
import { rewardClaimTransaction } from "@/lib/reward-claim-transaction";
import styles from "./creator-reward.module.css";
import { useCreatorReward } from "./creator-reward-provider";

export function RewardPerson({
  wallet,
  name,
  href,
}: {
  wallet: string;
  name: string;
  href: string;
}) {
  return (
    <Link className={styles.person} href={href}>
      <ImageComponent
        alt=""
        className={styles.avatar}
        height={32}
        src={generateWalletAvatar(wallet)}
        width={32}
      />

      <span>
        <strong>{name}</strong>
        <small>
          {wallet.slice(0, 6)}…{wallet.slice(-4)}
        </small>
      </span>
    </Link>
  );
}

export function RewardEmpty({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const { t: tr } = useLocale();

  return (
    <div className={styles.empty}>
      <span className={styles.inviteIcon}>
        <UsersGroupRounded aria-hidden="true" size={28} />
      </span>
      <h3>{tr(title)}</h3>
      <p>{tr(description)}</p>
    </div>
  );
}

export function CreatorRewardTables({
  tab,
  onTabChange,
}: {
  tab: string;
  onTabChange: (tab: string) => void;
}) {
  const { t: tr, locale } = useLocale();

  const rewards = useCreatorReward();
  const privateData = rewards.privateSnapshot;
  const referralsUnavailable =
    rewards.loadState === "unavailable" ||
    (rewards.loadState === "error" && !privateData) ||
    privateData?.referralsState === "error";
  const claimsUnavailable =
    rewards.loadState === "unavailable" ||
    (rewards.loadState === "error" && !privateData) ||
    privateData?.claimsState === "error";
  const publicState = rewards.publicLoadState ?? rewards.loadState;
  const unavailable =
    (publicState === "unavailable" || publicState === "error") &&
    !rewards.leaderboard.length;
  const pending = publicState === "loading";
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const search = query.trim().toLowerCase();
  const filtered = rewards.leaderboard.filter(
    (row) =>
      !search ||
      row.wallet.toLowerCase().includes(search) ||
      row.name.toLowerCase().includes(search),
  );
  const pageSize = 15;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const rows = filtered.slice(
    currentPage * pageSize,
    (currentPage + 1) * pageSize,
  );
  const data = rewards.accountData;
  return (
    <section
      aria-labelledby="community-title"
      className={`${styles.panel} ${styles.community}`}
      id="leaderboard"
    >
      <header className={styles.communityHeading}>
        <div>
          <h2 id="community-title">{tr("Community activity")}</h2>
          <p className={styles.small}>
            {tr(
              rewards.publicScope
                ? "Programme-wide referral activity from the testnet reward service."
                : "All-time referral activity, in one view.",
            )}
          </p>
        </div>
        <span className={styles.tag}>{tr("All-time")}</span>
      </header>
      <Tabs onValueChange={(value) => onTabChange(String(value))} value={tab}>
        <TabsList
          aria-label={tr("Creator Reward activity")}
          className={styles.tabs}
        >
          <TabsTrigger aria-label={tr("Leaderboard")} value="leaderboard">
            <Ranking aria-hidden="true" size={16} />
            {tr("Leaderboard")}
          </TabsTrigger>
          <TabsTrigger aria-label={tr("Your referrals")} value="referrals">
            <UsersGroupRounded aria-hidden="true" size={16} />
            {tr("Your referrals")}
          </TabsTrigger>
          <TabsTrigger aria-label={tr("Claim history")} value="claims">
            <Wallet aria-hidden="true" size={16} />
            {tr("Claim history")}
          </TabsTrigger>
        </TabsList>
        <TabPanels value={tab}>
          <TabsContent value="leaderboard">
            <div className={styles.tableToolbar}>
              <p className={styles.small}>
                {unavailable || pending ? "—" : filtered.length}{" "}
                {!unavailable && filtered.length === 1
                  ? tr("member")
                  : tr("members")}
              </p>
              <div className={styles.search}>
                <Magnifer aria-hidden="true" size={17} />
                <Input
                  aria-label={tr("Search leaderboard by wallet or name")}
                  disabled={unavailable || pending}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(0);
                  }}
                  placeholder={tr("Wallet or name")}
                  type="search"
                  value={query}
                />
              </div>
            </div>
            {unavailable || pending ? (
              <RewardUnavailableTable kind="leaderboard" pending={pending} />
            ) : rows.length ? (
              <LeaderboardTable rows={rows} />
            ) : (
              <RewardEmpty
                description={
                  search
                    ? tr("Try another wallet address or name.")
                    : tr(
                        "Community rankings will appear as referral activity arrives.",
                      )
                }
                title={
                  search
                    ? tr("No matching members")
                    : tr("The leaderboard is open")
                }
              />
            )}
            {rewards.publicLoadState === "error" ||
            rewards.publicComplete === false ||
            (rewards.publicOmitted ?? 0) > 0 ? (
              <output className={styles.small}>
                {tr("Some community rankings could not be verified.")}{" "}
                <Button onClick={rewards.refresh} size="sm" variant="ghost">
                  {tr("Try again")}
                </Button>
              </output>
            ) : null}
            {(!!filtered.length || unavailable) && (
              <nav
                aria-label={tr("Leaderboard pagination")}
                className={styles.pagination}
              >
                <span>
                  {unavailable
                    ? "—"
                    : `${currentPage * pageSize + 1}–${Math.min((currentPage + 1) * pageSize, filtered.length)}`}
                  {tr(" of")} {unavailable ? "—" : filtered.length}
                </span>
                <div>
                  <Button
                    aria-label={tr("Previous leaderboard page")}
                    disabled={unavailable || currentPage === 0}
                    onClick={() => setPage(currentPage - 1)}
                    size="icon"
                    variant="ghost"
                  >
                    <AltArrowLeft aria-hidden="true" size={18} />
                  </Button>
                  <span>
                    {tr("Page ")}
                    {currentPage + 1}
                    {tr(" of ")}
                    {unavailable ? "—" : pages}
                  </span>
                  <Button
                    aria-label={tr("Next leaderboard page")}
                    disabled={unavailable || currentPage + 1 >= pages}
                    onClick={() => setPage(currentPage + 1)}
                    size="icon"
                    variant="ghost"
                  >
                    <AltArrowRight aria-hidden="true" size={18} />
                  </Button>
                </div>
              </nav>
            )}
          </TabsContent>
          <TabsContent value="referrals">
            {referralsUnavailable ||
            (rewards.loadState === "loading" && !data) ? (
              <RewardUnavailableTable
                kind="referrals"
                pending={rewards.loadState === "loading"}
              />
            ) : !data ? (
              <RewardEmpty
                description={
                  rewards.account
                    ? tr(
                        "Your private referral details will appear when the reward service is available.",
                      )
                    : tr(
                        "Connect and verify your wallet to view your referrals.",
                      )
                }
                title={
                  rewards.account
                    ? tr("Referral details unavailable")
                    : tr("Your crew starts here")
                }
              />
            ) : !data.referrals.length ? (
              <RewardEmpty
                description={tr(
                  "Share your referral link. Your referred members and their activity will appear here.",
                )}
                title={tr("Make your first introduction")}
              />
            ) : (
              <table className={styles.dataTable} data-kind="referrals">
                <caption className="sr-only">
                  {tr(
                    rewards.source === "demo"
                      ? "Your sample referrals and revenue in xRWA"
                      : "Your referrals and revenue",
                  )}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{tr("Referred member")}</th>
                    <th scope="col">{tr("Trading volume")}</th>
                    <th scope="col">{tr("Tier")}</th>
                    <th scope="col">{tr("Your fee share")}</th>
                    <th scope="col">{tr("Revenue")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.referrals.map((row) => (
                    <tr key={row.userId}>
                      <td>
                        <RewardPerson
                          href={row.profileHref}
                          name={row.name}
                          wallet={row.wallet}
                        />

                        <span
                          className={styles.validity}
                          data-valid={row.isValid || undefined}
                        >
                          {row.isValid
                            ? tr("Valid referral")
                            : tr("Not yet valid")}
                        </span>
                      </td>
                      <td data-label="Trading volume">
                        {formatRewardAmount(row.allTimeTradingVolume)}{" "}
                        <small>{tr(rewards.unit)}</small>
                      </td>
                      <td data-label="Tier">
                        <span className={styles.tier}>
                          {row.tier?.name ?? "—"}
                        </span>
                      </td>
                      <td data-label="Your fee share">
                        {row.tier
                          ? `${row.tier.percentage_for_referrer}%`
                          : "—"}
                      </td>
                      <td data-label="Revenue">
                        {formatRewardAmount(row.totalRevenueEarnedForReferrer)}{" "}
                        <small>{tr(rewards.unit)}</small>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </TabsContent>
          <TabsContent value="claims">
            {claimsUnavailable || (rewards.loadState === "loading" && !data) ? (
              <RewardUnavailableTable
                kind="claims"
                pending={rewards.loadState === "loading"}
              />
            ) : !data ? (
              <RewardEmpty
                description={
                  rewards.account
                    ? tr(
                        "Your claim history will appear when the reward service is available.",
                      )
                    : tr("Connect your wallet to view your own claims.")
                }
                title={tr("Your reward history")}
              />
            ) : !data.claimHistory.length ? (
              <RewardEmpty
                description={tr(
                  "After your reward is confirmed, you’ll find the amount, date and transaction here.",
                )}
                title={tr("Your first claim belongs here")}
              />
            ) : (
              <table className={styles.dataTable} data-kind="claims">
                <caption className="sr-only">
                  {tr(
                    rewards.source === "demo"
                      ? "Confirmed sample reward claims in xRWA"
                      : "Recorded reward claims",
                  )}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{tr("Date")}</th>
                    <th scope="col">{tr("Amount")}</th>
                    <th scope="col">{tr("Status")}</th>
                    <th scope="col">{tr("Transaction hash")}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.claimHistory.map((row) => (
                    <tr key={row.id}>
                      <td data-label="Date">
                        {new Intl.DateTimeFormat(locale, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }).format(row.createdAt)}
                      </td>
                      <td data-label="Amount">
                        {formatRewardAmount(row.amount)}{" "}
                        <small>{tr(rewards.unit)}</small>
                      </td>
                      <td data-label="Status">
                        <span className={styles.validity} data-valid>
                          {tr(
                            row.status === "confirmed"
                              ? "Confirmed"
                              : "Recorded",
                          )}
                        </span>
                      </td>
                      <td
                        className={styles.transactionCell}
                        data-label="Transaction hash"
                      >
                        <RewardClaimTransaction
                          account={data.account}
                          claim={row}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </TabsContent>
        </TabPanels>
      </Tabs>
    </section>
  );
}

/** Preserve each table's columns without reporting unavailable records as empty. */
function RewardUnavailableTable({
  kind,
  pending = false,
}: {
  kind: "leaderboard" | "referrals" | "claims";
  pending?: boolean;
}) {
  const { t: tr } = useLocale();
  const { account, refresh, walletAuthenticated } = useCreatorReward();
  const headings = {
    leaderboard: [
      "Rank",
      "Member",
      "Valid referrals",
      "Referral volume",
      "Referral revenue",
    ],
    referrals: [
      "Referred member",
      "Trading volume",
      "Tier",
      "Your fee share",
      "Revenue",
    ],
    claims: ["Date", "Amount", "Status", "Transaction hash"],
  }[kind];
  const title =
    kind === "leaderboard"
      ? "Community rankings are currently unavailable."
      : kind === "referrals"
        ? "Referral details unavailable"
        : "Your reward history";
  const description =
    kind === "leaderboard"
      ? "Rankings will appear when the reward service is connected for this environment."
      : kind === "referrals"
        ? account
          ? "Your private referral details will appear when the reward service is available."
          : "Connect and verify your wallet to view your referrals."
        : account
          ? "Your claim history will appear when the reward service is available."
          : "Connect your wallet to view your own claims.";
  return (
    <table className={styles.dataTable} data-kind={kind}>
      <thead>
        <tr>
          {headings.map((heading) => (
            <th key={heading} scope="col">
              {tr(heading)}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr data-unavailable>
          <td colSpan={headings.length}>
            {pending ? (
              <LoadingRegion
                label={tr(
                  kind === "leaderboard"
                    ? "Loading community rankings…"
                    : kind === "referrals"
                      ? "Loading referrals…"
                      : "Loading claim history…",
                )}
              >
                <Skeleton className="my-3 h-10 rounded-xl" />
                <Skeleton className="my-3 h-10 rounded-xl" />
                <Skeleton className="my-3 h-10 rounded-xl" />
              </LoadingRegion>
            ) : (
              <>
                <RewardEmpty description={tr(description)} title={tr(title)} />
                {walletAuthenticated && kind !== "leaderboard" && (
                  <Button onClick={refresh} size="sm" variant="ghost">
                    {tr("Try again")}
                  </Button>
                )}
              </>
            )}
          </td>
        </tr>
      </tbody>
    </table>
  );
}

function RewardClaimTransaction({
  claim,
  account,
}: {
  claim: RewardClaimHistory;
  account: string;
}) {
  const { t: tr } = useLocale();

  const transaction = rewardClaimTransaction(claim, account);
  if (!transaction)
    return <span className={styles.muted}>{tr("Unavailable")}</span>;
  const explorer = tr(
    transaction.environment === "testnet"
      ? "{network} testnet explorer"
      : "{network} explorer",
    { network: "Asset Chain" },
  );
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          className={styles.transactionLink}
          render={
            <a
              aria-label={tr(
                transaction.sample
                  ? "View sample transaction {hash} on {explorer} (opens in a new tab)"
                  : "View claim transaction {hash} on {explorer} (opens in a new tab)",
                {
                  hash: transaction.hash,
                  explorer,
                },
              )}
              href={transaction.href}
              rel="noopener noreferrer"
              target="_blank"
            />
          }
        >
          {tr(transaction.label)}
          <ArrowRightUp aria-hidden="true" size={14} />
        </TooltipTrigger>
        <TooltipContent className={styles.transactionTooltip}>
          <span>{transaction.hash}</span>
          {transaction.sample && (
            <span>{tr("Sample reference; no on-chain transaction.")}</span>
          )}
        </TooltipContent>
      </Tooltip>
      {transaction.sample && (
        <small className={styles.sampleTransaction}>{tr("Sample")}</small>
      )}
    </>
  );
}

function LeaderboardTable({ rows }: { rows: readonly LeaderboardRow[] }) {
  const { t: tr } = useLocale();

  const { account, publicScope, unit } = useCreatorReward();
  return (
    <table className={styles.dataTable} data-kind="leaderboard">
      <caption className="sr-only">
        {tr(
          publicScope
            ? "All-time referral leaderboard. Rank order is supplied by the data source."
            : "Sample all-time referral leaderboard. Rank order is supplied by the data source.",
        )}
      </caption>
      <thead>
        <tr>
          <th scope="col">{tr("Rank")}</th>
          <th scope="col">{tr("Member")}</th>
          <th scope="col">{tr("Valid referrals")}</th>
          <th scope="col">{tr("Referral volume")}</th>
          <th scope="col">{tr("Referral revenue")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            data-own={
              account?.toLowerCase() === row.wallet.toLowerCase() || undefined
            }
            key={row.userId}
          >
            <td className={styles.rankCell}>
              <span>{row.rank}</span>
            </td>
            <td>
              <RewardPerson
                href={row.profileHref}
                name={row.name}
                wallet={row.wallet}
              />

              {account?.toLowerCase() === row.wallet.toLowerCase() && (
                <span className={styles.you}>{tr("You")}</span>
              )}
            </td>
            <td data-label="Valid referrals">
              <AnimatedNumber value={String(row.totalValidReferrals)} />
            </td>
            <td data-label="Referral volume">
              <AnimatedNumber
                value={formatRewardAmount(row.referralsTradingVolume)}
              />

              <small>{tr(unit)}</small>
            </td>
            <td data-label="Referral revenue">
              <AnimatedNumber
                value={formatRewardAmount(row.allTimeReferralRevenue)}
              />

              <small>{tr(unit)}</small>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
