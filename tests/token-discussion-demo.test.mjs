import assert from "node:assert/strict";
import { test } from "node:test";
import { Tokens } from "../constants/index.ts";
import {
  addMarketToken,
  createMarketSnapshot,
  tickMarket,
} from "../features/demo/market-demo.ts";
import { bridgeAmountToUnits } from "../lib/bridge-amount.ts";
import { DEMO_TOKEN_SEEDS } from "../lib/demo-token-seeds.ts";
import { DEMO_LAUNCHPAD_ACCOUNT } from "../lib/profile-portfolio-demo.ts";
import { tokenChainKey } from "../lib/token-chains.ts";
import { demoTokenDetails } from "../lib/token-detail-data.ts";
import {
  addDemoTokenComment,
  canUseDemoDiscussion,
  createDemoIncomingComment,
  DEMO_COMMENT_LIMIT,
  demoCommentAge,
  demoCommentError,
  demoMoonTalkIncomingAuthor,
  demoTokenComments,
  demoTokenHolders,
  demoTokenHoldersCount,
  demoTokenTop10Allocation,
  toggleDemoCommentLike,
} from "../lib/token-discussion-demo.ts";
import { tokenTradeContextKey } from "../lib/token-trade-bar.ts";

const token = Tokens[0];
const session = {
  account: DEMO_LAUNCHPAD_ACCOUNT.toUpperCase(),
  source: "demo",
  authenticated: true,
  sessionKey: "sample:discussion:1",
  balanceEvidence: {
    contextKey: tokenTradeContextKey({
      token,
      account: DEMO_LAUNCHPAD_ACCOUNT,
      source: "demo",
      sessionKey: "sample:discussion:1",
    }),
    quantity: "1000000",
  },
};
const now = Date.parse("2026-10-21T12:00:00.000Z");

test("manual incoming examples require a current eligible public sender and preserve exact conversation scope", () => {
  const snapshot = createMarketSnapshot();
  const key = tokenChainKey(token);
  const pool = snapshot.pools[key];
  const ledger = snapshot.holderLedgers[key];
  const comments = demoTokenComments(token);
  const event = {
    id: "manual-demo:sample-room:1",
    tokenKey: key,
    contextKey: "sample-room",
    createdAt: now,
    source: "manual-demo",
  };
  const author = demoMoonTalkIncomingAuthor(token, pool, ledger);
  assert.ok(
    ledger.nodes.some(
      (node) => node.address === author && node.role === "wallet",
    ),
  );
  const appended = createDemoIncomingComment(
    token,
    comments,
    event,
    pool,
    ledger,
  );
  assert.equal(appended.length, comments.length + 1);
  assert.equal(appended[0].author, author);
  assert.equal(appended[0].tokenKey, key);
  assert.equal(appended[0].id, event.id);
  assert.match(
    appended[0].message,
    /sample MoonTalk message added from Demo settings/,
  );
  assert.equal(comments.length, 3);
  assert.equal(
    createDemoIncomingComment(token, appended, event, pool, ledger),
    appended,
  );
  assert.ok(Object.isFrozen(appended) && Object.isFrozen(appended[0]));
  for (const override of [
    { source: "market" },
    { tokenKey: "bnb:other" },
    { contextKey: "other-room" },
    { contextKey: "" },
    { createdAt: NaN },
    { createdAt: -1 },
    { id: "live-event:1" },
  ])
    assert.equal(
      createDemoIncomingComment(
        token,
        comments,
        { ...event, ...override },
        pool,
        ledger,
      ),
      undefined,
    );
  assert.equal(
    createDemoIncomingComment(
      token,
      [{ ...comments[0], tokenKey: "other" }],
      event,
      pool,
      ledger,
    ),
    undefined,
  );
  const full = Array.from({ length: DEMO_COMMENT_LIMIT }, (_, index) => ({
    ...comments[0],
    id: `existing-${index}`,
  }));
  assert.equal(
    createDemoIncomingComment(token, full, event, pool, ledger),
    undefined,
  );
  assert.equal(
    demoMoonTalkIncomingAuthor(token, pool, { ...ledger, tokenKey: "other" }),
    undefined,
  );
  assert.equal(
    demoMoonTalkIncomingAuthor({ ...token, id: "unknown" }, pool, ledger),
    undefined,
  );
});

test("manual incoming messages do not invent sender holdings on unfunded newborns or tiny markets", () => {
  const snapshot = addMarketToken(createMarketSnapshot(), now, "bnb");
  const arrival = snapshot.tokens.find((candidate) =>
    candidate.id.startsWith("demo-market-"),
  );
  const key = tokenChainKey(arrival);
  assert.equal(
    demoMoonTalkIncomingAuthor(
      arrival,
      snapshot.pools[key],
      snapshot.holderLedgers[key],
    ),
    undefined,
  );
  assert.equal(
    createDemoIncomingComment(
      arrival,
      [],
      {
        id: "manual-demo:new-room:1",
        tokenKey: key,
        contextKey: "new-room",
        createdAt: now,
        source: "manual-demo",
      },
      snapshot.pools[key],
      snapshot.holderLedgers[key],
    ),
    undefined,
  );
  const tiny = { ...token, marketCap: 0.01 };
  assert.equal(demoMoonTalkIncomingAuthor(tiny), undefined);
});

