import { PRODUCT_LINKS } from "./links";
import type { NavigationItem, SecondaryNavigationItem } from "./types";

/** Sidebar intent; the connected address supplies the actual profile route. */
export const SidebarProfileItem: NavigationItem = {
  icon: "CreatorIcon",
  isActive: true,
  path: "/profile",
  title: "Profile",
};
export const SidebarWishlistItem: NavigationItem = {
  icon: "StarIcon",
  isActive: true,
  path: "/profile?tab=wishlist",
  title: "Wishlist",
};

export const NavigationItems: Array<NavigationItem> = [
  {
    icon: "MoonPieIcon",
    isActive: true,
    path: "/",
    title: "Explore",
  },
  {
    icon: "GiftIcon",
    isActive: true,
    path: "/reward",
    title: "Reward",
  },
  {
    icon: "BridgeIcon",
    opensNewTab: true,
    isActive: true,
    path: "/bridge",
    title: "Bridge",
    badge: "New",
  },
  {
    icon: "GasIcon",
    opensNewTab: true,
    isActive: true,
    path: "http://app.assetchain.org/gasstation",
    title: "Get gas fees",
  },
  {
    icon: "LaunchIcon",
    isActive: true,
    path: "/create",
    title: "Launch Token",
  },
];

export const SecondaryNavigationItems: SecondaryNavigationItem[] = [
  {
    isActive: true,
    path: PRODUCT_LINKS.documentation,
    title: "Guide",
  },
  {
    isActive: true,
    path: PRODUCT_LINKS.telegram,
    title: "Telegram",
  },
  {
    isActive: true,
    path: "https://x.com/MoonPieFun",
    title: "X (Twitter)",
  },
  {
    isActive: true,
    path: "https://defillama.com/protocol/moonpie",
    title: "Tracked on DefiLlama",
  },
  {
    isActive: true,
    path: PRODUCT_LINKS.feedback,
    title: "Feedback",
  },
  {
    isActive: true,
    path: PRODUCT_LINKS.terms,
    title: "Terms of use",
  },
];

export const bottomNavItems: NavigationItem[] = [
  {
    icon: "MoonPieIcon",
    isActive: true,
    path: "/",
    title: "Explore",
  },
  {
    icon: "GiftIcon",
    isActive: true,
    path: "/reward",
    title: "Creator Reward",
  },
  {
    icon: "LaunchIcon",
    isActive: true,
    path: "/create",
    title: "Launch your token",
  },
  {
    icon: "CreatorIcon",
    isActive: true,
    path: "/profile",
    title: "Profile",
  },
  {
    icon: "WidgetIcon",
    isActive: true,
    path: "/menu",
    title: "More",
  },
];
