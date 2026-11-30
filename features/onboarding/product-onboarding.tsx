"use client";

import {
  AltArrowLeft,
  AltArrowRight,
  ArrowRightUp,
  Book2,
  Compass,
  HandStars,
  Rocket2,
  Stars,
} from "@solar-icons/react-perf/BoldDuotone";
import Image from "next/image";
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useOptionalAnimationPreferences } from "@/components/layout/animation-preferences";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tab";
import { PRODUCT_LINKS } from "@/constants/links";
import { useMediaQuery } from "@/hooks/use-media-query";
import {
  hasCompletedOnboarding,
  ONBOARDING_STORAGE_KEY,
  ONBOARDING_VERSION,
  type OnboardingSection,
  OPEN_ONBOARDING_EVENT,
  onboardingCompletionRecord,
  onboardingSection,
} from "@/lib/onboarding";
import Icon from "@/public/icons";
import { gettingStartedSteps, productUpdates } from "./onboarding-content";
import { OnboardingFeatureVisual } from "./onboarding-feature-visual";
import styles from "./product-onboarding.module.css";

export { openOnboarding } from "@/lib/onboarding";

// Browsers that block persistence still dismiss once during this mounted app session.
let completedInThisSession = false;

type ProductOnboardingProps = {
  onReady?: () => void;
  onOpenChange?: (open: boolean) => void;
};