test("fixture threads bind chain/token and new arrivals have no pre-arrival conversations", () => {
  const comments = demoTokenComments(token);
  assert.equal(comments.length, 3);
  assert.equal(comments.filter((comment) => comment.parentId).length, 1);
  assert.ok(
    comments.every(
      (comment) =>
        comment.tokenKey === tokenChainKey(token) &&
        /^0x[\da-f]{40}$/i.test(comment.author),
    ),
  );
  assert.ok(Object.isFrozen(comments) && Object.isFrozen(comments[0]));
  assert.equal(demoTokenComments({ ...token, chain: "bnb" }), undefined);
  const snapshot = addMarketToken(createMarketSnapshot(), now, "bnb");
  const arrival = snapshot.tokens.find((candidate) =>
    candidate.id.startsWith("demo-market-"),
  );
  assert.deepEqual(demoTokenComments(arrival), []);
  assert.equal(
    demoTokenComments({ ...arrival, chain: "assetchain" }),
    undefined,
  );
  assert.equal(demoTokenComments({ ...token, id: "unknown" }), undefined);
});

test("only signed sample identity can add trimmed local messages and replies without mutating fixture data", () => {
  const comments = demoTokenComments(token);
  const before = structuredClone(comments);
  const options = {
    token,
    comments,
    message: "  Hello crew  ",
    now,
    serial: 0,
    ...session,
  };
  assert.equal(canUseDemoDiscussion(session), true);
  for (const override of [
    { source: "wallet" },
    { source: "public" },
    { account: Tokens[0].owner },
    { authenticated: false },
    { account: undefined },
  ]) {
    assert.throws(
      () => addDemoTokenComment({ ...options, ...override }),
      /Verify the sample wallet/,
    );
  }
  const next = addDemoTokenComment(options);
  assert.equal(next[0].message, "Hello crew");
  assert.equal(next[0].createdAt, now);
  assert.equal(next[0].author, session.account);
  assert.deepEqual(comments, before);
  const reply = addDemoTokenComment({
    ...options,
    comments: next,
    parentId: comments[0].id,
    serial: 1,
  });
  assert.equal(reply[0].parentId, comments[0].id);
  assert.throws(
    () => addDemoTokenComment({ ...options, parentId: comments[2].id }),
    /existing conversation/,
  );
  assert.throws(
    () =>
      addDemoTokenComment({
        ...options,
        comments: demoTokenComments(Tokens[1]),
      }),
    /unavailable/,
  );
  assert.throws(
    () => addDemoTokenComment({ ...options, comments: next }),
    /already/,
  );
});

test("message bounds, timestamps and sample-relative age do not invent a fixture wall-clock date", () => {
  const options = {
    token,
    comments: demoTokenComments(token),
    now,
    serial: 0,
    ...session,
  };
  assert.match(demoCommentError("  "), /Write/);
  assert.equal(demoCommentError("a".repeat(500)), undefined);
  assert.match(demoCommentError("a".repeat(501)), /500/);
  assert.throws(
    () => addDemoTokenComment({ ...options, message: "" }),
    /Write/,
  );
  assert.throws(
    () => addDemoTokenComment({ ...options, message: "test", now: NaN }),
    /could not/,
  );
  assert.equal(demoCommentAge(options.comments[0], now), "42m ago");
  assert.equal(
    demoCommentAge({ ageSeconds: 0, createdAt: now }, now),
    "Just now",
  );
  assert.equal(
    demoCommentAge({ ageSeconds: 0, createdAt: now }, now + 120000),
    "2m ago",
  );
});

test("likes toggle once per case-insensitive account and cannot cross token conversations", () => {
  const comments = demoTokenComments(token);
  const liked = toggleDemoCommentLike(token, comments, comments[0].id, session);
  assert.equal(liked[0].likes, comments[0].likes + 1);
  assert.equal(liked[0].likedBy.length, 1);
  const unliked = toggleDemoCommentLike(token, liked, comments[0].id, {
    ...session,
    account: session.account.toLowerCase(),
  });
  assert.equal(unliked[0].likes, comments[0].likes);
  assert.equal(unliked[0].likedBy.length, 0);
  assert.throws(
    () => toggleDemoCommentLike(Tokens[1], comments, comments[0].id, session),
    /unavailable/,
  );
  assert.throws(
    () =>
      toggleDemoCommentLike(token, comments, comments[0].id, {
        ...session,
        source: "wallet",
      }),
    /Verify the sample wallet/,
  );
});

