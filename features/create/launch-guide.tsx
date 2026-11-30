"use client";

import { ArrowRightUp } from "@solar-icons/react-perf/category/arrows/BoldDuotone";
import { Book2 } from "@solar-icons/react-perf/category/school/BoldDuotone";
import { useId } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import { LocalizedText } from "@/components/ui/localized-text";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { PRODUCT_LINKS } from "@/constants/links";
import { useExecutionMode } from "@/features/execution/launchpad-execution-boundary";
import styles from "./launch-guide.module.css";

/** V1 launch choices, presented alongside the current frontend review flow. */
export function LaunchGuide({ mode }: { mode: "quick" | "structured" }) {
  const { t } = useLocale();
  const executionMode = useExecutionMode();
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className={styles.card}>
      <h2 id={titleId}>
        <Tooltip>
          <TooltipTrigger
            render={
              <a
                aria-label={t("Open the MoonPie guide in a new tab")}
                className={styles.link}
                href={PRODUCT_LINKS.documentation}
                rel="noopener noreferrer"
                target="_blank"
              />
            }
          >
            <Book2 aria-hidden="true" size={18} />
            <span>
              <LocalizedText message="Guide" />
            </span>
            <ArrowRightUp
              aria-hidden="true"
              className={styles.arrow}
              size={16}
            />
          </TooltipTrigger>
          <TooltipContent>
            <LocalizedText message="Open the MoonPie guide in a new tab" />
          </TooltipContent>
        </Tooltip>
      </h2>
      <p>
        {t(
          executionMode !== "demo"
            ? "Review your token details before continuing. Your wallet confirms the next step."
            : mode === "quick"
              ? "Token creation is free. Quick Launch lets you add an optional first buy. Leave it empty to launch without a purchase or its transaction fee."
              : "Token creation is free. Structured Launch lets you reserve 10% to 50% of the token supply for your team. Review the token purchase amount and transaction fee before continuing.",
        )}
      </p>
    </section>
  );
}
