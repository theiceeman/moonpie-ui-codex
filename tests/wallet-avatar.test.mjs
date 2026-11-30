import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  generateWalletAvatar,
  makeFaceSvg,
  pickAvatarStyle,
} from "../lib/generate-avatar.ts";

const account = "0x2222222222222222222222222222222222222222";
const legacyHashes = {
  face: "565373bc3edd061f6f0edc25474b9daf682f9183f13964e8b36484bb0d77ab82",
  robot: "6eb41915da25fd43ea0cafbf8ca085dba7795e70063dd68d9ad574f0619a1d4c",
  bottts: "58f939a3b5414c88967d3b7773de8eca2695539cdeda8887c353ac366a17d083",
};
const decode = (uri) => decodeURIComponent(uri.split(",")[1]);
const paths = (svg) =>
  [...svg.matchAll(/<path d="([^"]+)"/g)].map((match) => match[1]);

test("default avatar calls preserve the original three seeded identities byte for byte", () => {
  for (const [style, expected] of Object.entries(legacyHashes)) {
    const actual = generateWalletAvatar(account, 120, style);
    assert.equal(createHash("sha256").update(actual).digest("hex"), expected);
    assert.equal(actual, generateWalletAvatar(account, 120, style, "squircle"));
  }
});

test("circular face artwork fills the viewBox edge without changing its expression or palette", () => {
  const options = {
    face: "happy",
    fill: "#55aa77",
    stroke: "#123456",
    size: 80,
  };
  const original = makeFaceSvg(options);
  const circle = makeFaceSvg({ ...options, shape: "circle" });
  const [background] = circle.match(/<circle[^>]+>/g);
  const attributes = Object.fromEntries(
    [...background.matchAll(/([\w-]+)="([^"]+)"/g)].map((match) => [
      match[1],
      match[2],
    ]),
  );
  assert.match(circle, /width="80" height="80" viewBox="0 0 35 35"/);
  assert.equal(attributes.fill, options.fill);
  assert.equal(Number(attributes.cx) - Number(attributes.r), 0);
  assert.equal(Number(attributes.cy) - Number(attributes.r), 0);
  assert.equal(Number(attributes.cx) + Number(attributes.r), 35);
  assert.equal(Number(attributes.cy) + Number(attributes.r), 35);
  assert.deepEqual(paths(circle), paths(original).slice(1));
  assert.match(
    circle,
    /r="16.75" fill="none" stroke="#123456" stroke-width="1.5"/,
  );
});

test("circle mode retains automatic style selection and leaves full-background robot art unchanged", () => {
  assert.equal(pickAvatarStyle(account), "face");
  assert.equal(
    generateWalletAvatar(account, 120, undefined, "circle"),
    generateWalletAvatar(account, 120, "face", "circle"),
  );
  assert.match(
    decode(generateWalletAvatar(account, 120, undefined, "circle")),
    /<circle cx="17.5" cy="17.5" r="17.5"/,
  );
  for (const style of ["robot", "bottts"])
    assert.equal(
      generateWalletAvatar(account, 120, style, "circle"),
      generateWalletAvatar(account, 120, style),
    );
});
