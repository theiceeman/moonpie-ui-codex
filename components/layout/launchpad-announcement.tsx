"use client";

import { ArrowRightUp, CloseCircle } from "@solar-icons/react-perf/BoldDuotone";
import { AnimatePresence, motion } from "framer-motion";
import { type MouseEvent, useEffect, useRef, useState } from "react";
import { useLocale } from "@/components/layout/locale-provider";
import Link from "@/components/layout/navigation-link";
import { BRIDGE_DESTINATION, BRIDGE_SOURCES } from "@/lib/bridge-networks";
import { useAnimationPreferences } from "./animation-preferences";
import styles from "./launchpad-announcement.module.css";

const dismissalKey = "MoonPie-announcement-dismissed";
const messages = [
  "Welcome to MoonPie V2. A fresh look for your next launch.",
  "Same MoonPie spirit. Explore where it started.",
  "Bridge from {count} networks to {destination} with MoonPie Bridge.",
] as const;

export default function LaunchpadAnnouncement() {
  const { t: tr } = useLocale();

  const animation = useAnimationPreferences();
  const motionAllowed = animation.allowed("entrances");
  const [dismissed, setDismissed] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const wrapperRef = useRef<HTMLElement>(null);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(dismissalKey) === "1") {
        document.documentElement.dataset.launchpadAnnouncementDismissed =
          "true";
        setDismissed(true);
        setHidden(true);
      }
    } catch {
      // Dismissal still works in this mounted session when storage is blocked.
    }
  }, []);

  useEffect(() => {
    if (!motionAllowed || dismissed || hovered || focused) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const pause = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const schedule = () => {
      pause();
      if (!document.hidden)
        timer = setInterval(() => {
          setIndex((current) => (current + 1) % messages.length);
        }, 6000);
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      pause();
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [motionAllowed, dismissed, hovered, focused]);

  const dismiss = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0) {
      const nextControl = Array.from(
        event.currentTarget
          .closest("header")
          ?.querySelectorAll<HTMLElement>(
            "a[href],button,input,[tabindex='0']",
          ) ?? [],
      ).find(
        (element) =>
          !wrapperRef.current?.contains(element) &&
          !element.matches(":disabled,[aria-hidden='true']") &&
          element.getClientRects().length > 0,
      );
      nextControl?.focus({ preventScroll: true });
    }
    try {
      sessionStorage.setItem(dismissalKey, "1");
    } catch {
      // The current header can still dismiss without browser storage.
    }
    setDismissed(true);
  };

  if (hidden) return null;
  const visibleIndex = motionAllowed ? index : 0;
  const bridgeMessage = visibleIndex === 2;
  return (
    <motion.aside
      animate={
        dismissed ? { height: 0, opacity: 0 } : { height: "auto", opacity: 1 }
      }
      aria-hidden={dismissed || undefined}
      aria-label={tr("MoonPie announcement")}
      className={styles.wrapper}
      data-motion-disabled={!motionAllowed || undefined}
      inert={dismissed || undefined}
      initial={false}
      onAnimationComplete={() => {
        if (dismissed) {
          document.documentElement.dataset.launchpadAnnouncementDismissed =
            "true";
          setHidden(true);
        }
      }}
      onBlurCapture={(event) => {
        if (
          !(event.relatedTarget instanceof Node) ||
          !event.currentTarget.contains(event.relatedTarget)
        )
          setFocused(false);
      }}
      onFocusCapture={() => setFocused(true)}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      ref={wrapperRef}
      transition={
        motionAllowed
          ? {
              height: { duration: 0.28, ease: [0.2, 0.8, 0.2, 1] },
              opacity: { duration: 0.2 },
            }
          : { duration: 0 }
      }
    >
      <div className={styles.content}>
        <AnimatePresence initial={false} mode="wait">
          <motion.div
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            className={styles.announcement}
            exit={
              motionAllowed ? { opacity: 0, y: -5, filter: "blur(3px)" } : {}
            }
            initial={
              motionAllowed ? { opacity: 0, y: 7, filter: "blur(3px)" } : false
            }
            key={visibleIndex}
            transition={
              motionAllowed
                ? {
                    y: { type: "spring", stiffness: 175, damping: 20 },
                    opacity: { duration: 0.2 },
                    filter: { duration: 0.28 },
                  }
                : { duration: 0 }
            }
          >
            <div className={styles.messageSlot}>
              <p className={styles.message}>
                {tr(messages[visibleIndex], {
                  count: BRIDGE_SOURCES.length,
                  destination: BRIDGE_DESTINATION.name,
                })}
              </p>
            </div>
            <Link
              className={styles.link}
              href={bridgeMessage ? "/bridge" : "https://moonpie.fun/"}
              rel={bridgeMessage ? undefined : "noopener noreferrer"}
              target={bridgeMessage ? undefined : "_blank"}
            >
              {tr(bridgeMessage ? "Open Bridge" : "View legacy launchpad")}
              <ArrowRightUp
                aria-hidden="true"
                className={styles.arrow}
                size={15}
              />

              {!bridgeMessage && (
                <span className="sr-only">{tr(" (opens in a new tab)")}</span>
              )}
            </Link>
          </motion.div>
        </AnimatePresence>
        <button
          aria-label={tr("Dismiss announcement")}
          className={styles.close}
          onClick={dismiss}
          type="button"
        >
          <CloseCircle aria-hidden="true" size={19} />
        </button>
      </div>
    </motion.aside>
  );
}
