import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import {
  creatorHref,
  findCreator,
  findToken,
  tokenCreatorHref,
  tokenHref,
} from "../lib/record-identity.ts";
import { tokenRouteSegment } from "../lib/token-contract-identity.ts";

test("all twelve token IDs resolve to their own record and creator", () => {
  for (const expected of Tokens) {
    const token = findToken(Tokens, expected.id);
    assert.equal(token, expected);
    const creator = findCreator(Tokens, token.owner);
    assert.equal(creator.address, token.owner);
    assert.ok(creator.createdTokens.some((item) => item.id === token.id));
    assert.ok(
      creator.createdTokens.every(
        (item) => item.owner.toLowerCase() === creator.address.toLowerCase(),
      ),
    );
  }
  assert.notEqual(findToken(Tokens, "1").name, findToken(Tokens, "2").name);
  assert.notEqual(findToken(Tokens, "1").owner, findToken(Tokens, "2").owner);
});

test("unknown or malformed IDs never return a fallback token or profile", () => {
  for (const id of [
    "",
    "0",
    "01",
    "9999",
    "Mooncat",
    "toString",
    "__proto__",
    "../1",
    "1/2",
  ]) {
    assert.equal(findToken(Tokens, id), undefined);
    assert.equal(findCreator(Tokens, id), undefined);
  }
  assert.equal(findCreator(Tokens, "0x123"), undefined);
});

test("creator matching is case-insensitive and groups only that creator's tokens", () => {
  const tokens = [
    Tokens[0],
    { ...Tokens[1], owner: Tokens[0].owner.toUpperCase() },
    Tokens[2],
  ];
  const before = structuredClone(tokens);
  const creator = findCreator(tokens, Tokens[0].owner.toUpperCase());
  assert.equal(creator.address, Tokens[0].owner);
  assert.deepEqual(
    creator.createdTokens.map((token) => token.id),
    ["1", "2"],
  );
  assert.deepEqual(tokens, before);
});

test("record links encode a single path segment and retain the full creator identity", () => {
  assert.equal(tokenHref("1"), `/token/${tokenRouteSegment(Tokens[0])}`);
  assert.equal(creatorHref(Tokens[0].owner), `/profile/${Tokens[0].owner}`);
  assert.equal(tokenHref("a/b?x=1#c"), "/token/a%2Fb%3Fx%3D1%23c");
  assert.equal(creatorHref("a/b"), "/profile/a%2Fb");
});

test("only local launch records opt into the local creator preview", () => {
  const owner = "0x2222222222222222222222222222222222222222";
  assert.equal(
    tokenCreatorHref({ id: "demo-launch-123-1", owner }),
    `/profile/${owner}?preview=local`,
  );
  for (const id of ["1", "demo-1", "launch-demo-1", "x-demo-launch-1"]) {
    assert.equal(tokenCreatorHref({ id, owner }), `/profile/${owner}`);
  }
  assert.equal(
    tokenCreatorHref({ id: "demo-launch-123-1", owner: "a/b?preview=other#c" }),
    "/profile/a%2Fb%3Fpreview%3Dother%23c?preview=local",
  );
  assert.equal(tokenCreatorHref(Tokens[0]), creatorHref(Tokens[0].owner));
});
