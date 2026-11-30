"use client";

import { ArrowRightUp } from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import { Copy } from "@solar-icons/react-perf/category/ui/BoldDuotone";
import { useLocale } from "@/components/layout/locale-provider";
import { useToast } from "@/components/ui/toast";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { useMarketDemo } from "@/features/demo/market-demo-provider";
import { CreatorLink } from "@/features/profile/creator-identity";
import { formatTokenQuantity } from "@/lib/token-amount-format";
import { TOKEN_CHAINS, tokenChainKey } from "@/lib/token-chains";
import { tokenDetailPresentation } from "@/lib/token-detail-presentation";
import styles from "./token-community.module.css";
import { useTokenData } from "./token-data-provider";
import detailStyles from "./token-detail.module.css";

export default function TokenDescription({ token }: { token: Token }) {
  const { t: tr } = useLocale();

  const { pools } = useMarketDemo();
  const presentation = tokenDetailPresentation(
    token,
    pools[tokenChainKey(token)],
  );
  const real = useTokenData();
  const details =
    presentation && real.data
      ? {
          ...presentation,
          totalSupply: real.data.totalSupply,
          socials: real.data.socials,
        }
      : presentation;
  const { toast } = useToast();
  async function copy() {
    if (!details) return;
    try {
      await navigator.clipboard.writeText(details.contractAddress);
      toast({ title: "Contract address copied", variant: "success" });
    } catch {
      toast({ title: "Could not copy address", variant: "error" });
    }
  }
  return (
    <section
      aria-label={tr("About {value0}", { value0: token.symbol })}
      className={styles.body}
    >
      <div className={detailStyles.launchedBy}>
        <span>{tr("Launched by")}</span>
        <CreatorLink
          avatarClassName={detailStyles.aboutCreatorAvatar}
          avatarSize={24}
          className={`${detailStyles.creator} ${detailStyles.aboutCreator}`}
          token={token}
        />
      </div>
      <p className={styles.description}>
        {token.description || tr("This token does not have a description yet.")}
      </p>
      {details ? (
        <>
          <dl className={styles.details}>
            <div className={styles.detailRow}>
              <dt>{tr("Chain")}</dt>
              <dd>{TOKEN_CHAINS[details.chain].name}</dd>
            </div>
            <div className={styles.detailRow}>
              <dt>{tr("Contract address")}</dt>
              <dd>
                <span>
                  {details.contractAddress.slice(2, 6)}…
                  {details.contractAddress.slice(-4)}
                </span>
                <Tooltip>
                  <TooltipTrigger
                    aria-label={tr("Copy contract address")}
                    className={styles.iconButton}
                    onClick={() => void copy()}
                  >
                    <Copy aria-hidden="true" />
                  </TooltipTrigger>
                  <TooltipContent>{tr("Copy address")}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger
                    aria-label={tr(
                      "View contract address on explorer (opens in a new tab)",
                    )}
                    className={styles.iconButton}
                    render={
                      <a
                        href={details.explorerHref}
                        rel="noopener noreferrer"
                        target="_blank"
                      />
                    }
                  >
                    <ArrowRightUp aria-hidden="true" />
                  </TooltipTrigger>
                  <TooltipContent>{tr("View on explorer")}</TooltipContent>
                </Tooltip>
              </dd>
            </div>
            <div className={styles.detailRow}>
              <dt>{tr("Token supply")}</dt>
              <dd>
                {details.totalSupply
                  ? `${formatTokenQuantity(details.totalSupply)} ${token.symbol}`
                  : "—"}
              </dd>
            </div>
            <div className={styles.detailRow}>
              <dt>{tr("Launch type")}</dt>
              <dd>
                {!details.launch
                  ? "—"
                  : details.launch.mode === "quick"
                    ? tr("Quick launch")
                    : tr("Structured launch")}
              </dd>
            </div>
            <div className={styles.detailRow}>
              <dt>{tr("Creator allocation")}</dt>
              <dd>
                {details.launch
                  ? `${details.launch.creatorAllocationPercent}% · ${formatTokenQuantity(details.launch.creatorAllocationQuantity)} ${token.symbol}`
                  : "—"}
              </dd>
            </div>
          </dl>
          {details.socials.length ? (
            <>
              <h3 className={styles.sectionTitle}>{tr("Links")}</h3>
              <div className={styles.links}>
                {details.socials.map((link) => (
                  <a
                    className={styles.resource}
                    href={link.href}
                    key={link.kind}
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    {tr(link.label)}
                    <ArrowRightUp aria-hidden="true" />
                    <span className="sr-only">
                      {tr(" (opens in a new tab)")}
                    </span>
                  </a>
                ))}
              </div>
            </>
          ) : null}
          <h3 className={styles.sectionTitle}>{tr("Market lookups")}</h3>
          <div className={styles.links}>
            {details.listings.map((link) => (
              <a
                className={styles.resource}
                href={link.href}
                key={link.kind}
                rel="noopener noreferrer"
                target="_blank"
              >
                {tr(link.label)}
                <ArrowRightUp aria-hidden="true" />
                <span className="sr-only">{tr(" (opens in a new tab)")}</span>
              </a>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
