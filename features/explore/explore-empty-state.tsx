"use client";

import { Filter, Planet, Star } from "@solar-icons/react-perf/BoldDuotone";
import { useLocale } from "@/components/layout/locale-provider";
import { Button } from "@/components/ui/button";
import { LaunchpadWalletControl } from "@/features/demo/launchpad-wallet-control";
import styles from "./explore.module.css";

export type ExploreEmptyKind =
  | "favorites"
  | "filtered-favorites"
  | "chain"
  | "unavailable"
  | "indexing"
  | "filtered";

const messages = {
  indexing: {
    title: "Token data is syncing",
    description:
      "Indexed tokens will appear here as the Testnet feed catches up.",
    action: "Explore tokens",
    icon: Planet,
  },
  unavailable: {
    title: "Token data is unavailable",
    description: "Token data is not connected for this environment.",
    action: "Explore tokens",
    icon: Planet,
  },
  favorites: {
    title: "Your wishlist is empty",
    description: "Tap the star on a token to build your shortlist.",
    action: "Explore tokens",
    icon: Star,
  },
  "filtered-favorites": {
    title: "Your wishlist is still here",
    description:
      "Try another search or clear the filters to see your saved tokens.",
    action: "Clear filters",
    icon: Star,
  },
  chain: {
    title: "No tokens on this chain yet",
    description:
      "Explore the other chains to discover tokens and add them to your wishlist.",
    action: "Explore all chains",
    icon: Planet,
  },
  filtered: {
    title: "No tokens match these filters",
    description:
      "Try a different search or clear the filters to find more tokens.",
    action: "Clear filters",
    icon: Filter,
  },
} as const;

export default function ExploreEmptyState({
  kind,
  onReset,
  disconnected,
}: {
  kind: ExploreEmptyKind;
  onReset: () => void;
  disconnected: boolean;
}) {
  const { t } = useLocale();
  const message = messages[kind];
  const EmptyIcon = message.icon;
  return (
    <div className={styles.empty}>
      <span aria-hidden="true" className={styles.emptyIcon}>
        <EmptyIcon size={28} />
      </span>
      <div className={styles.emptyCopy}>
        <h3 data-launchpad-heading>{t(message.title)}</h3>
        <p>{t(message.description)}</p>
      </div>
      {kind !== "unavailable" && kind !== "indexing" ? (
        <div className={styles.emptyActions}>
          <Button
            className="font-medium text-[13px]"
            onClick={onReset}
            size="sm"
            type="button"
          >
            {t(message.action)}
          </Button>
          {kind === "favorites" && disconnected ? (
            <LaunchpadWalletControl
              buttonClassName="border border-border bg-transparent font-medium text-[13px] text-card-foreground hover:bg-accent"
              buttonSize="sm"
              disconnectedLabel={t("Connect your wallet")}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
