import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clearMoonTalkUnread,
  createMoonTalkUnreadState,
  formatMoonTalkUnreadCount,
  observeMoonTalkUnread,
} from "../lib/moon-talk-unread.ts";

const contextKey = "bnb:1:demo:account:session";
const selfAddress = "0xSELF";
const message = (id, address = "0xother") => ({ id, address });
const observe = (state, messages, overrides = {}) =>
  observeMoonTalkUnread(state, {
    contextKey,
    messages,
    selfAddress,
    active: false,
    ...overrides,
  });

test("initial roots and replies establish a read baseline, including an empty room", () => {
  const initial = createMoonTalkUnreadState(contextKey);
  const baseline = observe(initial, [message("root"), message("reply")]);
  assert.equal(baseline.count, 0);
  assert.deepEqual([...baseline.knownIds], ["root", "reply"]);
  assert.equal(
    observe(baseline, [message("reply"), message("root")]),
    baseline,
  );
  const empty = observe(initial, []);
  assert.equal(empty.initialized, true);
  assert.equal(observe(empty, [message("first")]).count, 1);
  assert.equal(initial.initialized, false);
  assert.equal(initial.knownIds.size, 0);
});

test("unseen other-author roots and replies count once; own posts and likes do not", () => {
  const baseline = observe(createMoonTalkUnreadState(contextKey), [
    message("old"),
  ]);
  const updated = observe(baseline, [
    message("old"),
    message("root"),
    message("reply"),
    message("root"),
    message("own", "0xself"),
  ]);
  assert.equal(updated.count, 2);
  assert.deepEqual([...updated.unreadIds], ["root", "reply"]);
  assert.equal(updated.knownIds.has("own"), true);
  assert.equal(observe(updated, [message("old"), message("root")]), updated);
  assert.equal(
    observe(updated, [message("reply"), message("own", "0xSELF")]),
    updated,
  );
  assert.equal(baseline.count, 0);
  assert.equal(baseline.knownIds.size, 1);
});

test("retained incoming history restored after mount stays read; later arrivals still count", () => {
  const restored = observe(
    createMoonTalkUnreadState(contextKey),
    [message("fixture")],
    {
      baselineIds: ["retained"],
    },
  );
  const replayed = observe(restored, [message("fixture"), message("retained")]);
  assert.equal(replayed, restored);
  const arrived = observe(replayed, [message("retained"), message("new")], {
    baselineIds: ["retained", "new"],
  });
  assert.equal(arrived.count, 1);
  assert.deepEqual([...arrived.unreadIds], ["new"]);
});

test("opening marks current and concurrent arrivals read; later inactive arrivals count", () => {
  const baseline = observe(createMoonTalkUnreadState(contextKey), []);
  const unread = observe(baseline, [message("new")]);
  const opened = observe(unread, [message("new"), message("concurrent")], {
    active: true,
  });
  assert.equal(opened.count, 0);
  assert.equal(opened.knownIds.size, 2);
  assert.equal(
    observe(opened, [message("new"), message("concurrent")], { active: true }),
    opened,
  );
  assert.equal(
    observe(opened, [message("concurrent"), message("later")]).count,
    1,
  );
  const cleared = clearMoonTalkUnread(unread);
  assert.equal(cleared.count, 0);
  assert.equal(cleared.knownIds.has("new"), true);
  assert.equal(observe(cleared, [message("new")]), cleared);
  assert.equal(clearMoonTalkUnread(cleared), cleared);
});

test("every token, chain, account, source or session change resets against its own history", () => {
  const baseline = observe(createMoonTalkUnreadState(contextKey), []);
  const unread = observe(baseline, [message("previous")]);
  for (const nextContext of [
    "bnb:2:demo:account:session",
    "assetchain:1:demo:account:session",
    "bnb:1:demo:other-account:session",
    "bnb:1:wallet:account:session",
    "bnb:1:demo:account:new-session",
  ]) {
    const reset = observe(unread, [message("previous"), message("history")], {
      contextKey: nextContext,
    });
    assert.equal(reset.contextKey, nextContext);
    assert.equal(reset.count, 0);
    assert.equal(
      observe(reset, [message("new")], { contextKey: nextContext }).count,
      1,
    );
  }
  assert.equal(unread.count, 1);
});

test("the badge hides zero and invalid counts and caps only presentation at 90+", () => {
  for (const count of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
    assert.equal(formatMoonTalkUnreadCount(count), "");
  for (const count of [1, 9, 89])
    assert.equal(formatMoonTalkUnreadCount(count), String(count));
  for (const count of [90, 91, 1000, Number.MAX_SAFE_INTEGER])
    assert.equal(formatMoonTalkUnreadCount(count), "90+");
  const baseline = observe(createMoonTalkUnreadState(contextKey), []);
  const unread = observe(
    baseline,
    Array.from({ length: 100 }, (_, i) => message(`new-${i}`)),
  );
  assert.equal(unread.count, 100);
  assert.equal(formatMoonTalkUnreadCount(unread.count), "90+");
});
