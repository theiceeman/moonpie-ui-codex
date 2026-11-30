"use client";

import {
  ArrowRightUp,
  Copy,
  Layers,
  Pen,
  Share,
} from "@solar-icons/react-perf/BoldDuotone";
import ImageComponent from "@/components/image-component";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import NavigationLink from "@/components/layout/navigation-link";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Button } from "@/components/ui/button";
import { FadedDivider } from "@/components/ui/faded-divider";
import { useToast } from "@/components/ui/toast";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { TokenChainIcon } from "@/features/explore/token-chain-badge";
import { formatBridgeUsd } from "@/lib/bridge-asset-order";
import { creatorPresentation } from "@/lib/creator-presentation";
import { generateWalletAvatar } from "@/lib/generate-avatar";
import type { ProfileStats } from "@/lib/profile-stats-demo";
import { profileWalletExplorerHref } from "@/lib/profile-wallet-explorer";
import { TOKEN_CHAINS, type TokenChainFilter } from "@/lib/token-chains";
import { WALLET_OPTIONS, type WalletId } from "@/lib/wallet/provider";
import styles from "./profile-workspace.module.css";
import {
  type ProfileIdentitySource,
  useProfileIdentity,
} from "./use-profile-identity";

export default function ProfileOverview({
  address,
  chain,
  source,
  ownAccount,
  createdCount,
  holdingsCount,
  stats,
  walletId,
  onEdit,
  onShare,
}: {
  address: string;
  chain: TokenChainFilter;
  source: ProfileIdentitySource;
  ownAccount: boolean;
  createdCount: number;
  holdingsCount?: number;
  stats?: ProfileStats;
  walletId?: WalletId;
  onEdit: () => void;
  onShare: () => void;
}) {
  const { t: tr } = useLocale();

  const saved = useProfileIdentity(address, source);
  const motion = useOptionalAnimationPreferences();
  const identity = creatorPresentation({
    address,
    source,
    trustedDisplayName: saved?.displayName,
  });
  const provider = ownAccount
    ? WALLET_OPTIONS.find((option) => option.id === walletId)
    : undefined;
  const explorerHref = profileWalletExplorerHref({ address, chain });
  const chainName =
    chain === "all" ? tr("All chains") : TOKEN_CHAINS[chain].name;
  const { toast } = useToast();
  return (
    <section
      aria-label={tr("Profile identity")}
      className={styles.identityCard}
    >
      <div className={styles.identityTop}>
        <ImageComponent
          alt=""
          className={styles.avatar}
          critical
          height={80}
          src={
            saved?.avatar ??
            generateWalletAvatar(identity.avatarSeed, 160, undefined, "circle")
          }
          width={80}
        />

        <div className={styles.identityText}>
          <p className={styles.eyebrow}>
            <span>{ownAccount ? tr("My profile") : tr("Creator profile")}</span>
          </p>
          <h2 className={styles.name}>{identity.label}</h2>
          <div className={styles.addressRow}>
            <Tooltip>
              <TooltipTrigger
                aria-label={tr("Copy wallet address {value0}", {
                  value0: address,
                })}
                className={styles.address}
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(address);
                    toast({ title: "Address copied", variant: "success" });
                  } catch {
                    toast({
                      title: "Could not copy address",
                      variant: "error",
                    });
                  }
                }}
                render={<button type="button" />}
              >
                <span>{`${address.slice(0, 6)}…${address.slice(-4)}`}</span>
                <Copy aria-hidden="true" size={14} />
              </TooltipTrigger>
              <TooltipContent>{identity.shortAddress}</TooltipContent>
            </Tooltip>
            {explorerHref && (
              <Tooltip>
                <TooltipTrigger
                  aria-label={tr(
                    "View wallet address on {value0} explorer (opens in a new tab)",
                    { value0: chainName },
                  )}
                  className={styles.explorerLink}
                  render={
                    <a
                      href={explorerHref}
                      rel="noopener noreferrer"
                      target="_blank"
                    />
                  }
                >
                  <ArrowRightUp aria-hidden="true" size={16} />
                </TooltipTrigger>
                <TooltipContent>
                  {tr("View address on explorer")}
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        </div>
        {ownAccount && (
          <div className={styles.profileActions}>
            <Button onClick={onEdit} size="sm" variant="secondary">
              <Pen aria-hidden="true" size={16} />
              {tr("Edit profile")}
            </Button>
            <Button onClick={onShare} size="sm" variant="outline">
              <Share aria-hidden="true" size={16} />
              {tr("Share referral link")}
            </Button>
          </div>
        )}
      </div>
      <div className={styles.accountContext}>
        <span className={styles.profileScope}>
          {chain === "all" ? (
            <Layers aria-hidden="true" size={24} />
          ) : (
            <TokenChainIcon chain={chain} size={24} />
          )}
          {chainName}
        </span>
        {provider && (
          <span className={styles.walletProvider}>
            <span className={styles.walletMark}>
              <img alt="" height={18} src={provider.icon} width={18} />
            </span>
            <span>
              {source === "demo"
                ? tr("Sample wallet · {value0}", { value0: provider.name })
                : tr("Connected via {value0}", { value0: provider.name })}
            </span>
          </span>
        )}
      </div>
      <div className={styles.identityFooter}>
        <dl className={styles.stats}>
          {stats?.totalTradedVolumeUsd !== undefined && (
            <div>
              <dt>{tr("Total traded volume")}</dt>
              <dd>
                <Tooltip>
                  <TooltipTrigger
                    aria-label={tr("About total traded volume: {value0}", {
                      value0: formatBridgeUsd(stats.totalTradedVolumeUsd),
                    })}
                    className={styles.statHelp}
                    render={<button type="button" />}
                  >
                    <AnimatedNumber
                      value={formatBridgeUsd(stats.totalTradedVolumeUsd)}
                    />
                  </TooltipTrigger>
                  <TooltipContent>
                    {tr("Lifetime USD trading volume for this wallet on")}{" "}
                    {chainName.toLowerCase()}.
                  </TooltipContent>
                </Tooltip>
              </dd>
            </div>
          )}
          <div>
            {stats?.totalTradedVolumeUsd !== undefined && (
              <FadedDivider className={styles.statDivider} />
            )}
            <dt>{tr("Tokens created")}</dt>
            <dd>
              <AnimatedNumber value={String(createdCount)} />
            </dd>
          </div>
          {holdingsCount !== undefined && (
            <div>
              <FadedDivider className={styles.statDivider} />
              <dt>{tr("Tokens held")}</dt>
              <dd>
                <AnimatedNumber value={String(holdingsCount)} />
              </dd>
            </div>
          )}
          {stats?.referredUsers !== undefined && (
            <div>
              <FadedDivider className={styles.statDivider} />
              <dt>{tr("Users referred")}</dt>
              <dd>
                <NavigationLink
                  aria-label={tr(
                    "{value0} users referred across all chains. View rewards",
                    { value0: stats.referredUsers },
                  )}
                  className={styles.statLink}
                  data-motion-disabled={
                    (motion && !motion.allowed("entrances")) || undefined
                  }
                  href="/reward"
                >
                  <AnimatedNumber
                    className={styles.statValue}
                    value={stats.referredUsers.toLocaleString("en-US")}
                  />

                  <span aria-hidden="true" className={styles.statArrow}>
                    <ArrowRightUp size={15} />
                  </span>
                </NavigationLink>
              </dd>
            </div>
          )}
        </dl>
      </div>
    </section>
  );
}
