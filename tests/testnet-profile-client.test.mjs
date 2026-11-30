import assert from "node:assert/strict";
import { test } from "node:test";
import {
  TESTNET_IMAGE_UPLOAD,
  uploadTestnetProfilePhoto,
} from "../lib/testnet/launch-image.ts";
import {
  readTestnetProfile,
  TestnetProfileError,
  updateTestnetProfile,
} from "../lib/testnet/profile-client.ts";

const account = "0x5bA6238348B436579940559095676AC39EEd54E1";
const path = "/api/launchpad/testnet/profile";
const avatar = `https://res.cloudinary.com/${TESTNET_IMAGE_UPLOAD.cloud}/image/upload/v1/avatar/photo.png`;
const signal = () => new AbortController().signal;

test("uses a normalized public wallet key and requires explicit save capability", async () => {
  const result = await readTestnetProfile(account, signal(), (url, options) => {
    assert.equal(url, `${path}?address=${account.toLowerCase()}`);
    assert.equal(options.headers, undefined);
    assert.equal(options.credentials, "omit");
    return Response.json({
      profile: { displayName: "Moon", avatar: "https://untrusted.example/a" },
      canSave: "true",
    });
  });
  assert.equal(result.profile.displayName, "Moon");
  assert.equal(result.profile.avatar, undefined);
  assert.equal(result.canSave, false);
  const available = await readTestnetProfile(account, signal(), () =>
    Response.json({ profile: { avatar }, canSave: true }),
  );
  assert.equal(available.profile.avatar, avatar);
  assert.equal(available.canSave, true);
});

test("saves only changed fields with the signed account bearer and accepts an explicit photo removal", async () => {
  const result = await updateTestnetProfile(
    account,
    "session-token",
    { displayName: "", avatar: null },
    signal(),
    (url, options) => {
      assert.equal(url, path);
      assert.equal(options.method, "PATCH");
      assert.equal(options.headers.Authorization, "Bearer session-token");
      assert.deepEqual(JSON.parse(options.body), {
        account: account.toLowerCase(),
        displayName: "",
        avatar: null,
      });
      return Response.json({ profile: { bio: "Still here" } });
    },
  );
  assert.equal(result.bio, "Still here");
  await updateTestnetProfile(
    account,
    "session-token",
    { displayName: "Moon" },
    signal(),
    (_, options) => {
      assert.equal(Object.hasOwn(JSON.parse(options.body), "avatar"), false);
      return Response.json({ profile: { displayName: "Moon", avatar } });
    },
  );
});

test("preserves auth, duplicate-name and disabled-service status for the editor", async () => {
  for (const status of [401, 409, 501, 503]) {
    await assert.rejects(
      updateTestnetProfile(account, "session-token", {}, signal(), () =>
        Response.json({}, { status }),
      ),
      (error) =>
        error instanceof TestnetProfileError && error.status === status,
    );
  }
});

test("uses the avatar upload namespace and rejects an invalid file or stale draft before upload", async () => {
  const photo = new File(["photo"], "moon.webp", { type: "image/webp" });
  let uploads = 0;
  const fetcher = (url, options) => {
    uploads++;
    assert.equal(
      url,
      `https://api.cloudinary.com/v1_1/${TESTNET_IMAGE_UPLOAD.cloud}/image/upload`,
    );
    assert.match(
      options.body.get("public_id"),
      /^avatar\/avatar-image-[a-f\d]+moon$/,
    );
    assert.equal(options.credentials, "omit");
    return Response.json({ secure_url: avatar });
  };
  await assert.rejects(
    uploadTestnetProfilePhoto(photo, { isCurrent: () => false, fetcher }),
    /changed/,
  );
  await assert.rejects(
    uploadTestnetProfilePhoto(
      new File(["<svg/>"], "moon.svg", { type: "image/svg+xml" }),
      {
        isCurrent: () => true,
        fetcher,
      },
    ),
    /JPEG/,
  );
  assert.equal(uploads, 0);
  assert.equal(
    await uploadTestnetProfilePhoto(photo, { isCurrent: () => true, fetcher }),
    avatar,
  );
  assert.equal(uploads, 1);
});
