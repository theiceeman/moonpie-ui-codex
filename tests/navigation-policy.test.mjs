import assert from "node:assert/strict";
import { test } from "node:test";
import {
  navigationContentCanComplete,
  navigationDestination,
  navigationMutationAffectsReadiness,
  navigationReadinessCanBegin,
  navigationRouteKey,
  navigationTargetOnCommit,
} from "../components/layout/navigation-policy.ts";

const element = ({ marker = false, descendant = false } = {}) => ({
  nodeType: 1,
  matches: () => marker,
  querySelector: () => (descendant ? {} : null),
});
const mutation = (values = {}) => ({
  type: "childList",
  attributeName: null,
  target: element(),
  addedNodes: [],
  removedNodes: [],
  ...values,
});

test("live digit/text and unrelated content mutations do not rescan route readiness", () => {
  const text = { nodeType: 3 };
  for (const addedNodes of [[text], [element()], [element(), text]])
    assert.equal(
      navigationMutationAffectsReadiness(mutation({ addedNodes })),
      false,
    );
  assert.equal(
    navigationMutationAffectsReadiness(mutation({ removedNodes: [text] })),
    false,
  );
  assert.equal(
    navigationMutationAffectsReadiness(
      mutation({ type: "attributes", attributeName: "hidden" }),
    ),
    false,
  );
});

test("late critical insertions/removals and pending attributes still recheck readiness", () => {
  for (const node of [element({ marker: true }), element({ descendant: true })])
    for (const operation of ["addedNodes", "removedNodes"])
      assert.equal(
        navigationMutationAffectsReadiness(mutation({ [operation]: [node] })),
        true,
      );
  // Removing the final pending attribute leaves no current marker to query.
  for (const attributeName of ["data-page-pending", "data-navigation-pending"])
    assert.equal(
      navigationMutationAffectsReadiness(
        mutation({ type: "attributes", attributeName }),
      ),
      true,
    );
});

test("critical work becoming hidden or visible remains observable", () => {
  for (const attributeName of ["hidden", "inert"])
    for (const target of [
      element({ marker: true }),
      element({ descendant: true }),
    ])
      assert.equal(
        navigationMutationAffectsReadiness(
          mutation({ type: "attributes", attributeName, target }),
        ),
        true,
      );
});

const current = "https://moonpie.example/create?chain=bnb";

test("only a new same-origin document/query destination begins preparation", () => {
  assert.equal(navigationDestination(current, "/"), "/");
  assert.equal(
    navigationDestination(current, "/create?chain=assetchain"),
    "/create?chain=assetchain",
  );
  assert.equal(navigationDestination(current, current), undefined);
  assert.equal(navigationDestination(current, `${current}#details`), undefined);
  assert.equal(navigationDestination(current, "#details"), undefined);
  assert.equal(
    navigationDestination(current, "https://docs.moonpie.fun"),
    undefined,
  );
  assert.equal(
    navigationDestination(current, "mailto:hello@example.com"),
    undefined,
  );
});

test("only the latest committed content can complete pending or overlapped preparation", () => {
  assert.equal(
    navigationContentCanComplete("/", "/", { route: "/", ready: true }, true),
    false,
  );
  assert.equal(
    navigationContentCanComplete("/token/new", "/token/new", {
      route: "/token/new",
      ready: true,
    }),
    true,
  );
  assert.equal(
    navigationContentCanComplete("/token/new", "/token/new", {
      route: "/token/new",
      ready: false,
    }),
    false,
  );
  assert.equal(
    navigationContentCanComplete("/token/new", "/token/new", {
      route: "/create",
      ready: true,
    }),
    false,
  );
  assert.equal(
    navigationContentCanComplete("/token/new", "/create", {
      route: "/create",
      ready: true,
    }),
    false,
  );
  assert.equal(
    navigationContentCanComplete(undefined, "/", { route: "/", ready: true }),
    false,
  );
});

test("native modifiers, targets, downloads and prevented clicks keep their behavior", () => {
  for (const intent of [
    { button: 1 },
    { button: 2 },
    { metaKey: true },
    { ctrlKey: true },
    { shiftKey: true },
    { altKey: true },
    { target: "_blank" },
    { target: "frame" },
    { target: "_top" },
    { download: true },
    { defaultPrevented: true },
  ])
    assert.equal(navigationDestination(current, "/", intent), undefined);
  assert.equal(
    navigationDestination(current, "/", { target: "_self", button: 0 }),
    "/",
  );
});

test("a settled destination follows later canonical queries without orphaning progress", () => {
  const canonical = "/create?chain=assetchain";
  let target = navigationTargetOnCommit("/create", "/create", true, true);
  assert.equal(target, "/create");
  // Launch setup can normalize its query after the owning transition settled.
  target = navigationTargetOnCommit(target, canonical, false, false);
  assert.equal(target, canonical);
  assert.equal(
    navigationContentCanComplete(target, canonical, {
      route: canonical,
      ready: false,
    }),
    false,
  );
  assert.equal(
    navigationContentCanComplete(target, canonical, {
      route: canonical,
      ready: true,
    }),
    true,
  );
  assert.equal(
    navigationTargetOnCommit("/create", "/profile/sign-in", false, false),
    "/profile/sign-in",
  );
});

test("an older commit cannot replace the latest active navigation target", () => {
  for (const [requestActive, transitionPending] of [
    [true, true],
    [true, false],
    [false, true],
  ]) {
    const target = navigationTargetOnCommit(
      "/create",
      "/reward",
      requestActive,
      transitionPending,
    );
    assert.equal(target, "/create");
    assert.equal(
      navigationContentCanComplete(
        target,
        "/reward",
        { route: "/reward", ready: true },
        transitionPending,
      ),
      false,
    );
  }
  const canonical = "/create?chain=assetchain";
  const target = navigationTargetOnCommit("/create", canonical, false, true);
  assert.equal(target, "/create");
  const settled = navigationTargetOnCommit(target, canonical, false, false);
  assert.equal(
    navigationContentCanComplete(settled, canonical, {
      route: canonical,
      ready: true,
    }),
    true,
  );
});

test("readiness identity includes the actual query but excludes fragment-only scrolling", () => {
  assert.equal(
    navigationRouteKey("https://moonpie.example/?q=moon%20pie"),
    navigationRouteKey("https://moonpie.example/?q=moon+pie"),
  );
  assert.equal(navigationRouteKey(current), "/create?chain=bnb");
  assert.equal(
    navigationRouteKey(`${current}#details`),
    navigationRouteKey(current),
  );
  assert.notEqual(
    navigationRouteKey(current),
    navigationRouteKey("https://moonpie.example/create?chain=assetchain"),
  );
});

test("hard-refresh critical work can wait, while background updates cannot restart finished preparation", () => {
  const initialTarget = "/token/1";
  assert.equal(
    navigationReadinessCanBegin(initialTarget, {
      route: initialTarget,
      ready: false,
    }),
    true,
  );
  assert.equal(
    navigationReadinessCanBegin(initialTarget, {
      route: "/create",
      ready: false,
    }),
    false,
  );
  assert.equal(
    navigationReadinessCanBegin(initialTarget, {
      route: initialTarget,
      ready: true,
    }),
    false,
  );
  // After ready content commits (including an error/empty state), the target is
  // cleared; subsequent cards/images/streaming updates use inline feedback only.
  assert.equal(
    navigationContentCanComplete(initialTarget, initialTarget, {
      route: initialTarget,
      ready: true,
    }),
    true,
  );
  assert.equal(
    navigationReadinessCanBegin(undefined, {
      route: initialTarget,
      ready: false,
    }),
    false,
  );
  const next = "/profile/0x123";
  assert.equal(
    navigationReadinessCanBegin(next, { route: initialTarget, ready: false }),
    false,
  );
  assert.equal(
    navigationReadinessCanBegin(next, { route: next, ready: false }),
    true,
  );
});
