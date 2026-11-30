import assert from "node:assert/strict";
import { test } from "node:test";
import { DEMO_LAUNCHPAD_ACCOUNT } from "../lib/profile-portfolio-demo.ts";
import {
  DEMO_PROFILE_REFERRAL_CODE,
  demoProfileReferral,
  profileReferralUrl,
} from "../lib/profile-referral.ts";

const request = (overrides = {}) =>
  demoProfileReferral({
    account: DEMO_LAUNCHPAD_ACCOUNT,
    source: "demo",
    origin: "https://moonpie.example",
    ...overrides,
  });

test("only the explicit sample account receives the illustrative home referral link", () => {
  assert.deepEqual(request(), {
    code: "MOONPIEDEMO",
    url: "https://moonpie.example/?ref=MOONPIEDEMO",
  });
  assert.equal(
    request({ account: DEMO_LAUNCHPAD_ACCOUNT.toUpperCase() }).code,
    DEMO_PROFILE_REFERRAL_CODE,
  );
  for (const account of [
    undefined,
    "",
    "0x1111111111111111111111111111111111111111",
    ` ${DEMO_LAUNCHPAD_ACCOUNT}`,
  ])
    assert.equal(request({ account }), undefined);
  for (const source of ["wallet", "public"])
    assert.equal(request({ source }), undefined);
  assert.equal(request().url.includes(DEMO_LAUNCHPAD_ACCOUNT), false);
});

test("the builder accepts only complete canonical HTTP(S) origins", () => {
  assert.equal(
    profileReferralUrl("http://localhost:3000", "DEMO"),
    "http://localhost:3000/?ref=DEMO",
  );
  assert.equal(
    profileReferralUrl("https://moonpie.example/", "DEMO"),
    "https://moonpie.example/?ref=DEMO",
  );
  for (const origin of [
    "",
    "/",
    "moonpie.example",
    "https:moonpie.example",
    "//moonpie.example",
    "javascript:alert(1)",
    "data:text/html,test",
    "file:///tmp/sample",
    "ftp://moonpie.example",
    "https://user:password@moonpie.example",
    "https://moonpie.example/profile/123",
    "https://moonpie.example/?existing=query",
    "https://moonpie.example/#fragment",
    " https://moonpie.example",
    "https://moonpie.example\n",
    "https://moonpie.example\\@other.example",
  ]) {
    assert.equal(profileReferralUrl(origin, "DEMO"), undefined, origin);
    assert.equal(request({ origin }), undefined, origin);
  }
});

test("referral code encoding cannot change the home path, origin or query structure", () => {
  const code = "CODE+&=/?#💛";
  const result = profileReferralUrl("https://moonpie.example", code);
  const url = new URL(result);
  assert.equal(url.origin, "https://moonpie.example");
  assert.equal(url.pathname, "/");
  assert.equal(url.hash, "");
  assert.deepEqual([...url.searchParams.entries()], [["ref", code]]);
  assert.ok(result.includes("%26"));
  for (const invalid of [
    "",
    " ",
    " leading",
    "trailing ",
    "line\nbreak",
    "x".repeat(257),
  ])
    assert.equal(
      profileReferralUrl("https://moonpie.example", invalid),
      undefined,
    );
});
