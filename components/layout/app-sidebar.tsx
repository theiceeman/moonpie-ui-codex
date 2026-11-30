"use client";

import Image from "next/image";
import { Suspense } from "react";
import Link from "@/components/layout/navigation-link";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  NavigationItems,
  SecondaryNavigationItems,
} from "@/constants/navigation";
import { cn } from "@/lib/utils";
import Icon from "@/public/icons";
import { NavMain } from "./nav-main";
import { SecondaryNav } from "./secondary-nav";
import { SidebarPromotion } from "./sidebar-promotion";

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const { state } = useSidebar();
  const isCollapsed = state === "collapsed";
  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="px-4.5 pt-4">
        <div
          className={cn("flex flex-row items-center justify-between", {
            "flex-col gap-2": isCollapsed,
          })}
        >
          <Link href={"/"}>
            {isCollapsed ? (
              <Icon.MoonPieIcon className="size-6" />
            ) : (
              <Image
                alt="logo"
                height={24}
                src={"/assets/logo/logo.svg"}
                style={{ height: "auto", width: "auto" }}
                width={112}
              />
            )}
          </Link>

          <SidebarTrigger
            className={cn("-ml-1", {
              "": isCollapsed,
            })}
          />
        </div>
      </SidebarHeader>
      <SidebarContent className="px-3 pt-5">
        <Suspense fallback={<div aria-busy="true" className="h-60" />}>
          <NavMain items={NavigationItems} />
        </Suspense>
      </SidebarContent>
      <SidebarFooter className="border-sidebar-border border-t px-3 py-3 group-data-[collapsible=icon]:border-t-0">
        {!isCollapsed && <SidebarPromotion />}
        <SecondaryNav items={SecondaryNavigationItems} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
