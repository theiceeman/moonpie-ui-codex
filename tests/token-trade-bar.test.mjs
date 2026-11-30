import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import { DEMO_LAUNCHPAD_ACCOUNT } from "../lib/profile-portfolio-demo.ts";
import { demoTokenDetails } from "../lib/token-detail-data.ts";
import {
  createTokenPositionSession,
  settleTokenPositionTrade,
} from "../lib/token-position-demo.ts";
import {
  tokenTradeBarPolicy,
  tokenTradeContextKey,
} from "../lib/token-trade-bar.ts";
import { createDemoTradeQuote } from "../lib/trade-demo.ts";

const token = Tokens.find((record) => record.id === "6");
const context = {
  token,
  account: DEMO_LAUNCHPAD_ACCOUNT,
  source: "demo",
  sessionKey: "sample:okx:1",
};
const evidence = (quantity, target = context) => ({
  contextKey: tokenTradeContextKey(target),
  quantity,
});

test("disconnected/public viewers connect first; connected unknown or zero holdings show only Buy", () => {
  for (const target of [
    { ...context, account: undefined },
    { ...context, source: "public" },
    { ...context, account: "invalid" },
  ])
    assert.deepEqual(tokenTradeBarPolicy(target, evidence("25")), {
      connected: false,
      canSell: false,
    });
  for (const balance of [
    undefined,
    evidence("0"),
    evidence("0.000000000000000000"),
    evidence("-1"),
    evidence("NaN"),
    evidence("1e6"),
  ])
    assert.deepEqual(tokenTradeBarPolicy(context, balance), {
      connected: true,
      canSell: false,
    });
});

test("Sell uses exact positive token units from the matching source/account/token/session", () => {
  assert.deepEqual(
    tokenTradeBarPolicy(context, evidence("0.000000000000000001")),
    { connected: true, canSell: true },
  );
  for (const target of [
    { ...context, source: "wallet" },
    { ...context, account: "0x1111111111111111111111111111111111111111" },
    { ...context, sessionKey: "sample:okx:2" },
    { ...context, token: { ...token, id: "other" } },
    { ...context, token: { ...token, chain: "bnb" } },
    { ...context, token: { ...token, symbol: "OTHER" } },
  ])
    assert.deepEqual(tokenTradeBarPolicy(target, evidence("25")), {
      connected: true,
      canSell: false,
    });
  const upper = {
    ...context,
    account: context.account.toUpperCase().replace("0X", "0x"),
  };
  assert.deepEqual(tokenTradeBarPolicy(upper, evidence("25")), {
    connected: true,
    canSell: true,
  });
  assert.deepEqual(tokenTradeBarPolicy({ ...context, source: "wallet" }), {
    connected: true,
    canSell: false,
  });
});

test("confirmed buy enables Sell and a complete sale returns to Buy-only", () => {
  const position = createTokenPositionSession({
    account: context.account,
    source: "demo",
    token,
    tokens: Tokens,
  });
  assert.equal(position.balances.token, "0");
  const policy = (session) =>
    tokenTradeBarPolicy(context, evidence(session.balances.token));
  assert.equal(policy(position).canSell, false);
  const buy = createDemoTradeQuote(
    {
      account: context.account,
      network: "assetchain",
      tokenId: token.id,
      symbol: token.symbol,
      direction: "buy",
      amount: "1",
      balances: position.balances,
      priceUsd: demoTokenDetails(token).priceUsdExact,
    },
    1000,
  );
  const bought = settleTokenPositionTrade(position, buy);
  assert.equal(policy(bought).canSell, true);
  const sell = createDemoTradeQuote(
    {
      ...buy,
      direction: "sell",
      amount: bought.balances.token,
      balances: bought.balances,
      priceUsd: buy.priceUsd,
    },
    2000,
  );
  const sold = settleTokenPositionTrade(bought, sell);
  assert.equal(sold.balances.token, "0");
  assert.equal(policy(sold).canSell, false);
});

test("drawer identity resets across token or wallet sessions while network/auth gates keep context", () => {
  const key = tokenTradeContextKey(context);
  assert.equal(
    tokenTradeContextKey({ ...context, authenticated: true, network: "bnb" }),
    key,
  );
  for (const next of [
    { ...context, sessionKey: "sample:okx:2" },
    { ...context, token: { ...token, id: "new" } },
    { ...context, token: { ...token, chain: "bnb" } },
    { ...context, source: "wallet" },
  ])
    assert.notEqual(tokenTradeContextKey(next), key);
  assert.deepEqual(
    tokenTradeBarPolicy(
      context,
      evidence("100", { ...context, sessionKey: "sample:okx:0" }),
    ),
    { connected: true, canSell: false },
  );
});
