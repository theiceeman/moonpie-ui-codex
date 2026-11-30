import assert from "node:assert/strict";
import { test } from "node:test";

process.env.NEXT_PUBLIC_MOONPIE_TESTNET_CLOUDINARY_CLOUD_NAME ||=
  "moonpie-testnet";
process.env.NEXT_PUBLIC_MOONPIE_TESTNET_CLOUDINARY_UPLOAD_PRESET ||=
  "moon-uploads";
const { TESTNET_IMAGE_UPLOAD, uploadTestnetTokenImage } = await import(
  "../lib/testnet/launch-image.ts"
);
const file = () =>
  new File([new Uint8Array([1, 2, 3])], "papi.png", { type: "image/png" });
const image = `https://res.cloudinary.com/${TESTNET_IMAGE_UPLOAD.cloud}/image/upload/token/papi.png`;
test("uploads only the approved file/preset to the configured unsigned endpoint", async () => {
  const f = file();
  let calls = 0;
  const result = await uploadTestnetTokenImage(f, {
    isCurrent: () => true,
    fetcher: async (url, init) => {
      calls++;
      assert.equal(
        url,
        `https://api.cloudinary.com/v1_1/${TESTNET_IMAGE_UPLOAD.cloud}/image/upload`,
      );
      assert.equal(init.method, "POST");
      assert.equal(init.headers, undefined);
      assert.equal(init.credentials, "omit");
      assert.equal(init.redirect, "error");
      assert(init.signal instanceof AbortSignal);
      assert.equal(init.body.get("file").name, f.name);
      assert.equal(init.body.get("upload_preset"), TESTNET_IMAGE_UPLOAD.preset);
      assert.match(
        init.body.get("public_id"),
        /^token\/token-image-[a-f\d]+moon$/,
      );
      return Response.json({ secure_url: image });
    },
  });
  assert.equal(result, image);
  assert.equal(calls, 1);
});
test("invalid file, stale context and prior abort cannot upload", async () => {
  let calls = 0;
  const fetcher = async () => {
    calls++;
    throw Error("must not upload");
  };
  await assert.rejects(
    uploadTestnetTokenImage(new File([], "empty.png", { type: "image/png" }), {
      isCurrent: () => true,
      fetcher,
    }),
  );
  await assert.rejects(
    uploadTestnetTokenImage(file(), { isCurrent: () => false, fetcher }),
  );
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(
    uploadTestnetTokenImage(file(), {
      isCurrent: () => true,
      fetcher,
      signal: abort.signal,
    }),
  );
  assert.equal(calls, 0);
});
test("completed upload cannot publish an image from a previous wallet/draft context", async () => {
  let current = true;
  await assert.rejects(
    uploadTestnetTokenImage(file(), {
      isCurrent: () => current,
      fetcher: async () => {
        current = false;
        return Response.json({ secure_url: image });
      },
    }),
    /changed/,
  );
});
test("rejects non-cloud, other-cloud, nonstandard-port, malformed and oversized returned URLs", async () => {
  for (const value of [
    null,
    { secure_url: "not a URL" },
    { secure_url: "https://evil.invalid/image.png" },
    { secure_url: "https://res.cloudinary.com/other-cloud/image/upload/a.png" },
    ...(TESTNET_IMAGE_UPLOAD.cloud === "dhacpzea6"
      ? []
      : [
          {
            secure_url:
              "https://res.cloudinary.com/dhacpzea6/image/upload/token/papi.png",
          },
        ]),
    {
      secure_url: image.replace(
        "res.cloudinary.com",
        "res.cloudinary.com:8443",
      ),
    },
    { secure_url: image + "x".repeat(256) },
  ]) {
    await assert.rejects(
      uploadTestnetTokenImage(file(), {
        isCurrent: () => true,
        fetcher: async () => Response.json(value),
      }),
      /invalid URL/,
    );
  }
});
