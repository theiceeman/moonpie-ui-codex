import assert from "node:assert/strict";
import { test } from "node:test";
import {
  requireTestnetCreationProfile,
  TESTNET_MARKETS,
} from "../lib/testnet/config.ts";
import { testnetCloneCode } from "../lib/testnet/market-deployment.ts";
import {
  moonTalkSwitchIntent,
  parseMoonTalkPost,
  postTestnetMoonTalk,
  projectMoonTalkReplies,
} from "../lib/testnet/moontalk-api.ts";
import {
  connectSelectedWallet,
  testnetWalletNetwork,
} from "../lib/wallet/network.ts";

const tokenId = "11111111-1111-4111-8111-111111111111",
  parentId = "22222222-2222-4222-8222-222222222222";
const account = `0x${"1".repeat(40)}`,
  token = `0x${"2".repeat(40)}`,
  exchange = `0x${"3".repeat(40)}`,
  other = `0x${"4".repeat(40)}`;
function fixture(chain = "assetchain", protectedMarket = false) {
  const config = protectedMarket
      ? requireTestnetCreationProfile(chain)
      : TESTNET_MARKETS[chain],
    input = {
      chain,
      tokenId,
      account,
      exchangeAddress: exchange,
      tokenAddress: token,
      message: "Hello moon",
      ...(protectedMarket ? { factory: config.factory } : {}),
    };
  const state = {
    calls: [],
    owner: account,
    chainId: config.chainId,
    exchange,
    token,
    implementation: config.implementation,
    payment: config.payment,
    failPost: false,
    failRefresh: false,
    posted: false,
    comments: [
      {
        unique_id: parentId,
        token_id: tokenId,
        user: { wallet_address: other },
        message: "An actual original message",
        created_at: "2026-11-06T10:00:00Z",
      },
    ],
  };
  const fetcher = async (url, init) => {
    state.calls.push({ url, ...init });
    const parsed = new URL(url);
    let result;
    if (url === config.rpc) {
      assert.equal(init.headers.Authorization, undefined);
      const rpc = JSON.parse(init.body);
      const word = (value) => `0x${value.slice(2).padStart(64, "0")}`;
      result = {
        jsonrpc: "2.0",
        id: rpc.id,
        result:
          rpc.method === "eth_chainId"
            ? `0x${state.chainId.toString(16)}`
            : rpc.method === "eth_getCode"
              ? testnetCloneCode(state.implementation)
              : word(
                  rpc.params[0].data === "0x3013ce29"
                    ? state.payment
                    : state.token,
                ),
      };
    } else if (parsed.pathname === "/api/user/me") {
      assert.equal(init.headers.Authorization, "Bearer test-session");
      result = {
        error: false,
        result: { unique_id: "auth-user", wallet_address: state.owner },
      };
    } else if (parsed.pathname === `/api/tokens/${tokenId}`) {
      assert.equal(parsed.searchParams.get("chain"), config.apiChain);
      assert.equal(init.headers.Authorization, undefined);
      result = {
        error: false,
        result: [
          {
            unique_id: tokenId,
            chain: config.apiChain,
            contract_version: protectedMarket ? "protected-v1" : "v0.0.9",
            contract_address: state.exchange,
            name: "Token",
            symbol: "TOK",
            description: "",
            logo_url: "",
            stats: {},
          },
        ],
      };
    } else if (parsed.pathname === `/api/token/comments/${tokenId}`) {
      assert.equal(parsed.searchParams.get("chain"), config.apiChain);
      if (init.method === "POST") {
        assert.equal(init.headers.Authorization, "Bearer test-session");
        if (state.failPost)
          return new Response(JSON.stringify({ error: true }), { status: 400 });
        const body = JSON.parse(init.body);
        assert.deepEqual(Object.keys(body), ["message"]);
        state.posted = true;
        state.comments.push({
          unique_id: "33333333-3333-4333-8333-333333333333",
          token_id: tokenId,
          user: { wallet_address: account },
          message: body.message,
          created_at: "2026-11-06T10:01:00Z",
        });
        result = { error: false, code: 200, result: null };
      } else {
        assert.equal(init.headers.Authorization, undefined);
        if (state.posted && state.failRefresh) throw Error("Read failed");
        result = { error: false, result: state.comments };
      }
    } else assert.fail(`Unexpected route ${parsed.pathname}`);
    assert.equal(init.credentials, "omit");
    assert.equal(init.redirect, "error");
    assert.equal(init.cache, "no-store");
    return Response.json(result);
  };
  return { state, input, fetcher };
}
test("actual POST sends only authenticated message text on each verified token network and reloads comments", async () => {
  for (const chain of ["assetchain", "bnb"]) {
    const { state, input, fetcher } = fixture(chain);
    const result = await postTestnetMoonTalk(
      input,
      "Bearer test-session",
      new AbortController().signal,
      fetcher,
    );
    assert.equal(result.accepted, true);
    assert.equal(result.comments.length, 2);
    assert.equal(result.account, account);
    assert.equal(
      state.calls.filter(
        (x) => x.method === "POST" && x.url.includes("/api/token/comments/"),
      ).length,
      1,
    );
  }
});
test("protected MoonTalk on both chains uses its own factory and can post and reply", async () => {
  for (const chain of ["assetchain", "bnb"]) {
    for (const parent of [undefined, parentId]) {
      const { input, fetcher } = fixture(chain, true);
      const result = await postTestnetMoonTalk(
        { ...input, ...(parent ? { parentId: parent } : {}) },
        "Bearer test-session",
        new AbortController().signal,
        fetcher,
      );
      const [comment] = projectMoonTalkReplies(result.comments).slice(-1);
      assert.equal(comment.message, input.message);
      assert.equal(comment.parentId, parent);
    }
  }
});
test("quoted replies persist the actual parent UUID/excerpt and render only against a matching token conversation", async () => {
  const { state, input, fetcher } = fixture();
  input.parentId = parentId;
  const result = await postTestnetMoonTalk(
    input,
    "Bearer test-session",
    new AbortController().signal,
    fetcher,
  );
  const posted = state.comments.at(-1);
  assert.ok(posted.message.includes(parentId));
  assert.ok(posted.message.includes("An actual original message"));
  const projected = projectMoonTalkReplies(result.comments);
  assert.equal(projected.at(-1).parentId, parentId);
  assert.equal(projected.at(-1).message, input.message);
  assert.equal(
    projectMoonTalkReplies([result.comments.at(-1)])[0].parentId,
    undefined,
  );
  const missing = fixture();
  missing.input.parentId = "44444444-4444-4444-8444-444444444444";
  await assert.rejects(
    postTestnetMoonTalk(
      missing.input,
      "Bearer test-session",
      new AbortController().signal,
      missing.fetcher,
    ),
    (error) => error.status === 409,
  );
  assert.equal(missing.state.posted, false);
});
test("wrong bearer owner, network, exchange or ERC20 identity never reaches message POST", async () => {
  for (const change of [
    (s) => {
      s.owner = other;
    },
    (s) => {
      s.chainId = 1;
    },
    (s) => {
      s.exchange = other;
    },
    (s) => {
      s.token = other;
    },
    (s) => {
      s.payment = other;
    },
    (s) => {
      s.implementation =
        requireTestnetCreationProfile("assetchain").implementation;
    },
  ]) {
    const { state, input, fetcher } = fixture();
    change(state);
    await assert.rejects(
      postTestnetMoonTalk(
        input,
        "Bearer test-session",
        new AbortController().signal,
        fetcher,
      ),
    );
    assert.equal(state.posted, false);
  }
});
test("invalid UUIDs, extra author fields, oversized bodies and absent auth fail without writing", async () => {
  for (const change of [
    (i) => {
      i.tokenId = "../other";
    },
    (i) => {
      i.message = "x".repeat(501);
    },
    (i) => {
      i.author = other;
    },
    (i) => {
      i.chain = "mainnet";
    },
    (i) => {
      i.message = "  ";
    },
  ]) {
    const { input } = fixture();
    change(input);
    assert.throws(() => parseMoonTalkPost(input));
  }
  const { state, input, fetcher } = fixture();
  await assert.rejects(
    postTestnetMoonTalk(input, null, new AbortController().signal, fetcher),
    (error) => error.status === 401,
  );
  assert.equal(state.calls.length, 0);
});
test("rejected writes stay rejected while a failed refresh after acceptance does not create a false retry", async () => {
  const rejected = fixture();
  rejected.state.failPost = true;
  await assert.rejects(
    postTestnetMoonTalk(
      rejected.input,
      "Bearer test-session",
      new AbortController().signal,
      rejected.fetcher,
    ),
    (error) => error.status === 400,
  );
  const accepted = fixture();
  accepted.state.failRefresh = true;
  const result = await postTestnetMoonTalk(
    accepted.input,
    "Bearer test-session",
    new AbortController().signal,
    accepted.fetcher,
  );
  assert.equal(result.accepted, true);
  assert.equal(result.comments, undefined);
  assert.deepEqual(
    accepted.state.calls
      .filter((x) => x.url.includes("/api/token/comments/"))
      .map((x) => x.method),
    ["POST", "GET"],
  );
  assert.equal(
    accepted.state.calls.filter(
      (x) => x.method === "POST" && x.url.includes("/api/token/comments/"),
    ).length,
    1,
  );
});

