import assert from "node:assert/strict";
import { test } from "node:test";
import { TESTNET_IMAGE_UPLOAD } from "../lib/testnet/launch-image.ts";
import {
  readPublicTestnetProfile,
  saveOwnTestnetProfile,
} from "../lib/testnet/profile-api.ts";

const wallet = `0x${"ab".repeat(20)}`;
const differentWallet = `0x${"bc".repeat(20)}`;
const avatar = `https://res.cloudinary.com/${TESTNET_IMAGE_UPLOAD.cloud}/image/upload/v1/avatar/new.png`;
const account = {
  wallet_address: wallet,
  unique_id: "verified-account",
  username: "MoonPie",
  profile_image: avatar,
};
const response = (result) => Response.json({ error: false, result });
const signal = () => new AbortController().signal;

test("projects only public identity fields and normalizes wallet lookups", async () => {
  const result = await readPublicTestnetProfile(
    `0x${wallet.slice(2).toUpperCase()}`,
    signal(),
    async (url, init) => {
      assert.equal(new URL(url).pathname, `/api/user/auth/${wallet}`);
      assert.equal(init.cache, "no-store");
      return response([{ ...account, api_key: "private" }]);
    },
  );
  assert.equal(result.canSave, false);
  assert.deepEqual(result.profile, {
    displayName: "MoonPie",
    avatar,
    bio: undefined,
  });
  await assert.rejects(
    readPublicTestnetProfile(wallet, signal(), async () =>
      response([{ ...account, wallet_address: differentWallet }]),
    ),
    { status: 502 },
  );
});

test("gates mutations until owner-bound Testnet saves are available", async () => {
  await assert.rejects(
    saveOwnTestnetProfile(
      { account: wallet, avatar },
      "Bearer valid",
      signal(),
      async () => {
        assert.fail("disabled writes must not call the upstream service");
      },
    ),
    { status: 501 },
  );
});

test("saves only verified wallet fields and never falls back to legacy registration", async (t) => {
  const key = "MOONPIE_TESTNET_PROFILE_SAVE_ENABLED";
  const previous = process.env[key];
  process.env[key] = "true";
  t.after(() => {
    if (previous === undefined) delete process.env[key];
    else process.env[key] = previous;
  });
  const seen = [];
  const result = await saveOwnTestnetProfile(
    { account: wallet, displayName: " MoonPie ", avatar },
    "Bearer valid",
    signal(),
    async (url, init) => {
      seen.push(init.method ?? "GET");
      assert.equal(new URL(url).pathname, "/api/user/me");
      assert.equal(init.headers.Authorization, "Bearer valid");
      if (init.method === "PATCH")
        assert.deepEqual(JSON.parse(init.body), {
          username: "MoonPie",
          profileImage: avatar,
        });
      return response(account);
    },
  );
  assert.deepEqual(seen, ["GET", "PATCH"]);
  assert.equal(result.profile.avatar, avatar);
  await assert.rejects(
    saveOwnTestnetProfile(
      { account: differentWallet, avatar },
      "Bearer valid",
      signal(),
      async (_url, init) => {
        assert.equal(init.method, undefined);
        return response(account);
      },
    ),
    { status: 401 },
  );
  await assert.rejects(
    saveOwnTestnetProfile(
      { account: wallet, avatar },
      null,
      signal(),
      async () => {
        assert.fail("a missing bearer must not call upstream");
      },
    ),
    { status: 401 },
  );
  await assert.rejects(
    saveOwnTestnetProfile(
      { account: wallet, avatar: avatar.replace("/avatar/", "/token/") },
      "Bearer valid",
      signal(),
      async () =>
        assert.fail("a token image cannot be submitted as an uploaded avatar"),
    ),
    { status: 400 },
  );
  await assert.rejects(
    saveOwnTestnetProfile(
      { account: wallet, displayName: "", avatar: null },
      "Bearer valid",
      signal(),
      async (url, init) => {
        assert.equal(new URL(url).pathname, "/api/user/me");
        if (init.method === "PATCH") {
          assert.deepEqual(JSON.parse(init.body), {
            username: null,
            profileImage: null,
          });
          return new Response(null, { status: 404 });
        }
        return response(account);
      },
    ),
    { status: 501 },
  );
});
