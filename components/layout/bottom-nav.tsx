"use client";

import {
  AddCircle,
  ArrowRightUp,
  Compass,
  MenuDots,
} from "@solar-icons/react-perf/BoldDuotone";
import { usePathname } from "next/navigation";
import { useId, useRef, useState } from "react";
import {
  BottomBar,
  BottomBarItem,
  BottomBarLabel,
} from "@/components/ui/bottombar";
import type { NavigationItem } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import WalletControl from "@/features/wallet/wallet-control";
import { useWallet } from "@/features/wallet/wallet-provider";
import { accountDisplay } from "@/lib/account-display";
import Icon from "@/public/icons";
import { useAnimationPreferences } from "./animation-preferences";
import styles from "./bottom-nav.module.css";
import { useLocale } from "./locale-provider";
import { MoreNavigationSheet } from "./more-navigation-sheet";
import { useBottomNavVisibility } from "./use-bottom-nav-visibility";

const morePaths = new Set([
  "/menu",
  "/bridge",
  "/documentation",
  "/feedback",
  "/terms",
  "/how-it-works",
]);

export function BottomNav({ items }: { items: NavigationItem[] }) {
  const { t } = useLocale();
  const path = usePathname();
  const demo = useLaunchpadDemo();
  const wallet = useWallet();
  const account = wallet.address ?? (demo.preview ? demo.account : undefined);
  const { allowed } = useAnimationPreferences();
  const motion = allowed("updates");
  const [moreOpen, setMoreOpen] = useState(false);
  const [focused, setFocused] = useState(false);
  const [sheetRoute, setSheetRoute] = useState(path);
  const moreTrigger = useRef<HTMLButtonElement>(null);
  const sheetId = useId();
  const visible = useBottomNavVisibility(path, moreOpen || focused);
  if (sheetRoute !== path) {
    setSheetRoute(path);
    setMoreOpen(false);
  }
  return (
    <>
      <BottomBar
        aria-label={t("Main navigation")}
        data-motion={String(motion)}
        data-visible={String(visible)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setFocused(false);
        }}
        onFocusCapture={(event) =>
          setFocused(event.target.matches(":focus-visible"))
        }
        role="navigation"
      >
        {items.map((item) => {
          const more = item.path === "/menu";
          const launch = item.path === "/create";
          const profile = item.path === "/profile";
          const active = more
            ? moreOpen || morePaths.has(path)
            : !moreOpen &&
              (profile ? path.startsWith("/profile/") : path === item.path);
          const external = Boolean(
            /^https?:/.test(item.path) || item.opensNewTab,
          );
          const IconComponent =
            item.path === "/" ? Compass : more ? MenuDots : Icon[item.icon];
          if (profile && !account)
            return (
              <WalletControl
                disconnectedLabel={t("Profile")}
                key={item.path}
                renderTrigger={
                  <BottomBarItem aria-label={t("Profile")} isActive={false}>
                    <span aria-hidden="true" className={styles.icon}>
                      <IconComponent className="size-[23px]" />
                    </span>
                    <BottomBarLabel aria-hidden="true">
                      {t("Profile")}
                    </BottomBarLabel>
                  </BottomBarItem>
                }
              />
            );

          return (
            <BottomBarItem
              aria-controls={more ? sheetId : undefined}
              aria-current={active && !moreOpen ? "page" : undefined}
              aria-expanded={more ? moreOpen : undefined}
              aria-haspopup={more ? "dialog" : undefined}
              aria-label={`${t(item.title)}${external ? ` (${t("opens in a new tab")})` : ""}`}
              buttonRef={more ? moreTrigger : undefined}
              className={launch ? styles.launch : undefined}
              data-motion={launch ? String(motion) : undefined}
              href={
                more
                  ? undefined
                  : profile && account
                    ? accountDisplay(account).profileHref
                    : item.path
              }
              isActive={active}
              key={item.path}
              onClick={more ? () => setMoreOpen(true) : undefined}
              rel={external ? "noopener noreferrer" : undefined}
              target={external ? "_blank" : undefined}
            >
              {launch ? (
                <AddCircle
                  aria-hidden="true"
                  className={styles.plus}
                  size={23}
                  viewBox="7 7 10 10"
                />
              ) : (
                <>
                  <span aria-hidden="true" className={styles.icon}>
                    <IconComponent className="size-[23px]" />
                    {external ? (
                      <ArrowRightUp className={styles.external} size={11} />
                    ) : null}
                  </span>
                  <BottomBarLabel aria-hidden="true">
                    {t(item.path === "/reward" ? "Rewards" : item.title)}
                  </BottomBarLabel>
                </>
              )}
            </BottomBarItem>
          );
        })}
      </BottomBar>
      <MoreNavigationSheet
        id={sheetId}
        onOpenChange={setMoreOpen}
        open={moreOpen}
        triggerRef={moreTrigger}
      />
    </>
  );
}
