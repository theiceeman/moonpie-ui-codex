"use client";

import { ArrowRight } from "@solar-icons/react-perf/BoldDuotone";
import ImageComponent from "@/components/image-component";
import { useLocale } from "@/components/layout/locale-provider";
import { NavigationContent } from "@/components/layout/navigation-content";
import Link from "@/components/layout/navigation-link";
import { buttonVariants } from "@/components/ui/button";
import styles from "./not-found-view.module.css";

export default function NotFoundView({
  embedded = false,
}: {
  embedded?: boolean;
}) {
  const { t } = useLocale();
  const Page = embedded ? "div" : NavigationContent;
  const Content = embedded ? "section" : "main";

  return (
    <Page className={styles.page} data-embedded={embedded || undefined}>
      {!embedded && (
        <header className={styles.header}>
          <Link
            aria-label={t("MoonPie home")}
            className={styles.brand}
            href="/"
          >
            <ImageComponent
              alt=""
              height={32}
              loading="eager"
              src="/assets/logo/logo.svg"
              width={145}
            />
          </Link>
        </header>
      )}
      <Content aria-labelledby="not-found-title" className={styles.content}>
        <div aria-hidden="true" className={styles.artwork}>
          <span className={styles.code}>404</span>
          <ImageComponent
            alt=""
            className={styles.mascot}
            height={1086}
            loading="eager"
            src="/assets/onboarding/welcome.png"
            width={1448}
          />
        </div>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>{t("Page not found")}</p>
          <h1 className={styles.title} id="not-found-title">
            {t("This page is off orbit.")}
          </h1>
          <p className={styles.description}>
            {t(
              "We couldn’t find the page you’re looking for. Check the link, or head back to Explore.",
            )}
          </p>
          <Link
            className={buttonVariants({
              size: "lg",
              className: styles.explore,
            })}
            href="/"
          >
            {t("Explore tokens")}
            <ArrowRight aria-hidden="true" size={18} />
          </Link>
        </div>
      </Content>
    </Page>
  );
}
