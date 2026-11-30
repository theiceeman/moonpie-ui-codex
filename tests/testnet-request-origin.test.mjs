import assert from "node:assert/strict";
import { test } from "node:test";
import { hasMatchingRequestOrigin } from "../lib/testnet/request-origin.ts";

test("the public gateway origin survives an internal Next URL and distinct port", () => {
  assert.equal(
    hasMatchingRequestOrigin(
      new Request("http://127.0.0.1:3101/api/post", {
        headers: { host: "localhost:3001", origin: "http://localhost:3001" },
      }),
    ),
    true,
  );
  assert.equal(
    hasMatchingRequestOrigin(
      new Request("https://example.com/api/post", {
        headers: { host: "example.com", origin: "https://example.com" },
      }),
    ),
    true,
  );
});
test("cross-site, opaque, credential and path origins are rejected", () => {
  for (const origin of [
    "https://attacker.example",
    "null",
    "https://user:password@localhost:3001",
    "http://localhost:3001/path",
    "https://localhost:3001",
  ])
    assert.equal(
      hasMatchingRequestOrigin(
        new Request("http://127.0.0.1:3101/api/post", {
          headers: { host: "localhost:3001", origin },
        }),
      ),
      false,
    );
  assert.equal(
    hasMatchingRequestOrigin(new Request("http://localhost:3001/api/post")),
    true,
  );
});
test("the gateway protocol must also match", () => {
  for (const origin of ["http://public.example", "https://public.example"]) {
    assert.equal(
      hasMatchingRequestOrigin(
        new Request("http://127.0.0.1:3101/api/post", {
          headers: {
            host: "public.example",
            "x-forwarded-proto": "https",
            origin,
          },
        }),
      ),
      origin === "https://public.example",
    );
  }
});
