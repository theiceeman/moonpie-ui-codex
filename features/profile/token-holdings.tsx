"use client";

import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";

import Link from "@/components/layout/navigation-link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { TokenChainBadge } from "@/features/explore/token-chain-badge";
import {
  type ProfileHolding,
  profileHoldingDisplay,
} from "@/lib/profile-portfolio";
import { tokenHref } from "@/lib/record-identity";
import { formatTokenQuantity } from "@/lib/token-amount-format";
import { formatPrice } from "@/lib/utils";
import { ProfileSparkline } from "./profile-sparkline";
import styles from "./profile-workspace.module.css";

export default function TokenHoldings({
  holdings,
  source,
}: {
  holdings: readonly ProfileHolding[];
  source: "demo" | "live";
}) {
  const { t: tr } = useLocale();

  return (
    <table className={`${styles.holdings} ${styles.positionsTable}`}>
      <caption className="sr-only">
        {tr("Wallet holdings, values and 24h P&L on the selected chain")}
      </caption>
      <thead>
        <tr>
          <th scope="col">{tr("Token")}</th>
          <th scope="col">{tr("Holdings")}</th>
          <th scope="col">{tr("Value")}</th>
          <th scope="col">{tr("24h P&L")}</th>
          <th scope="col">{tr("24h value")}</th>
        </tr>
      </thead>
      <tbody>
        {holdings.map((holding) => {
          const { token, chain, quantity, valueUsd } = holding;
          const pnl = profileHoldingDisplay(holding, source);
          return (
            <tr key={`${chain}:${token.id}`}>
              <td className={styles.positionToken}>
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
              <td className={styles.positionQuantity}>
                <span className={styles.mobileLabel}>{tr("Holdings")}</span>
                <span className={styles.quantity}>
                  <AnimatedNumber
                    value={formatTokenQuantity(quantity) ?? "—"}
                  />
                </span>
                <span className={styles.quantitySymbol}>{token.symbol}</span>
              </td>
              <td className={styles.positionValue}>
                <span className={styles.mobileLabel}>{tr("Value")}</span>
                <AnimatedNumber
                  value={formatPrice(valueUsd, {
                    notation: "standard",
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                />
              </td>
              <td className={styles.positionPnl}>
                <span className={styles.pnl} data-direction={pnl?.direction}>
                  <AnimatedNumber
                    className={styles.pnlAmount}
                    value={pnl?.pnl ?? "—"}
                  />

                  <span>
                    <AnimatedNumber value={pnl?.percentage ?? ""} />
                  </span>
                </span>
                <span className={styles.mobileLabel}>{tr("24h P&L")}</span>
              </td>
              <td className={styles.positionChart}>
                <ProfileSparkline
                  direction={pnl?.direction}
                  holding={holding}
                />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
