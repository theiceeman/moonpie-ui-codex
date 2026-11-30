"use client";

import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";

import Link from "@/components/layout/navigation-link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { TokenChainBadge } from "@/features/explore/token-chain-badge";
import TokenChangeBadge from "@/features/explore/token-change-badge";
import TokenFavoriteButton from "@/features/explore/token-favorite-button";
import { tokenDemoMetrics } from "@/features/explore/token-metrics-demo";
import { profileCreationAge } from "@/lib/profile-created-time";
import { tokenHref } from "@/lib/record-identity";
import { tokenChainKey } from "@/lib/token-chains";
import { tradeAgeLabel } from "@/lib/trade-time";
import { formatPrice } from "@/lib/utils";
import styles from "./profile-workspace.module.css";

function CreatedTime({ token }: { token: Token }) {
  const { t: tr, locale } = useLocale();

  const age = profileCreationAge({
    createdAt: token.createdAt,
    illustrativeAge: tokenDemoMetrics(token).ageSeconds,
  });
  if (age === undefined) return <span>—</span>;
  const label = tradeAgeLabel(age, tr, locale);
  return token.createdAt ? (
    <Tooltip>
      <TooltipTrigger render={<time dateTime={token.createdAt} />}>
        {label}
      </TooltipTrigger>
      <TooltipContent>
        {new Date(token.createdAt).toLocaleString(locale)}
      </TooltipContent>
    </Tooltip>
  ) : (
    <span>{label}</span>
  );
}

export function ProfileTokenTable({ tokens }: { tokens: readonly Token[] }) {
  const { t: tr } = useLocale();

  return (
    <table className={`${styles.holdings} ${styles.tokensTable}`}>
      <caption className="sr-only">
        {tr("Token market caps and creation times")}
      </caption>
      <thead>
        <tr>
          <th scope="col">{tr("Token")}</th>
          <th scope="col">{tr("Market cap")}</th>
          <th scope="col">{tr("Created")}</th>
          <th scope="col">
            <span className="sr-only">{tr("Favorite")}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {tokens.map((token) => (
          <tr key={tokenChainKey(token)}>
            <td className={styles.listToken}>
              <Link className={styles.token} href={tokenHref(token)}>
                <span className={styles.tokenArt}>
                  <ImageComponent
                    alt=""
                    className={styles.tokenImage}
                    height={44}
                    src={token.image}
                    width={44}
                  />

                  <TokenChainBadge
                    className={styles.tokenChain}
                    size={18}
                    token={token}
                  />
                </span>
                <span className={styles.tokenIdentity}>
                  <span className={styles.tokenName}>{token.name}</span>
                  <span className={styles.tokenSymbol}>${token.symbol}</span>
                </span>
              </Link>
            </td>
            <td className={styles.listValue}>
              <span className={styles.mobileLabel}>{tr("Market cap")}</span>
              <AnimatedNumber
                value={
                  Number.isFinite(token.marketCap)
                    ? formatPrice(token.marketCap)
                    : "—"
                }
              />

              <span className={styles.marketChange}>
                <TokenChangeBadge token={token} />
              </span>
            </td>
            <td className={styles.listDate}>
              <span className={styles.mobileLabel}>{tr("Created")}</span>
              <CreatedTime token={token} />
            </td>
            <td className={styles.listFavorite}>
              <TokenFavoriteButton token={token} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
