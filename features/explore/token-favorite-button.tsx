"use client";

import { Star } from "@solar-icons/react-perf/BoldDuotone";
import { useLocale } from "@/components/layout/locale-provider";
import { useToast } from "@/components/ui/toast";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Token } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { tokenChainKey } from "@/lib/token-chains";
import styles from "./explore.module.css";

export default function TokenFavoriteButton({
  token,
  overlay = false,
}: {
  token: Token;
  overlay?: boolean;
}) {
  const { t } = useLocale();
  const { toast } = useToast();
  const { favoriteKeys, toggleFavorite } = useLaunchpadDemo();
  const identity = tokenChainKey(token);
  const favorite = favoriteKeys.includes(identity);
  return (
    <Tooltip>
      <TooltipTrigger
        aria-label={`${t(favorite ? "Remove from favorites" : "Add to favorites")}: ${token.name} (${token.symbol})`}
        aria-pressed={favorite}
        className={`${styles.favorite}${overlay ? ` ${styles.cardFavorite}` : ""}`}
        delay={300}
        onClick={(event) => {
          if (
            favorite &&
            new URLSearchParams(window.location.search).get("filter") ===
              "favorites"
          ) {
            event.currentTarget
              .closest("section[aria-labelledby='explore-title']")
              ?.querySelector<HTMLButtonElement>(
                '[data-explore-category="favorites"]',
              )
              ?.focus({ preventScroll: true });
          }
          toggleFavorite(identity);
          toast({
            id: `favorite:${identity}`,
            title: t(
              favorite ? "Removed from favorites" : "Added to favorites",
            ),
            description: `${token.name} (${token.symbol})`,
            variant: favorite ? "info" : "success",
          });
        }}
        type="button"
      >
        <Star aria-hidden="true" size={18} />
      </TooltipTrigger>
      <TooltipContent sideOffset={7}>
        {t(favorite ? "Remove from favorites" : "Add to favorites")}
      </TooltipContent>
    </Tooltip>
  );
}
