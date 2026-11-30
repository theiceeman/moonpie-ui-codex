export const profileTabs = [
  "created",
  "holdings",
  "wishlist",
  "rewards",
] as const;
export type ProfileTab = (typeof profileTabs)[number];

/** Keep earlier favorites links working while exposing the current Wishlist name. */
export function profileTabFromQuery(value?: string | null): ProfileTab {
  if (value === "favorites" || value === "favorite") return "wishlist";
  return profileTabs.find((tab) => tab === value) ?? "created";
}

/** Change only the profile tab, retaining chain and local-preview context. */
export function profileTabSearch(search: string, tab: ProfileTab) {
  const params = new URLSearchParams(search);
  if (tab === "created") params.delete("tab");
  else params.set("tab", tab);
  const query = params.toString();
  return query ? `?${query}` : "";
}
