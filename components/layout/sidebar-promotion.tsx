"use client";

import { ArrowRightUp, Gift } from "@solar-icons/react-perf/BoldDuotone";
import Link from "@/components/layout/navigation-link";
import { useLocale } from "./locale-provider";
import styles from "./sidebar-promotion.module.css";

export function SidebarPromotion() {
  const { t } = useLocale();
  return (
    <Link className={styles.card} href="/reward">
      <span aria-hidden="true" className={styles.art}>
        <span className={styles.ring} />
        <span className={styles.orbit} />
        <Gift className={styles.gift} size={28} />
      </span>
      <span className={styles.title}>{t("Better together")}</span>
      <span className={styles.copy}>{t("Bring your crew to MoonPie.")}</span>
      <span className={styles.action}>
        {t("Explore rewards")} <ArrowRightUp aria-hidden="true" size={14} />
      </span>
    </Link>
  );
}
