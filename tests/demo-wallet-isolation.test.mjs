import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import { DEMO_WALLET_ACCOUNTS } from "../lib/demo-wallet-identities.ts";
import { demoProfilePortfolio } from "../lib/profile-portfolio-demo.ts";
import { demoProfileReferral } from "../lib/profile-referral.ts";
import { demoProfileStats } from "../lib/profile-stats-demo.ts";
import { canUseDemoDiscussion } from "../lib/token-discussion-demo.ts";
import {
  createTokenPositionSession,
  settleTokenPositionTrade,
} from "../lib/token-position-demo.ts";
import { createDemoTradeQuote } from "../lib/trade-demo.ts";

test("each recognized sample identity owns a separately bound inventory and never authorizes an actual wallet", () => {
  const token = Tokens.find((entry) => entry.id === "1");
  const sessions = Object.values(DEMO_WALLET_ACCOUNTS).map((account) => {
    const session = createTokenPositionSession({
      account,
      source: "demo",
      token,
      tokens: Tokens,
    });
    assert.equal(session.account, account);
    for (const source of ["wallet", "public"]) {
      assert.equal(
        createTokenPositionSession({ account, source, token, tokens: Tokens }),
        undefined,
      );
      assert.equal(
        demoProfilePortfolio({ account, source, chain: "all", tokens: Tokens }),
        undefined,
      );
    }
    return session;
  });
  const quote = createDemoTradeQuote(
    {
      account: sessions[0].account,
      network: "assetchain",
      tokenId: token.id,
      symbol: token.symbol,
      direction: "buy",
      amount: "1",
      balances: sessions[0].balances,
    },
    1000,
  );
  const after = settleTokenPositionTrade(sessions[0], quote);
  assert.notEqual(after.balances.payment, sessions[0].balances.payment);
  for (const other of sessions.slice(1)) {
    assert.throws(
      () => settleTokenPositionTrade(other, quote),
      /does not match/,
    );
    assert.equal(other.balances.payment, sessions[0].balances.payment);
  }
});

test("all three selected demo accounts retain source-gated profile and discussion access", () => {
  for (const account of Object.values(DEMO_WALLET_ACCOUNTS)) {
    assert.ok(demoProfileStats({ account, source: "demo", chain: "all" }));
    assert.ok(
      demoProfileReferral({
        account,
        source: "demo",
        origin: "https://moonpie.example",
      }),
    );
    assert.equal(
      canUseDemoDiscussion({ account, source: "demo", authenticated: true }),
      true,
    );
    for (const source of ["wallet", "public"]) {
      assert.equal(
        demoProfileStats({ account, source, chain: "all" }),
        undefined,
      );
      assert.equal(
        demoProfileReferral({
          account,
          source,
          origin: "https://moonpie.example",
        }),
        undefined,
      );
      assert.equal(
        canUseDemoDiscussion({ account, source, authenticated: true }),
        false,
      );
    }
  }
});
