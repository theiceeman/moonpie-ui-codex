"use client";

import {
  AddCircle,
  ArrowRightUp,
  Compass,
} from "@solar-icons/react-perf/BoldDuotone";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import Link from "@/components/layout/navigation-link";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  SidebarProfileItem,
  SidebarWishlistItem,
} from "@/constants/navigation";
import type { NavigationItem } from "@/constants/types";
import { useLaunchpadDemo } from "@/features/demo/launchpad-demo-provider";
import WalletControl from "@/features/wallet/wallet-control";
import { useWallet } from "@/features/wallet/wallet-provider";
import { accountDisplay } from "@/lib/account-display";
import { profileTabFromQuery } from "@/lib/profile-tabs";
import { creatorHref } from "@/lib/record-identity";
import { cn } from "@/lib/utils";
import Icon from "@/public/icons";
import { useLocale } from "./locale-provider";
import { SidebarLabel } from "./sidebar-label";

const itemClassName =
  "h-8.5 cursor-pointer rounded-full px-2 py-1.5 font-semibold text-[13px] text-card-foreground transition-colors group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-8.5! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:gap-0 group-data-[collapsible=icon]:p-0! [&_svg]:size-5";

export function NavMain({ items }: { items: NavigationItem[] }) {
  const navigation = items.flatMap((item) =>
    item.path === "/reward"
      ? [item, SidebarProfileItem, SidebarWishlistItem]
      : [item],
  );
  return (
    <SidebarGroup className="p-0">
      <SidebarGroupContent>
        <SidebarMenu className="gap-1">
          {navigation.map((item) =>
            item === SidebarProfileItem ? (
              <ProfileNavItem key={item.title} />
            ) : item === SidebarWishlistItem ? (
              <ProfileNavItem key={item.title} wishlist />
            ) : (
              <NavMainItem item={item} key={item.title} />
            ),
          )}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function ProfileNavItem({ wishlist = false }: { wishlist?: boolean }) {
  const { t } = useLocale();
  const path = usePathname();
  const params = useSearchParams();
  const label = wishlist ? "Wishlist" : "Profile";
  const IconComponent = wishlist ? Icon.StarIcon : Icon.CreatorIcon;
  const wallet = useWallet();
  const demo = useLaunchpadDemo();
  const account = wallet.address ?? (demo.preview ? demo.account : undefined);
  const profileRef = useRef<HTMLElement | null>(null);
  const connectionIntent = useRef(false);
  const isActive = Boolean(
    account &&
      path.toLowerCase() === creatorHref(account).toLowerCase() &&
      wishlist === (profileTabFromQuery(params.get("tab")) === "wishlist"),
  );
  useEffect(() => {
    if (account && connectionIntent.current) {
      connectionIntent.current = false;
      profileRef.current?.focus();
    }
  }, [account]);
  const content = (
    <>
      <IconComponent
        aria-hidden="true"
        className={cn("size-5 text-sidebar-foreground/70", {
          "text-primary": isActive,
        })}
      />

      <SidebarLabel>{t(label)}</SidebarLabel>
    </>
  );

  return (
    <SidebarMenuItem>
      {account ? (
        <SidebarMenuButton
          className={itemClassName}
          id={wishlist ? "nav-main-button-wishlist" : "nav-main-button-profile"}
          isActive={isActive}
          ref={(node) => {
            profileRef.current = node;
          }}
          render={
            <Link
              aria-current={isActive ? "page" : undefined}
              aria-label={t(label)}
              href={`${accountDisplay(account).profileHref}${wishlist ? "&tab=wishlist" : ""}`}
            />
          }
          tooltip={t(label)}
        >
          {content}
        </SidebarMenuButton>
      ) : (
        <WalletControl
          buttonClassName={cn(
            itemClassName,
            "w-full justify-start gap-2.5 border-0 bg-transparent hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring",
          )}
          disconnectedLabel={t(label)}
          renderTrigger={
            <SidebarMenuButton
              className={cn(
                itemClassName,
                "justify-start bg-transparent hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
              )}
              id={
                wishlist
                  ? "nav-main-button-wishlist"
                  : "nav-main-button-profile"
              }
              onClick={() => {
                connectionIntent.current = true;
              }}
              onFocus={() => {
                // Closing the chooser returns here; a later unrelated wallet
                // connection must not steal focus back to the sidebar.
                connectionIntent.current = false;
              }}
              tooltip={t(label)}
            >
              {content}
            </SidebarMenuButton>
          }
        />
      )}
    </SidebarMenuItem>
  );
}

function NavMainItem({ item }: { item: NavigationItem }) {
  const { t } = useLocale();
  const path = usePathname();
  const { state } = useSidebar();
  const isActive = path === item.path;
  const isLaunch = item.path === "/create";
  const IconComponent = Icon[item.icon];
  return (
    <SidebarMenuItem
      className={
        isLaunch ? "mt-6 border-sidebar-border border-t pt-5" : undefined
      }
    >
      <SidebarMenuButton
        className={cn(
          itemClassName,
          isLaunch &&
            "h-9 justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/85 hover:text-primary-foreground active:bg-primary/85 active:text-primary-foreground data-active:bg-primary data-active:font-semibold data-active:text-primary-foreground data-open:hover:bg-primary/85 data-open:hover:text-primary-foreground",
        )}
        id={`nav-main-button-${item.title.toLowerCase().replace(/\s+/g, "-")}`}
        isActive={isActive}
        render={
          <Link
            aria-current={isActive ? "page" : undefined}
            aria-label={t(item.title)}
            href={item.path}
            rel={
              /^https?:/.test(item.path) || item.opensNewTab
                ? "noopener noreferrer"
                : undefined
            }
            target={
              /^https?:/.test(item.path) || item.opensNewTab
                ? "_blank"
                : undefined
            }
          />
        }
        tooltip={t(item.title)}
      >
        {isLaunch && state === "collapsed" ? (
          <AddCircle
            aria-hidden="true"
            className="text-primary-foreground [&>path:first-child]:hidden"
            viewBox="7 7 10 10"
          />
        ) : IconComponent ? (
          item.path === "/" ? (
            <Compass
              className={cn("size-5 text-sidebar-foreground/70", {
                "text-primary": isActive && !isLaunch,
                "text-primary-foreground": isLaunch,
              })}
            />
          ) : (
            <IconComponent
              className={cn("size-5 text-sidebar-foreground/70", {
                "text-primary": isActive && !isLaunch,
                "text-primary-foreground": isLaunch,
              })}
            />
          )
        ) : null}
        <SidebarLabel>{t(item.title)}</SidebarLabel>
        {item.badge && (
          <span className="ml-auto rounded-full bg-primary/15 px-2 py-0.5 font-medium text-[11px] text-primary group-data-[collapsible=icon]:hidden">
            {t(item.badge)}
          </span>
        )}
        {item.opensNewTab && (
          <ArrowRightUp
            aria-hidden="true"
            className="ml-auto size-3.5! group-data-[collapsible=icon]:hidden"
          />
        )}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
