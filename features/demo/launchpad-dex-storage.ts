import {
  type LaunchpadBondingReplay,
  parseLaunchpadBondingDemo,
} from "@/lib/launchpad-dex-demo";

export const LAUNCHPAD_DEX_DEMO_STORAGE_KEY = "moonpie:launchpad-dex-demo:v1";
export const LAUNCHPAD_DEX_DEMO_EVENT = "moonpie:launchpad-dex-demo-change";
let memory: LaunchpadBondingReplay | undefined;
let cachedRaw: string | null | undefined;

export function readLaunchpadDexDemo() {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(LAUNCHPAD_DEX_DEMO_STORAGE_KEY);
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      memory = parseLaunchpadBondingDemo(raw);
    }
  } catch {
    /* The in-memory demonstration still works when browser storage is blocked. */
  }
  return memory;
}
export function writeLaunchpadDexDemo(
  value: LaunchpadBondingReplay | undefined,
) {
  memory = value;
  cachedRaw = value ? JSON.stringify(value.journal) : null;
  if (typeof window === "undefined") return;
  try {
    if (cachedRaw)
      window.localStorage.setItem(LAUNCHPAD_DEX_DEMO_STORAGE_KEY, cachedRaw);
    else window.localStorage.removeItem(LAUNCHPAD_DEX_DEMO_STORAGE_KEY);
  } catch {
    /* Never present browser storage as a production database. */
  }
  window.dispatchEvent(new Event(LAUNCHPAD_DEX_DEMO_EVENT));
}