test("complete fictional holder rows reconcile quantities with fixed supply and unique addresses", () => {
  for (const candidate of Tokens) {
    const data = demoTokenHolders(candidate);
    const supply = bridgeAmountToUnits(data.totalSupply, 18);
    const sum = data.rows.reduce(
      (total, row) => total + bridgeAmountToUnits(row.quantity, 18),
      0n,
    );
    assert.equal(sum, supply);
    assert.equal(Number((sum * 1000000n) / supply) / 10000, data.shownPercent);
    assert.equal(
      new Set(data.rows.map((row) => row.address)).size,
      data.rows.length,
    );
    assert.ok(data.rows.every((row) => /^0x[\da-f]{40}$/i.test(row.address)));
    assert.equal(data.totalHolders, data.rows.length);
    assert.equal(
      data.rows.filter((row) => row.kind !== "curve" && row.kind !== "pool")
        .length,
      80 + (DEMO_TOKEN_SEEDS[tokenChainKey(candidate)] ? 3 : 0),
    );
    const top10Units = data.rows
      .filter((row) => row.kind !== "curve" && row.kind !== "pool")
      .slice(0, 10)
      .reduce((sum, row) => sum + bridgeAmountToUnits(row.quantity, 18), 0n);
    assert.equal(
      demoTokenTop10Allocation(candidate),
      Number((top10Units * 1000000n + supply / 2n) / supply) / 10000,
    );
    assert.equal(demoTokenHoldersCount(candidate), data.totalHolders);
  }
  assert.equal(demoTokenHolders({ ...token, id: "unknown" }), undefined);
  assert.equal(
    demoTokenTop10Allocation({ ...token, id: "unknown" }),
    undefined,
  );
});

test("Dev holder identity remains separate from Quick launch allocation and system reserves", () => {
  const token = Tokens.find(
    (candidate) =>
      candidate.chain === "bnb" &&
      demoTokenDetails(candidate).launch.mode === "quick",
  );
  const details = demoTokenDetails(token);
  const holders = demoTokenHolders(token);
  const creator = holders.rows.find((row) => row.creator);
  assert.ok(creator);
  assert.equal(creator.address, token.owner.toLowerCase());
  assert.equal(creator.kind, "dev");
  assert.equal(creator.role, "Dev wallet");
  assert.ok(bridgeAmountToUnits(creator.quantity, 18) > 0n);
  assert.equal(details.launch.creatorAllocationPercent, 0);
  assert.equal(details.launch.creatorAllocationQuantity, "0");
  assert.equal(
    holders.rows.filter((row) => row.kind === "curve" || row.kind === "pool")
      .length,
    1,
  );
  assert.ok(
    holders.rows.every((row) =>
      row.kind === "dev" ? row.creator === true : row.creator === undefined,
    ),
  );
});

test("projected pool holder uses exact current reserves; newborn holders do not predate trades", () => {
  let snapshot = addMarketToken(createMarketSnapshot(), now, "bnb");
  let arrival = snapshot.tokens.find((candidate) =>
    candidate.id.startsWith("demo-market-"),
  );
  let pool = snapshot.pools[tokenChainKey(arrival)];
  let data = demoTokenHolders(arrival, pool);
  assert.equal(data.rows.length, 1);
  assert.equal(data.totalHolders, 1);
  assert.equal(demoTokenTop10Allocation(arrival, pool), 0);
  assert.equal(
    bridgeAmountToUnits(data.rows[0].quantity, 18).toString(),
    pool.tokenReserveUnits,
  );
  for (let index = 0; index < 30; index++)
    snapshot = tickMarket(snapshot, now + index + 1);
  arrival = snapshot.tokens.find((candidate) => candidate.id === arrival.id);
  pool = snapshot.pools[tokenChainKey(arrival)];
  const ledger = snapshot.holderLedgers[tokenChainKey(arrival)];
  data = demoTokenHolders(arrival, pool, ledger);
  const poolRow = data.rows.find((row) => row.role);
  assert.equal(
    bridgeAmountToUnits(poolRow.quantity, 18).toString(),
    pool.tokenReserveUnits,
  );
  assert.ok(data.rows.length <= data.totalHolders);
  assert.ok(data.rows.filter((row) => !row.role).length <= pool.trades);
  assert.equal(
    demoTokenTop10Allocation(arrival, pool, ledger),
    Math.round(
      data.rows
        .filter((row) => !row.role)
        .slice(0, 10)
        .reduce((sum, row) => sum + row.percentage, 0) * 10000,
    ) / 10000,
  );
  assert.ok(data.shownPercent <= 100);
  assert.equal(
    demoTokenHolders({ ...arrival, chain: "assetchain" }, pool),
    undefined,
  );
});
