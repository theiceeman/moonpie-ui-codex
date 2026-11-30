"use client";

import { ArrowRightUp, MenuDots } from "@solar-icons/react-perf/BoldDuotone";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";

import type { SecondaryNavigationItem } from "@/constants/types";
import { openCookiePreferences } from "@/features/privacy/privacy-provider";
import { openOnboarding } from "@/lib/onboarding";
import { cn } from "@/lib/utils";
import { useLocale } from "./locale-provider";

export function SecondaryNav({ items }: { items: SecondaryNavigationItem[] }) {
  const { t } = useLocale();
  const afterClose = useRef<(() => void) | undefined>(undefined);
  const important = items.filter((item) =>
    ["Guide", "Telegram", "X (Twitter)"].includes(item.title),
  );
  const more = items.filter((item) => !important.includes(item));
  return (
    <SidebarGroup
      aria-label={t("Footer navigation")}
      className="p-0 group-data-[collapsible=icon]:hidden"
      role="navigation"
    >
      <SidebarGroupContent>
        <SidebarMenu className="gap-0.5">
          {important.map((item) => (
            <SecondaryNavItem item={item} key={item.title} />
          ))}
          {more.length > 0 && (
            <SidebarMenuItem>
              <DropdownMenu
                modal={false}
                onOpenChangeComplete={(open) => {
                  if (open) return;
                  const action = afterClose.current;
                  afterClose.current = undefined;
                  action?.();
                }}
              >
                <DropdownMenuTrigger className="flex h-7 w-full items-center gap-2 rounded-full px-3 py-1 text-left font-medium text-[13px] text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-2 focus-visible:outline-sidebar-ring">
                  <MenuDots aria-hidden="true" size={16} /> {t("More")}
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="start"
                  className="w-52 rounded-xl border border-border p-1.5"
                  side="top"
                  sideOffset={8}
                >
                  {more.map((item) => (
                    <DropdownMenuItem
                      className="rounded-full px-2.5 py-2 text-[13px]"
                      key={item.title}
                      render={
                        <Link
                          href={item.path}
                          rel={
                            /^https?:/.test(item.path)
                              ? "noopener noreferrer"
                              : undefined
                          }
                          target={
                            /^https?:/.test(item.path) ? "_blank" : undefined
                          }
                        />
                      }
                    >
                      {t(item.title)}
                      {/^https?:/.test(item.path) && (
                        <ArrowRightUp
                          aria-hidden="true"
                          className="ml-auto"
                          size={13}
                        />
                      )}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuItem
                    onClick={() => {
                      afterClose.current = () => openOnboarding("welcome");
                    }}
                  >
                    {t("Welcome & updates")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      afterClose.current = openCookiePreferences;
                    }}
                  >
                    {t("Cookie preferences")}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function SecondaryNavItem({ item }: { item: SecondaryNavigationItem }) {
  const { t } = useLocale();
  const pathname = usePathname();
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        className={cn(
          "h-7 cursor-pointer rounded-full px-3 py-1 font-medium text-[13px] transition-colors",
        )}
        id={`nav-main-button-${item.title.toLowerCase().replace(/\s+/g, "-")}`}
        render={
          <Link
            aria-current={pathname === item.path ? "page" : undefined}
            href={item.path}
            rel={/^https?:/.test(item.path) ? "noopener noreferrer" : undefined}
            target={/^https?:/.test(item.path) ? "_blank" : undefined}
          />
        }
        tooltip={t(item.title)}
      >
        {t(item.title)}
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
