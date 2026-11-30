export type MoonTalkUnreadMessage = Readonly<{ id: string; address: string }>;

export type MoonTalkUnreadState = Readonly<{
  contextKey: string;
  initialized: boolean;
  knownIds: ReadonlySet<string>;
  unreadIds: ReadonlySet<string>;
  count: number;
}>;

export function createMoonTalkUnreadState(
  contextKey: string,
): MoonTalkUnreadState {
  return {
    contextKey,
    initialized: false,
    knownIds: new Set(),
    unreadIds: new Set(),
    count: 0,
  };
}

/** Initial history is a baseline; only subsequently observed messages are new. */
export function observeMoonTalkUnread(
  state: MoonTalkUnreadState,
  {
    contextKey,
    messages,
    selfAddress,
    active,
    baselineIds,
  }: {
    contextKey: string;
    messages: readonly MoonTalkUnreadMessage[];
    selfAddress?: string;
    active: boolean /** Retained adapter history may be restored after the first render. */;
    baselineIds?: readonly string[];
  },
): MoonTalkUnreadState {
  const reset = state.contextKey !== contextKey || !state.initialized;
  const knownIds = new Set(reset ? (baselineIds ?? []) : state.knownIds);
  const unreadIds = new Set(reset || active ? [] : state.unreadIds);
  const self = selfAddress?.toLowerCase();
  for (const message of messages) {
    if (!message.id || knownIds.has(message.id)) continue;
    knownIds.add(message.id);
    if (!reset && !active && message.address.toLowerCase() !== self)
      unreadIds.add(message.id);
  }
  if (
    !reset &&
    knownIds.size === state.knownIds.size &&
    unreadIds.size === state.unreadIds.size
  )
    return state;
  return {
    contextKey,
    initialized: true,
    knownIds,
    unreadIds,
    count: unreadIds.size,
  };
}

export function clearMoonTalkUnread(
  state: MoonTalkUnreadState,
): MoonTalkUnreadState {
  if (state.count === 0) return state;
  return { ...state, unreadIds: new Set(), count: 0 };
}

export function formatMoonTalkUnreadCount(count: number): string {
  if (!Number.isSafeInteger(count) || count <= 0) return "";
  return count >= 90 ? "90+" : String(count);
}