test("MoonTalk network switching accepts its expected chain/session changes while cancelling different wallet or token intents", async () => {
  const switchWallet = async (chain, change) => {
    const network = testnetWalletNetwork(chain);
    const identity = {
      mode: "testnet",
      account,
      chain,
      chainId: network.id,
      tokenId,
      exchangeAddress: exchange,
      tokenAddress: token,
      currentWalletChain: 1,
      sessionKey: "before",
    };
    const expected = moonTalkSwitchIntent(identity);
    let currentChain = "0x1";
    const provider = {
      request: async (request) => {
        if (
          request.method === "eth_requestAccounts" ||
          request.method === "eth_accounts"
        )
          return [account];
        if (request.method === "eth_chainId") return currentChain;
        if (request.method === "wallet_switchEthereumChain") {
          currentChain = request.params[0].chainId;
          identity.currentWalletChain = network.id;
          identity.sessionKey = "after-chainChanged";
          change?.(identity);
          return null;
        }
        assert.fail(`Unexpected wallet method ${request.method}`);
      },
    };
    return connectSelectedWallet({
      provider,
      network,
      isCurrent: () => moonTalkSwitchIntent(identity) === expected,
    });
  };
  for (const chain of ["assetchain", "bnb"])
    assert.equal(
      (await switchWallet(chain)).chainId,
      TESTNET_MARKETS[chain].chainId,
    );
  for (const change of [
    (state) => {
      state.account = other;
    },
    (state) => {
      state.mode = "demo";
    },
    (state) => {
      state.tokenAddress = other;
    },
    (state) => {
      state.tokenId = parentId;
    },
  ])
    await assert.rejects(
      switchWallet("assetchain", change),
      (error) => error.code === "stale",
    );
});
