"use client";

import {
  ArrowRightUp,
  Book2,
  ChatRoundDots,
  DocumentText,
  GasStation,
  Global,
  QuestionCircle,
} from "@solar-icons/react-perf/BoldDuotone";
import { usePathname, useSearchParams } from "next/navigation";
import { type RefObject, useEffect, useRef } from "react";
import Link from "@/components/layout/navigation-link";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { OverlayCloseButton } from "@/components/ui/overlay-close-button";
import {
  NavigationItems,
  SecondaryNavigationItems,
} from "@/constants/navigation";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import { openCookiePreferences } from "@/features/privacy/privacy-provider";
import WalletControl from "@/features/wallet/wallet-control";
import { useWallet } from "@/features/wallet/wallet-provider";
import { accountDisplay } from "@/lib/account-display";
import { openOnboarding } from "@/lib/onboarding";
import { profileTabFromQuery } from "@/lib/profile-tabs";
import { creatorHref } from "@/lib/record-identity";
import { cn } from "@/lib/utils";
import Icon from "@/public/icons";
import { useLocale } from "./locale-provider";
import styles from "./more-navigation-sheet.module.css";

const gas = NavigationItems.find((item) => item.icon === "GasIcon");
const bridge = NavigationItems.find((item) => item.path === "/bridge");
const destinations = [
  ...(gas ? [{ ...gas, title: "Get gas fees", icon: GasStation }] : []),
  ...(bridge ? [{ ...bridge, icon: Icon.BridgeIcon }] : []),
  { path: "/how-it-works", title: "How it works", icon: QuestionCircle },
];

const secondaryIcons = {
  Guide: Book2,
  Telegram: Icon.TelegramIcon,
  "X (Twitter)": Icon.XIcon,
  "Tracked on DefiLlama": Global,
  Feedback: ChatRoundDots,
  "Terms of use": DocumentText,
};

export function MoreNavigationSheet({
  id,
  open,
  onOpenChange,
  triggerRef,
}: {
  id: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  triggerRef: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = useLocale();
  const path = usePathname();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const groups = [
    destinations,
    SecondaryNavigationItems.map((item) => ({
      ...item,
      icon: secondaryIcons[item.title as keyof typeof secondaryIcons] ?? Global,
    })),
  ];

  return (
    <Dialog
      onOpenChange={onOpenChange}
      onOpenChangeComplete={(nextOpen) => {
        if (nextOpen) return;
        const action = afterClose.current;
        afterClose.current = undefined;
        action?.();
      }}
      open={open}
    >
      <DialogContent
        className={styles.sheet}
        finalFocus={triggerRef}
        id={id}
        initialFocus={titleRef}
        mobileSheet
        sheetBreakpoint={1024}
      >
        <div aria-hidden="true" className={styles.handle} />
        <div className={styles.header}>
          <DialogTitle className={styles.title} ref={titleRef} tabIndex={-1}>
            {t("More")}
          </DialogTitle>
          <DialogClose
            render={<OverlayCloseButton aria-label={t("Close menu")} />}
          />
        </div>
        <DialogDescription className="sr-only">
          {t("Find launchpad pages, help, and MoonPie community links.")}
        </DialogDescription>
        <nav aria-label={t("More navigation")} className={styles.body}>
          {groups.map((items, index) => (
            <ul
              className={styles.group}
              key={index === 0 ? "pages" : "community"}
            >
              {index === 0 && (
                <>
                  <MoreProfileEntry onNavigate={() => onOpenChange(false)} />
                  <MoreProfileEntry
                    onNavigate={() => onOpenChange(false)}
                    wishlist
                  />
                </>
              )}
              {items.map((item) => {
                const external =
                  /^https?:/.test(item.path) ||
                  ("opensNewTab" in item && item.opensNewTab === true);
                const ItemIcon = item.icon;
                return (
                  <li key={item.path}>
                    <Link
                      aria-current={path === item.path ? "page" : undefined}
                      className={styles.link}
                      href={item.path}
                      onClick={() => onOpenChange(false)}
                      rel={external ? "noopener noreferrer" : undefined}
                      target={external ? "_blank" : undefined}
                    >
                      <ItemIcon aria-hidden="true" />
                      <span>{t(item.title)}</span>
                      {"badge" in item && item.badge && (
                        <span className="ml-auto rounded-full bg-primary/15 px-2 py-0.5 font-medium text-[11px] text-primary">
                          {t(item.badge)}
                        </span>
                      )}
                      {external ? (
                        <>
                          <ArrowRightUp
                            aria-hidden="true"
                            className={styles.external}
                            size={14}
                          />

                          <span className="sr-only">
                            {t("opens in a new tab")}
                          </span>
                        </>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ))}
          <ul className={styles.group}>
            <li>
              <button
                className={styles.link}
                onClick={() => {
                  afterClose.current = () => openOnboarding("welcome");
                  onOpenChange(false);
                }}
                type="button"
              >
                <Book2 aria-hidden="true" />
                <span>{t("Welcome & updates")}</span>
              </button>
            </li>
            <li>
              <button
                className={styles.link}
                onClick={() => {
                  afterClose.current = openCookiePreferences;
                  onOpenChange(false);
                }}
                type="button"
              >
                <Global aria-hidden="true" />
                <span>{t("Cookie preferences")}</span>
              </button>
            </li>
          </ul>
        </nav>
      </DialogContent>
    </Dialog>
  );
}

function MoreProfileEntry({
  onNavigate,
  wishlist = false,
}: {
  onNavigate: () => void;
  wishlist?: boolean;
}) {
  const { t } = useLocale();
  const path = usePathname();
  const params = useSearchParams();
  const label = wishlist ? "Wishlist" : "Profile";
  const IconComponent = wishlist ? Icon.StarIcon : Icon.CreatorIcon;
  const wallet = useWallet();
  const demo = useLaunchpadDemo();
  const account = wallet.address ?? (demo.preview ? demo.account : undefined);
  const profileRef = useRef<HTMLAnchorElement | null>(null);
  const connectionIntent = useRef(false);
  useEffect(() => {
    if (account && connectionIntent.current) {
      connectionIntent.current = false;
      profileRef.current?.focus();
    }
  }, [account]);
  const content = (
    <>
      <IconComponent aria-hidden="true" />
      <span>{t(label)}</span>
    </>
  );

  return (
    <li>
      {account ? (
        <Link
          aria-current={
            path.toLowerCase() === creatorHref(account).toLowerCase() &&
            wishlist === (profileTabFromQuery(params.get("tab")) === "wishlist")
              ? "page"
              : undefined
          }
          className={styles.link}
          href={`${accountDisplay(account).profileHref}${wishlist ? "&tab=wishlist" : ""}`}
          onNavigate={onNavigate}
          ref={profileRef}
        >
          {content}
        </Link>
      ) : (
        <WalletControl
          buttonClassName={cn(
            styles.link,
            "min-h-[46px] w-full justify-start border-0 bg-transparent text-left font-normal hover:bg-accent hover:text-accent-foreground",
          )}
          disconnectedLabel={t(label)}
          renderTrigger={
            <button
              onClick={() => {
                connectionIntent.current = true;
              }}
              onFocus={() => {
                connectionIntent.current = false;
              }}
              type="button"
            >
              {content}
            </button>
          }
        />
      )}
    </li>
  );
}
