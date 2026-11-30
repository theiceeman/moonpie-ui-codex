import assert from "node:assert/strict";
import { test } from "node:test";
import { navigationDestination } from "../components/layout/navigation-policy.ts";
import { crossProductHref } from "../lib/product-navigation.ts";

test("product hops preserve full paths, selected tokens and query fragments on the workspace origin", () => {
  assert.equal(
    crossProductHref(
      "/swap/liquidity?token=assetchain%3Adfk#positions",
      "http://localhost:3001/",
    ),
    "http://localhost:3001/swap/liquidity?token=assetchain%3Adfk#positions",
  );
  assert.equal(
    crossProductHref("/bridge", "https://moonpie.example/ignored"),
    "https://moonpie.example/bridge",
  );
  assert.equal(crossProductHref("/swap?token=x", ""), "/swap?token=x");
});
test("launchpad, asset and external links retain their existing routing instead of entering another product", () => {
  for (const path of [
    "/",
    "/create",
    "/token/1",
    "/reward",
    "/swapish",
    "/assets/swap/token.svg",
    "//other.example/swap",
    "https://other.example/swap",
  ])
    assert.equal(crossProductHref(path, "http://localhost:3001"), undefined);
  for (const path of ["/swap", "/swap/liquidity?token=x", "/bridge"])
    assert.equal(
      navigationDestination("http://localhost:3001/create", path),
      undefined,
    );
  assert.equal(
    navigationDestination("http://localhost:3001/create", "/token/1"),
    "/token/1",
  );
});
test("malformed or credential-bearing workspace configuration cannot create an unsafe product link", () => {
  for (const url of [
    "javascript:alert(1)",
    "file:///tmp/index",
    "https://user:secret@moonpie.example",
    "not a URL",
  ])
    assert.equal(crossProductHref("/swap", url), "/swap");
});