export function ProductOnboarding({
  onReady,
  onOpenChange,
}: ProductOnboardingProps) {
  const { ready, t } = useLocale();
  const mobile = useMediaQuery("(max-width: 767px)");
  const animation = useOptionalAnimationPreferences();
  const [open, setOpen] = useState(false);
  const [section, setSection] = useState<OnboardingSection>("welcome");
  const initialized = useRef(false);
  const requestedSection = useRef<OnboardingSection | undefined>(undefined);
  const lifecycle = useRef({ onReady, onOpenChange });
  const title = useRef<HTMLHeadingElement>(null);
  const main = useRef<HTMLDivElement>(null);
  const changeSection = useCallback((next: OnboardingSection) => {
    setSection(next);
    if (main.current) main.current.scrollTop = 0;
  }, []);

  useEffect(() => {
    lifecycle.current = { onReady, onOpenChange };
  }, [onReady, onOpenChange]);

  const changeOpen = useCallback((next: boolean) => {
    setOpen(next);
    lifecycle.current.onOpenChange?.(next);
  }, []);

  useEffect(() => {
    const openRequested = (event: Event) => {
      const requested = onboardingSection(
        (event as CustomEvent<{ section?: unknown }>).detail?.section,
      );
      requestedSection.current = requested;
      changeSection(requested);
      if (initialized.current) changeOpen(true);
    };
    window.addEventListener(OPEN_ONBOARDING_EVENT, openRequested);
    return () =>
      window.removeEventListener(OPEN_ONBOARDING_EVENT, openRequested);
  }, [changeOpen, changeSection]);

  useEffect(() => {
    if (!ready || initialized.current) return;
    initialized.current = true;
    let complete = completedInThisSession;
    try {
      complete ||= hasCompletedOnboarding(
        localStorage.getItem(ONBOARDING_STORAGE_KEY),
      );
    } catch {
      /* The current session remains usable without browser storage. */
    }
    const requested = requestedSection.current;
    if (requested) changeSection(requested);
    changeOpen(Boolean(requested || !complete));
    lifecycle.current.onReady?.();
  }, [ready, changeOpen, changeSection]);

  const dismiss = useCallback(() => {
    completedInThisSession = true;
    try {
      localStorage.setItem(
        ONBOARDING_STORAGE_KEY,
        onboardingCompletionRecord(),
      );
    } catch {
      /* Completion is remembered for this session if storage is blocked. */
    }
    changeOpen(false);
  }, [changeOpen]);

  return (
    <Dialog
      disablePointerDismissal
      onOpenChange={(next) => {
        if (next) changeOpen(true);
        else dismiss();
      }}
      open={open}
    >
      <DialogContent
        className={styles.popup}
        data-motion={animation?.allowed("entrances") !== false}
        data-onboarding-version={ONBOARDING_VERSION}
        initialFocus={title}
        mobileSheet
      >
        <DialogTitle className="sr-only" ref={title} tabIndex={-1}>
          {t("Welcome to MoonPie")}
        </DialogTitle>
        <DialogDescription className="sr-only">
          {t("Explore what’s new and choose how to get started.")}
        </DialogDescription>
        <DialogClose
          className={styles.close}
          render={<OverlayCloseButton aria-label={t("Close welcome guide")} />}
        />

        <Tabs
          className={styles.workspace}
          onValueChange={(value) => changeSection(onboardingSection(value))}
          orientation={mobile ? "horizontal" : "vertical"}
          value={section}
        >
          <aside className={styles.sidebar}>
            <div className={styles.brand}>
              <Icon.MoonPieIcon aria-hidden="true" className="size-7" />
              <span>MoonPie</span>
            </div>
            <TabsList
              aria-label={t("MoonPie welcome guide")}
              className={styles.tabs}
            >
              <TabsTrigger className={styles.tab} value="welcome">
                <HandStars aria-hidden="true" size={18} />
                {t("Welcome")}
              </TabsTrigger>
              <TabsTrigger className={styles.tab} value="whats-new">
                <Stars aria-hidden="true" size={18} />
                {t("What’s new")}
              </TabsTrigger>
              <TabsTrigger className={styles.tab} value="get-started">
                <Rocket2 aria-hidden="true" size={18} />
                {t("Get started")}
              </TabsTrigger>
            </TabsList>
            <a
              className={styles.docsLink}
              href={PRODUCT_LINKS.documentation}
              rel="noopener noreferrer"
              target="_blank"
            >
              <Book2 aria-hidden="true" size={17} />
              {t("Learn how it works")}
              <ArrowRightUp aria-hidden="true" size={14} />
              <span className="sr-only">{t(" (opens in a new tab)")}</span>
            </a>
          </aside>
          <div className={styles.main} data-scrollbar-reveal ref={main}>
            <TabsContent
              className={styles.panel}
              data-active={section === "welcome" || undefined}
              value="welcome"
            >
              <div className={styles.welcome}>
                <div aria-hidden="true" className={styles.art}>
                  <Image
                    alt=""
                    height={420}
                    loading="eager"
                    sizes="(max-width: 767px) 280px, 380px"
                    src="/assets/onboarding/welcome.png"
                    width={560}
                  />
                </div>
                <p className={styles.eyebrow}>
                  {t("A new chapter for your ideas")}
                </p>
                <h2>{t("Your next idea starts here.")}</h2>
                <p className={styles.description}>
                  {t(
                    "Discover tokens, bring your own to life and find your community. Welcome to the new MoonPie.",
                  )}
                </p>
                <div className={styles.actions}>
                  <Button onClick={() => changeSection("whats-new")} size="sm">
                    {t("See what’s new")}
                    <AltArrowRight aria-hidden="true" size={17} />
                  </Button>
                  <Link
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                    href="/"
                    onClick={dismiss}
                  >
                    {t("Explore tokens")}
                  </Link>
                </div>
              </div>
            </TabsContent>
            <TabsContent
              className={styles.panel}
              data-active={section === "whats-new" || undefined}
              value="whats-new"
            >
              <WhatsNew
                active={open && section === "whats-new"}
                onGetStarted={() => changeSection("get-started")}
              />
            </TabsContent>
            <TabsContent
              className={styles.panel}
              data-active={section === "get-started" || undefined}
              value="get-started"
            >
              <div className={styles.started}>
                <div className={styles.startedHeading}>
                  <div>
                    <p className={styles.eyebrow}>
                      {t("Find your own way to the moon")}
                    </p>
                    <h2>{t("A few steps. A world of ideas.")}</h2>
                  </div>
                  <Image
                    alt=""
                    className={styles.startedArt}
                    height={230}
                    sizes="(max-width: 767px) 150px, 180px"
                    src="/assets/onboarding/get-started.png"
                    width={300}
                  />
                </div>
                <ol className={styles.steps}>
                  {gettingStartedSteps.map((step, index) => (
                    <li key={step.id}>
                      <span aria-hidden="true" className={styles.stepNumber}>
                        {index + 1}
                      </span>
                      <div>
                        <h3>{t(step.title)}</h3>
                        <p>{t(step.description)}</p>
                      </div>
                    </li>
                  ))}
                </ol>
                <div className={styles.actions}>
                  <Link
                    className={buttonVariants({ size: "sm" })}
                    href="/create"
                    onClick={dismiss}
                  >
                    <Rocket2 aria-hidden="true" size={18} />
                    {t("Create token")}
                  </Link>
                  <Link
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                    href="/"
                    onClick={dismiss}
                  >
                    <Compass aria-hidden="true" size={18} />
                    {t("Explore tokens")}
                  </Link>
                </div>
              </div>
            </TabsContent>
            <a
              className={styles.mobileDocs}
              href={PRODUCT_LINKS.documentation}
              rel="noopener noreferrer"
              target="_blank"
            >
              <Book2 aria-hidden="true" size={16} />
              {t("Learn how it works")}
              <ArrowRightUp aria-hidden="true" size={14} />
              <span className="sr-only">{t(" (opens in a new tab)")}</span>
            </a>
          </div>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function WhatsNew({
  active,
  onGetStarted,
}: {
  active: boolean;
  onGetStarted: () => void;
}) {
  const { t } = useLocale();
  const animation = useOptionalAnimationPreferences();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [selection, setSelection] = useState({ index: 0, direction: "next" });
  const { index } = selection;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(true);
  const canAutoplay =
    !reducedMotion && animation?.allowed("carousels") !== false;
  const slide = productUpdates[index];
  const select = useCallback((next: number) => {
    setSelection((current) => {
      const index = (next + productUpdates.length) % productUpdates.length;
      return {
        index,
        direction: index >= current.index ? "next" : "previous",
      };
    });
  }, []);

  useEffect(() => {
    const update = () => setVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", update);
    update();
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (!active || !canAutoplay || hovered || focused || !visible) return;
    const timer = window.setTimeout(() => select(index + 1), 8000);
    return () => window.clearTimeout(timer);
  }, [active, canAutoplay, hovered, focused, visible, index, select]);

  return (
    <section
      aria-label={t("What’s new in MoonPie")}
      aria-roledescription={t("carousel")}
      className={styles.updates}
      data-motion={canAutoplay}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          setFocused(false);
      }}
      onFocusCapture={(event) =>
        setFocused(event.target.matches(":focus-visible"))
      }
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
    >
      <div className={styles.updateTopline}>
        <p className={styles.eyebrow}>
          {t("The same MoonPie. A fresh perspective.")}
        </p>
      </div>
      <div
        aria-atomic="true"
        aria-live={focused || hovered || !canAutoplay ? "polite" : "off"}
      >
        <div
          className={styles.slide}
          data-motion={animation?.allowed("entrances") !== false}
          key={slide.id}
        >
          <OnboardingFeatureVisual alt={slide.screenshotAlt} id={slide.id} />
          <h2>{t(slide.title)}</h2>
          <p className={styles.description}>{t(slide.description)}</p>
        </div>
      </div>
      <div className={styles.updateFooter}>
        <div className={styles.carouselControls}>
          <Button
            aria-label={t("Previous update")}
            className={styles.arrow}
            onClick={() => select(index - 1)}
            size="icon"
            variant="outline"
          >
            <AltArrowLeft aria-hidden="true" size={18} />
          </Button>
          <div
            className={styles.indicators}
            data-direction={selection.direction}
            style={{ "--slide-index": index } as CSSProperties}
          >
            <span aria-hidden="true" className={styles.activeLine} />
            {productUpdates.map((update, number) => (
              <button
                aria-label={t("Show update {number}: {title}", {
                  number: number + 1,
                  title: t(update.title),
                })}
                aria-pressed={index === number}
                className={styles.lineButton}
                key={update.id}
                onClick={() => select(number)}
                type="button"
              >
                <span aria-hidden="true" />
              </button>
            ))}
          </div>
          <Button
            aria-label={t("Next update")}
            className={styles.arrow}
            onClick={() => select(index + 1)}
            size="icon"
            variant="outline"
          >
            <AltArrowRight aria-hidden="true" size={18} />
          </Button>
        </div>
        <p className="sr-only">
          {t("{current} of {total}", {
            current: index + 1,
            total: productUpdates.length,
          })}
        </p>
        <Button onClick={onGetStarted} size="sm" variant="outline">
          {t("Get started")}
          <AltArrowRight aria-hidden="true" size={17} />
        </Button>
      </div>
    </section>
  );
}
