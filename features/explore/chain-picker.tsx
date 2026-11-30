"use client";

import {
  CheckCircle,
  LinkRoundAngle,
} from "@solar-icons/react-perf/BoldDuotone";
import { useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  TOKEN_CHAIN_IDS,
  TOKEN_CHAINS,
  type TokenChainFilter,
} from "@/lib/token-chains";
import { cn } from "@/lib/utils";
import pickerStyles from "./chain-picker.module.css";
import styles from "./explore.module.css";
import { COMING_SOON_CHAIN_BRAND, TokenChainIcon } from "./token-chain-badge";

const allChainBrands = [
  ...TOKEN_CHAIN_IDS,
  COMING_SOON_CHAIN_BRAND.id,
] as const;

export function ChainPicker({
  value,
  onValueChange,
  className,
  compact = false,
  supportedOnly = false,
}: {
  value: TokenChainFilter;
  onValueChange: (value: TokenChainFilter) => void;
  className?: string;
  compact?: boolean;
  supportedOnly?: boolean;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const selected = supportedOnly && value === "all" ? "assetchain" : value;
  const label =
    selected === "all" ? t("All chains") : TOKEN_CHAINS[selected].name;
  const choices = supportedOnly
    ? TOKEN_CHAIN_IDS
    : (["all", ...TOKEN_CHAIN_IDS] as const);
  const triggerLabel =
    selected === "all"
      ? `${t("Chain")}: ${label} · ${COMING_SOON_CHAIN_BRAND.name}: ${t("Coming soon")}`
      : `${t("Chain")}: ${label}`;
  return (
    <Tooltip>
      <ResponsivePanel
        headerClassName={pickerStyles.header}
        onOpenChange={setOpen}
        open={open}
        title={t("Filter by chain")}
        trigger={
          <TooltipTrigger
            aria-label={triggerLabel}
            className={cn(
              pickerStyles.trigger,
              selected !== "all" && pickerStyles.single,
              compact && pickerStyles.compact,
              className,
            )}
            delay={300}
          >
            <span aria-hidden="true" className={pickerStyles.stack}>
              {compact && selected === "all" ? (
                <LinkRoundAngle size={22} />
              ) : (
                (selected === "all" ? allChainBrands : [selected]).map(
                  (chain) => (
                    <TokenChainIcon
                      chain={chain}
                      key={chain}
                      size={compact ? 24 : 26}
                    />
                  ),
                )
              )}
            </span>
          </TooltipTrigger>
        }
      >
        <div className={pickerStyles.options}>
          {choices.map((choice) => (
            <button
              aria-current={choice === selected ? "true" : undefined}
              aria-pressed={choice === selected}
              className={cn(styles.chainOption, pickerStyles.option)}
              key={choice}
              onClick={() => {
                onValueChange(choice);
                setOpen(false);
              }}
              type="button"
            >
              <span aria-hidden="true" className={pickerStyles.stack}>
                {(choice === "all" ? allChainBrands : [choice]).map((chain) => (
                  <TokenChainIcon chain={chain} key={chain} size={28} />
                ))}
              </span>
              <span>
                {choice === "all" ? t("All chains") : TOKEN_CHAINS[choice].name}
              </span>
              {choice === selected ? (
                <CheckCircle
                  aria-hidden="true"
                  className={styles.selectedCheck}
                  size={18}
                />
              ) : null}
            </button>
          ))}
          {!supportedOnly && (
            <Tooltip>
              <TooltipTrigger
                aria-disabled="true"
                aria-label={`${COMING_SOON_CHAIN_BRAND.name}: ${t("Coming soon")}`}
                className={cn(styles.chainOption, pickerStyles.option)}
                closeOnClick={false}
                delay={300}
                type="button"
              >
                <TokenChainIcon chain="robinhood" size={28} />
                <span>{COMING_SOON_CHAIN_BRAND.name}</span>
                <span className={pickerStyles.comingSoon}>
                  {t("Coming soon")}
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" sideOffset={7}>
                {COMING_SOON_CHAIN_BRAND.name}: {t("Coming soon")}
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </ResponsivePanel>
      <TooltipContent sideOffset={7}>
        <span>{t("Filter by chain")}</span>
        <span>{t(label)}</span>
      </TooltipContent>
    </Tooltip>
  );
}
