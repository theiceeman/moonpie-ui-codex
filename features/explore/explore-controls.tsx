"use client";

import { Filter, Settings } from "@solar-icons/react-perf/BoldDuotone";
import { useId, useState } from "react";
import { useAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import { Input } from "@/components/ui/input";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { TokenChainFilter } from "@/lib/token-chains";
import { ChainPicker } from "./chain-picker";
import styles from "./explore.module.css";
import {
  defaultRefinements,
  type ExploreRefinements,
  exploreRefinementError,
} from "./explore-data";

export function ExploreFilter({
  filters,
  onApply,
}: {
  filters: ExploreRefinements;
  onApply: (filters: ExploreRefinements) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const id = useId();
  const error = exploreRefinementError(draft);
  const count = [
    filters.verifiedOnly,
    filters.bondedOnly,
    Boolean(filters.minimum),
    Boolean(filters.maximum),
  ].filter(Boolean).length;
  return (
    <ResponsivePanel
      onOpenChange={(next) => {
        if (next) {
          setDraft(filters);
        }
        setOpen(next);
      }}
      open={open}
      title={t("Filter tokens")}
      trigger={
        <button className={styles.control} type="button">
          <Filter aria-hidden="true" size={18} />
          {t("Filter")}
          {count ? <span className={styles.filterCount}>{count}</span> : null}
        </button>
      }
    >
      <form
        className={styles.popupBody}
        onSubmit={(event) => {
          event.preventDefault();
          if (!error) {
            onApply(draft);
            setOpen(false);
          }
        }}
      >
        <label className={styles.checkbox}>
          <input
            checked={draft.verifiedOnly}
            onChange={(event) =>
              setDraft({ ...draft, verifiedOnly: event.target.checked })
            }
            type="checkbox"
          />

          {t("Verified only")}
        </label>
        <label className={styles.checkbox}>
          <input
            checked={draft.bondedOnly}
            onChange={(event) =>
              setDraft({ ...draft, bondedOnly: event.target.checked })
            }
            type="checkbox"
          />

          {t("Bonded only")}
        </label>
        <fieldset className={styles.bounds}>
          <legend>{t("Market cap (USD)")}</legend>
          <label htmlFor={`${id}-minimum`}>
            {t("Minimum")}
            <Input
              aria-describedby={error ? `${id}-error` : undefined}
              aria-invalid={Boolean(error)}
              id={`${id}-minimum`}
              inputMode="decimal"
              nativeInput
              onChange={(event) =>
                setDraft({ ...draft, minimum: event.target.value })
              }
              placeholder={t("No minimum")}
              type="text"
              value={draft.minimum}
            />
          </label>
          <label htmlFor={`${id}-maximum`}>
            {t("Maximum")}
            <Input
              aria-describedby={error ? `${id}-error` : undefined}
              aria-invalid={Boolean(error)}
              id={`${id}-maximum`}
              inputMode="decimal"
              nativeInput
              onChange={(event) =>
                setDraft({ ...draft, maximum: event.target.value })
              }
              placeholder={t("No maximum")}
              type="text"
              value={draft.maximum}
            />
          </label>
        </fieldset>
        {error ? (
          <p className={styles.error} id={`${id}-error`} role="alert">
            {t(error)}
          </p>
        ) : null}
        <div className={styles.popupActions}>
          <button
            className={styles.textButton}
            onClick={() => {
              setDraft(defaultRefinements);
            }}
            type="button"
          >
            {t("Reset")}
          </button>
          <button
            className={styles.apply}
            disabled={Boolean(error)}
            type="submit"
          >
            {t("Apply filters")}
          </button>
        </div>
      </form>
    </ResponsivePanel>
  );
}

export type ExploreDisplay = {
  descriptions: boolean;
  creators: boolean;
  compact: boolean;
  change: boolean;
  ath: boolean;
  age: boolean;
  transactions: boolean;
  volume: boolean;
};

export function ExploreDisplaySettings({
  display,
  onChange,
}: {
  display: ExploreDisplay;
  onChange: (display: ExploreDisplay) => void;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const animation = useAnimationPreferences();
  const animationNoticeId = useId();
  const anyAnimationEnabled = Object.values(animation.preferences).some(
    Boolean,
  );
  return (
    <Tooltip>
      <ResponsivePanel
        onOpenChange={setOpen}
        open={open}
        title={t("Display settings")}
        trigger={
          <TooltipTrigger
            aria-label={t("Display settings")}
            className={`${styles.control} ${styles.iconControl}`}
            delay={300}
          >
            <Settings aria-hidden="true" size={18} />
          </TooltipTrigger>
        }
      >
        <div className={styles.popupBody}>
          <label className={styles.checkbox}>
            <input
              checked={display.descriptions}
              onChange={(event) =>
                onChange({ ...display, descriptions: event.target.checked })
              }
              type="checkbox"
            />

            {t("Show grid descriptions")}
          </label>
          <label className={styles.checkbox}>
            <input
              checked={display.creators}
              onChange={(event) =>
                onChange({ ...display, creators: event.target.checked })
              }
              type="checkbox"
            />

            {t("Show creators")}
          </label>
          <label className={styles.checkbox}>
            <input
              checked={display.compact}
              onChange={(event) =>
                onChange({ ...display, compact: event.target.checked })
              }
              type="checkbox"
            />

            {t("Compact table rows")}
          </label>
          <fieldset className={styles.periodSettings}>
            <legend>{t("Table columns")}</legend>
            {(
              [
                ["change", "Token change"],
                ["ath", "ATH market cap"],
                ["age", "Age"],
                ["transactions", "Transactions"],
                ["volume", "24h volume"],
              ] as const
            ).map(([field, label]) => (
              <label className={styles.checkbox} key={field}>
                <input
                  checked={display[field]}
                  onChange={(event) =>
                    onChange({
                      ...display,
                      [field]: event.target.checked,
                    })
                  }
                  type="checkbox"
                />

                {t(label)}
              </label>
            ))}
          </fieldset>
          <fieldset
            aria-describedby={
              animation.systemReducedMotion ? animationNoticeId : undefined
            }
            className={`${styles.periodSettings} disabled:opacity-60`}
            disabled={animation.systemReducedMotion}
          >
            <legend>{t("Animations")}</legend>
            {(
              [
                ["carousels", "Carousel auto-slide"],
                ["entrances", "Card entrances"],
                ["updates", "Value updates"],
                ["scrolling", "Smooth scrolling"],
              ] as const
            ).map(([category, label]) => (
              <label className={styles.checkbox} key={category}>
                <input
                  checked={animation.preferences[category]}
                  onChange={(event) =>
                    animation.setPreference(category, event.target.checked)
                  }
                  type="checkbox"
                />

                {t(label)}
              </label>
            ))}
            <button
              className={`${styles.textButton} justify-self-start disabled:cursor-default`}
              onClick={() => animation.setAll(!anyAnimationEnabled)}
              type="button"
            >
              {t(anyAnimationEnabled ? "Pause all" : "Enable all")}
            </button>
          </fieldset>
          {animation.systemReducedMotion ? (
            <p className="text-muted-foreground text-xs" id={animationNoticeId}>
              {t(
                "Animations are paused by your device’s reduced-motion setting.",
              )}
            </p>
          ) : null}
        </div>
      </ResponsivePanel>
      <TooltipContent sideOffset={7}>{t("Display settings")}</TooltipContent>
    </Tooltip>
  );
}

export function ExploreChain({
  value = "all",
  onValueChange,
}: {
  value?: TokenChainFilter;
  onValueChange?: (value: TokenChainFilter) => void;
}) {
  return (
    <ChainPicker
      onValueChange={(next) => onValueChange?.(next)}
      value={value}
    />
  );
}
