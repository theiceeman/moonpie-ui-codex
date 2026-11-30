"use client";

import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";
import styles from "./tab.module.css";

/** Shared by standard tabs and Discovery's existing custom tab presentation. */
export const tabTouchTargetClassName = styles.touchTarget;

function Tabs({
  className,
  orientation = "horizontal",
  ...props
}: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      className={cn(
        "group/tabs flex min-w-0 gap-2 data-horizontal:flex-col",
        className,
      )}
      data-orientation={orientation}
      data-slot="tabs"
      orientation={orientation}
      {...props}
    />
  );
}

const tabsListVariants = cva(
  "group/tabs-list inline-flex items-center text-muted-foreground",
  {
    defaultVariants: {
      variant: "default",
    },
    variants: {
      variant: {
        default: "gap-2.5 md:gap-4",
        line: "gap-1 bg-transparent",
      },
    },
  },
);

function TabsList({
  className,
  variant = "default",
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants>) {
  return (
    <TabsPrimitive.List
      className={cn(tabsListVariants({ variant }), styles.list, className)}
      data-slot="tabs-list"
      data-variant={variant}
      {...props}
    />
  );
}

const tabsTriggerVariants = cva(
  "relative flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full border font-control transition-[color,background-color,border-color,box-shadow] duration-(--motion-fast) hover:text-card-foreground focus-visible:border-ring focus-visible:outline-1 focus-visible:outline-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 has-data-[icon=inline-end]:pr-1 has-data-[icon=inline-start]:pl-1 aria-disabled:pointer-events-none aria-disabled:opacity-50 motion-reduce:transition-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    defaultVariants: {
      variant: "default",
      size: "content",
    },
    variants: {
      variant: {
        buy: "border-transparent bg-muted text-muted-foreground hover:text-card-foreground data-active:border-(--success) data-active:bg-(--success)/10 data-active:text-(--success-text) data-active:hover:bg-(--success)/10 data-active:hover:text-(--success-text)",
        choice:
          "rounded-2xl border-border bg-card text-card-foreground hover:border-primary/40 hover:bg-(--control-hover-bg) data-active:border-primary/60 data-active:bg-primary/8 data-active:text-card-foreground data-active:hover:bg-primary/8",
        default:
          "border-border text-muted-foreground hover:bg-(--control-hover-bg) hover:text-(--control-hover-color) data-active:bg-primary data-active:text-primary-foreground data-active:hover:bg-primary data-active:hover:text-primary-foreground",
        sell: "border-transparent bg-muted text-muted-foreground hover:text-card-foreground data-active:border-[#E73F3F] data-active:bg-[#E73F3F]/10 data-active:text-[#E73F3F] data-active:hover:bg-[#E73F3F]/10 data-active:hover:text-[#E73F3F]",
      },
      size: {
        content:
          "h-8.25 px-2.5 text-ui-control md:h-9.25 md:px-4 md:text-ui-tab",
        trade: "h-10.25 px-4 text-ui-tab",
        launch:
          "h-8.25 px-4 text-ui-control md:h-13.75 md:px-10.5 md:text-ui-tab",
      },
    },
  },
);

function TabsTrigger({
  className,
  variant,
  size,
  ...props
}: TabsPrimitive.Tab.Props & VariantProps<typeof tabsTriggerVariants>) {
  return (
    <TabsPrimitive.Tab
      className={cn(
        tabsTriggerVariants({ variant, size }),
        tabTouchTargetClassName,
        className,
      )}
      data-size={size ?? "content"}
      data-slot="tabs-trigger"
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      className={cn("w-full min-w-0 outline-none", className)}
      data-slot="tabs-content"
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants };
