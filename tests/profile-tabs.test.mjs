import assert from "node:assert/strict";
import { test } from "node:test";
import { profileTabFromQuery, profileTabSearch } from "../lib/profile-tabs.ts";

test("Wishlist deep links select the existing saved-token collection without changing storage identity", () => {
  assert.equal(profileTabFromQuery("wishlist"), "wishlist");
  assert.equal(profileTabFromQuery("favorites"), "wishlist");
  assert.equal(profileTabFromQuery("favorite"), "wishlist");
  for (const tab of ["created", "holdings", "rewards"])
    assert.equal(profileTabFromQuery(tab), tab);
  for (const value of [
    null,
    undefined,
    "",
    "__proto__",
    "constructor",
    "WISHLIST",
    "unknown",
  ])
    assert.equal(profileTabFromQuery(value), "created");
});

test("profile tab navigation retains the selected network and local-preview context", () => {
  const updated = profileTabSearch(
    "?chain=bnb&preview=local&tab=holdings",
    "wishlist",
  );
  const params = new URLSearchParams(updated);
  assert.equal(params.get("tab"), "wishlist");
  assert.equal(params.get("chain"), "bnb");
  assert.equal(params.get("preview"), "local");
  assert.equal(params.getAll("tab").length, 1);
  assert.equal(profileTabSearch("?tab=wishlist", "created"), "");
  assert.equal(
    profileTabSearch("?chain=assetchain&tab=wishlist", "created"),
    "?chain=assetchain",
  );
  assert.equal(profileTabSearch("", "wishlist"), "?tab=wishlist");
});
