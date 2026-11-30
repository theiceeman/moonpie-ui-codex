"use client";

import { ArrowRight } from "@solar-icons/react-perf/BoldDuotone";
import { useId } from "react";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { formatRewardAmount, type LeaderboardRow } from "@/lib/creator-reward";
import { generateWalletAvatar } from "@/lib/generate-avatar";
import { CreatorPodiumArt } from "./creator-podium-art";
import styles from "./creator-reward-podium.module.css";

const places = [
  { index: 1, name: "second" },
  { index: 0, name: "first" },
  { index: 2, name: "third" },
] as const;

export function CreatorRewardPodium({
  leaders,
  position,
  onViewLeaderboard,
  unavailable = false,
  loading = false,
  unit = "xRWA",
}: {
  leaders: readonly LeaderboardRow[];
  position?: LeaderboardRow;
  onViewLeaderboard: () => void;
  unavailable?: boolean;
  loading?: boolean;
  unit?: "xRWA" | "Reward units";
}) {
  const { t: tr } = useLocale();

  const headingId = useId();
  const topThree = leaders.slice(0, 3);

  return (
    <section aria-labelledby={headingId} className={styles.podium}>
      <header className={styles.heading}>
        <div>
          <h2 id={headingId}>{tr("Community leaders")}</h2>
          <p>
            {tr(
              loading
                ? "Loading community rankings…"
                : unavailable
                  ? "Community rankings are currently unavailable."
                  : "The crew leading the way.",
            )}
          </p>
        </div>
        <span className={styles.period}>{tr("All-time")}</span>
      </header>

      <div aria-busy={loading} className={styles.stage}>
        <div aria-hidden="true" className={styles.halo} />
        <CreatorPodiumArt
          className={`${styles.art} ${topThree.length === 1 ? styles.oneLeader : topThree.length === 2 ? styles.twoLeaders : ""}`}
        />

        <ul
          aria-label={tr("Leading members by all-time referral revenue")}
          className={styles.places}
        >
          {places.map((place) => {
            const leader = topThree[place.index];
            return leader ? (
              <li
                aria-label={tr("Rank {value0}, {value1}", {
                  value0: leader.rank,
                  value1: leader.name,
                })}
                className={styles.place}
                data-place={place.name}
                key={leader.userId}
              >
                <div className={styles.platform}>
                  <Link
                    aria-label={tr("View {value0}, rank {value1}", {
                      value0: leader.name,
                      value1: leader.rank,
                    })}
                    className={styles.person}
                    href={leader.profileHref}
                  >
                    <ImageComponent
                      alt=""
                      className={styles.avatar}
                      height={30}
                      src={generateWalletAvatar(leader.wallet)}
                      width={30}
                    />

                    <strong>{leader.name}</strong>
                  </Link>
                  <p className={styles.revenue}>
                    <AnimatedNumber
                      value={formatRewardAmount(leader.allTimeReferralRevenue)}
                    />

                    <span>{tr(unit)}</span>
                  </p>
                  <span className={styles.metric}>
                    {tr("Referral revenue")}
                  </span>
                </div>
              </li>
            ) : (
              <li
                aria-hidden="true"
                className={styles.unfilled}
                key={place.name}
              />
            );
          })}
        </ul>
      </div>

      {position && (
        <footer className={styles.position}>
          <div className={styles.positionSummary}>
            <span className={styles.positionRank}>
              <span>{tr("Your position")}</span>
              <strong>{position.rank}</strong>
            </span>
            <span className={styles.positionRevenue}>
              <AnimatedNumber
                value={formatRewardAmount(position.allTimeReferralRevenue)}
              />{" "}
              {tr(unit)} <span>{tr("referral revenue")}</span>
            </span>
          </div>
          <Link href="#leaderboard" onClick={onViewLeaderboard}>
            {tr("View leaderboard")}
            <ArrowRight aria-hidden="true" size={15} />
          </Link>
        </footer>
      )}
    </section>
  );
}
