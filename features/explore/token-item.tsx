"use client";

import ImageComponent from "@/components/image-component";
import { useAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { ProgressRing } from "@/components/ui/progress-motion";
import type { Token } from "@/constants/types";
import { CreatorLink } from "@/features/profile/creator-identity";
import { tokenHref } from "@/lib/record-identity";
import { tokenChainKey } from "@/lib/token-chains";
import AnimatedTokenValue from "./animated-token-value";
import styles from "./explore.module.css";
import TokenChangeBadge from "./token-change-badge";
import TokenFavoriteButton from "./token-favorite-button";
import TokenSparkline from "./token-sparkline";

export default function TokenItem({
  token,
  showDescription = true,
  showCreators = true,
}: {
  token: Token;
  showDescription?: boolean;
  showCreators?: boolean;
}) {
  const { locale, t } = useLocale();
  const cap = token.testnet ? token.testnet.valuationUsd : token.marketCap;
  const hasMarketCap = cap !== undefined && Number.isFinite(cap);
  const marketCap = hasMarketCap
    ? new Intl.NumberFormat(locale, {
        style: "currency",
        currency: "USD",
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(cap)
    : t("Unavailable");
  return (
    <div
      className={`relative ${styles.gridCard}`}
      data-explore-market={token.testnet ? tokenChainKey(token) : undefined}
      data-token-card
    >
      <Link
        aria-label={t("View {value0} ({value1})", {
          value0: token.name,
          value1: token.symbol,
        })}
        className="group/token-card relative flex w-full justify-between gap-1 rounded-[20px] border border-border bg-background p-1 focus-visible:outline-2 focus-visible:outline-primary"
        data-token-link
        href={tokenHref(token)}
        prefetch={false}
      >
        <div className="relative aspect-square h-36.5 w-full max-w-36.5 overflow-hidden rounded-2xl bg-muted sm:rounded-[17px] md:h-37.5 md:max-w-37.5">
          <ImageComponent
            alt={token.symbol}
            className="rounded-2xl bg-muted sm:rounded-[17px]"
            fill
            src={token.image}
          />

          <TokenSparkline overlay token={token} wide />
        </div>
        <div
          className={`relative flex w-full min-w-0 flex-col items-start justify-between p-1 ${showCreators ? "pb-6" : ""}`}
        >
          <div className="mb-3 flex w-full items-start justify-between">
            <div className="flex w-full min-w-0 flex-col items-start gap-1.5">
              <h3 className="max-w-full truncate text-balance font-semibold text-base text-card-foreground leading-none">
                {token.name}
              </h3>
              <p className="truncate text-balance font-normal text-base text-muted-foreground leading-none">
                {token.symbol}
              </p>
            </div>
            <TokenScore score={token.bonded} />
          </div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="font-medium text-muted-foreground text-sm leading-none">
              MC
            </span>
            <span className="font-medium text-primary/50 text-sm leading-none">
              [
              <span className="text-primary">
                <AnimatedTokenValue value={marketCap} />
              </span>
              ]
            </span>
            <TokenChangeBadge token={token} />
          </div>
          {showDescription ? (
            <div className="flex items-center">
              <p className="line-clamp-2 font-normal text-muted-foreground text-sm leading-snug">
                {token.description}
              </p>
            </div>
          ) : null}
        </div>
      </Link>
      <div
        className={`absolute top-3 left-[113px] z-20 rounded-full bg-card/90 md:left-[117px] ${styles.gridFavoriteOverlay}`}
      >
        <TokenFavoriteButton token={token} />
      </div>
      {showCreators && token.owner ? (
        <CreatorLink
          avatarClassName="size-4.25 rounded-full"
          avatarSize={17}
          className="absolute bottom-2 left-[158px] z-20 flex items-center gap-x-3 rounded-sm focus-visible:outline-2 focus-visible:outline-primary md:left-[162px]"
          labelClassName="font-normal text-muted-foreground text-xs leading-none"
          token={token}
        />
      ) : null}
    </div>
  );
}

const TokenScore = ({ score }: { score: number }) => {
  const { t: tr } = useLocale();

  const { allowed } = useAnimationPreferences();
  const progress = Number.isFinite(score)
    ? Math.max(0, Math.min(100, score))
    : undefined;
  return (
    <div
      aria-label={tr("Bonding curve")}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={progress}
      aria-valuetext={progress === undefined ? "Unavailable" : `${progress}%`}
      className={`relative size-7.5 ${styles.tokenScore}`}
      data-complete={progress === 100}
      data-updates={allowed("updates")}
      role="progressbar"
    >
      <svg
        aria-hidden="true"
        className="shimmer size-7.5 rotate-90 transform"
        viewBox="0 0 30 30"
      >
        {/* Background circle */}
        <circle
          cx="15"
          cy="15"
          fill="none"
          r="13"
          stroke="var(--border)"
          strokeWidth="2"
        />

        {/* Progress circle */}
        <ProgressRing
          cx="15"
          cy="15"
          fill="none"
          r="13"
          stroke="currentColor"
          strokeLinecap="round"
          strokeWidth="2"
          value={progress}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className="font-semibold text-xs leading-none">
          <AnimatedTokenValue
            value={progress === undefined ? "—" : String(Math.floor(progress))}
          />
        </span>
      </div>
    </div>
  );
};
