import assert from "node:assert/strict";
import { test } from "node:test";
import {
  requireTestnetCreationProfile,
  TESTNET_MARKETS,
} from "../lib/testnet/config.ts";
import { TESTNET_IMAGE_UPLOAD } from "../lib/testnet/launch-image.ts";
import {
  createTestnetLaunchJournal,
  TESTNET_LAUNCH_JOURNAL_KEY,
} from "../lib/testnet/launch-journal.ts";
import { testnetLaunchIntentKey } from "../lib/testnet/launchpad-create.ts";

const account = `0x${"2".repeat(40)}`;
function record(index = 1, change = {}) {
  const chain = change.chain ?? "assetchain",
    config = TESTNET_MARKETS[chain];
  const action = change.action ?? "create";
  return {
    submission: {
      mode: "testnet",
      route: "launch",
      action,
      hash: `0x${index.toString(16).padStart(64, "0")}`,
      context: {
        chain,
        chainId: config.chainId,
        account,
        providerId: "brave",
        name: "Papi",
        symbol: "PAPI",
        initialPurchaseAmount: "0",
        initialPurchaseUnit: "payment",
        teamAllocation: 0,
        draftKey: "papi.png:3:100",
        ...change.context,
      },
      to: action === "approve" ? config.payment : config.factory,
      data: `${action === "approve" ? "0x095ea7b3" : chain === "assetchain" ? "0x0f4e2456" : "0x5c797310"}${"0".repeat(64)}`,
      factory: config.factory,
      paymentToken: config.payment,
      paymentRequiredRaw: "0",
      implementation: config.implementation,
      tokenImplementation: config.tokenImplementation || `0x${"6".repeat(40)}`,
      submittedAt: 1000 + index,
    },
    logoUrl: "https://res.cloudinary.com/moonpie/image/upload/papi.png",
    metadataAttempted: false,
  };
}
function storage(initial = null) {
  let raw = initial,
    blockedRead = false,
    blockedWrite = false;
  return {
    getItem(key) {
      assert.equal(key, TESTNET_LAUNCH_JOURNAL_KEY);
      if (blockedRead) throw Error("Blocked");
      return raw;
    },
    setItem(key, value) {
      assert.equal(key, TESTNET_LAUNCH_JOURNAL_KEY);
      if (blockedWrite) throw Error("Quota exceeded");
      raw = value;
    },
    blockRead(value = true) {
      blockedRead = value;
    },
    blockWrite(value = true) {
      blockedWrite = value;
    },
    value() {
      return raw;
    },
  };
}
const intent = (row) => testnetLaunchIntentKey(row.submission.context);

test("pending approvals and subsequent create hashes restore in their original review", () => {
  const store = storage(),
    journal = createTestnetLaunchJournal(() => store);
  const approval = record(1, { action: "approve" }),
    create = record(2);
  assert.equal(journal.retain(approval).persistent, true);
  assert.equal(journal.restore(intent(approval)).submission.action, "approve");
  assert.equal(journal.retain(create).persistent, true);
  assert.equal(
    journal.restore(intent(create)).submission.hash,
    create.submission.hash,
  );
  const fresh = createTestnetLaunchJournal(() => store);
  assert.equal(
    fresh.restore(intent(create)).submission.hash,
    create.submission.hash,
  );
});

test("account, network, provider and draft inputs cannot inherit another launch", () => {
  const saved = record(),
    store = storage(),
    journal = createTestnetLaunchJournal(() => store);
  journal.retain(saved);
  for (const different of [
    record(2, { context: { account: `0x${"5".repeat(40)}` } }),
    record(2, { chain: "bnb" }),
    record(2, { context: { providerId: "metamask" } }),
    record(2, { context: { draftKey: "different-image" } }),
    record(2, { context: { initialPurchaseAmount: "1" } }),
    record(2, { context: { initialPurchaseUnit: "token" } }),
    record(2, { context: { name: "Other" } }),
  ])
    assert.equal(journal.restore(intent(different)), undefined);
  assert.equal(
    journal.restore(intent(saved)).submission.hash,
    saved.submission.hash,
  );
});

test("returned hashes are retained independently of the current wallet/mode and copied immutably", () => {
  const saved = record(),
    store = storage(),
    journal = createTestnetLaunchJournal(() => store),
    key = intent(saved);
  // There is no current-wallet/mode callback: a completed wallet request always journals its original context.
  assert.equal(journal.retain(saved).persistent, true);
  saved.submission.context.name = "Changed after submission";
  saved.submission.hash = `0x${"9".repeat(64)}`;
  const recovered = journal.restore(key);
  assert.equal(recovered.submission.context.name, "Papi");
  assert.equal(recovered.submission.hash, record().submission.hash);
  assert.equal(Object.isFrozen(recovered.submission.context), true);
});

test("malformed storage and damaged optional image fields never import financial authority", () => {
  for (const raw of [
    "not JSON",
    "{}",
    "x".repeat(524_289),
    JSON.stringify([
      {},
      { submission: { mode: "demo" } },
      { ...record(), submission: { ...record().submission, mode: "demo" } },
    ]),
  ]) {
    const store = storage(raw),
      journal = createTestnetLaunchJournal(() => store),
      valid = record();
    assert.equal(journal.restore(intent(valid)), undefined);
    assert.equal(journal.retain(valid).persistent, true);
    assert.equal(
      journal.restore(intent(valid)).submission.hash,
      valid.submission.hash,
    );
  }
  const saved = record(),
    store = storage(
      JSON.stringify([{ ...saved, logoUrl: "data:image/png;base64,x" }]),
    );
  const recovered = createTestnetLaunchJournal(() => store).restore(
    intent(saved),
  );
  assert.equal(recovered.submission.hash, saved.submission.hash);
  assert.equal(recovered.logoUrl, undefined);
});

test("wrong route, wrong chain, malformed calldata and unsupported records are ignored", () => {
  const valid = record(),
    variants = [
      { ...valid, submission: { ...valid.submission, route: "graduated" } },
      {
        ...valid,
        submission: {
          ...valid.submission,
          context: { ...valid.submission.context, chainId: 97 },
        },
      },
      { ...valid, submission: { ...valid.submission, data: "not hex" } },
      {
        ...valid,
        submission: { ...valid.submission, to: valid.submission.paymentToken },
      },
      { ...valid, submission: { ...valid.submission, hash: "0x0" } },
      {
        ...valid,
        submission: { ...valid.submission, paymentRequiredRaw: "-1" },
      },
    ];
  const store = storage(JSON.stringify(variants)),
    journal = createTestnetLaunchJournal(() => store);
  assert.equal(journal.restore(intent(valid)), undefined);
  for (const invalid of variants)
    assert.equal(journal.retain(invalid).persistent, false);
});

test("storage getter, reads and quota failures still preserve bounded session recovery", () => {
  const saved = record();
  const inaccessible = createTestnetLaunchJournal(() => {
    throw Error("Access denied");
  });
  assert.equal(inaccessible.retain(saved).persistent, false);
  assert.equal(
    inaccessible.restore(intent(saved)).submission.hash,
    saved.submission.hash,
  );
  for (const failing of ["read", "write"]) {
    const store = storage(),
      journal = createTestnetLaunchJournal(() => store);
    if (failing === "read") store.blockRead();
    else store.blockWrite();
    journal.retain(saved);
    assert.equal(
      journal.restore(intent(saved)).submission.hash,
      saved.submission.hash,
    );
  }
});

test("failed deletion persistence cannot resurrect confirmed approval or reverted create in this session", () => {
  for (const action of ["approve", "create"]) {
    const saved = record(1, { action }),
      store = storage(JSON.stringify([saved])),
      journal = createTestnetLaunchJournal(() => store);
    assert(journal.restore(intent(saved)));
    store.blockWrite();
    assert.equal(journal.discard(saved.submission.hash).persistent, false);
    assert.equal(journal.restore(intent(saved)), undefined);
    store.blockWrite(false);
    // Restore itself must not re-import the old persistent row after write access returns.
    assert.equal(journal.restore(intent(saved)), undefined);
    const next = record(2, { context: { draftKey: "next" } });
    assert.equal(journal.retain(next).persistent, true);
    assert.equal(
      createTestnetLaunchJournal(() => store).restore(intent(saved)),
      undefined,
    );
    assert.equal(
      journal.restore(intent(next)).submission.hash,
      next.submission.hash,
    );
  }
});

test("deletion removes only the matching hash and survives a new journal instance", () => {
  const old = record(),
    other = record(2, { context: { draftKey: "another" } }),
    store = storage(),
    journal = createTestnetLaunchJournal(() => store);
  journal.retain(old);
  journal.retain(other);
  journal.discard(old.submission.hash.toUpperCase().replace("0X", "0x"));
  const fresh = createTestnetLaunchJournal(() => store);
  assert.equal(fresh.restore(intent(old)), undefined);
  assert.equal(
    fresh.restore(intent(other)).submission.hash,
    other.submission.hash,
  );
});

test("persisted and fallback memory retention are both bounded to the latest20 records", () => {
  for (const accessible of [true, false]) {
    const store = storage(),
      journal = createTestnetLaunchJournal(() =>
        accessible ? store : undefined,
      );
    for (let i = 1; i <= 25; i++)
      journal.retain(record(i, { context: { draftKey: `draft-${i}` } }));
    assert.equal(
      journal.restore(intent(record(1, { context: { draftKey: "draft-1" } }))),
      undefined,
    );
    assert.equal(
      journal.restore(intent(record(25, { context: { draftKey: "draft-25" } })))
        .submission.hash,
      record(25).submission.hash,
    );
    if (accessible) assert.equal(JSON.parse(store.value()).length, 20);
  }
});

test("same hash metadata updates coalesce; no authentication or extra fields are stored", () => {
  const saved = record(),
    store = storage(),
    journal = createTestnetLaunchJournal(() => store);
  journal.retain({
    ...saved,
    bearer: "never-store",
    submission: { ...saved.submission, secret: "never-store" },
  });
  journal.retain({ ...saved, metadataAttempted: true });
  const values = JSON.parse(store.value());
  assert.equal(values.length, 1);
  assert.equal(values[0].metadataAttempted, true);
  assert(!store.value().includes("never-store"));
});

test("a confirmed create keeps a chain-scoped receipt hint across reloads and metadata updates", () => {
  const asset = record(),
    bsc = record(2, { chain: "bnb" }),
    store = storage(),
    journal = createTestnetLaunchJournal(() => store),
    tokenAddress = `0x${"aB".repeat(20)}`;
  journal.retain({ ...asset, tokenAddress });
  journal.retain({ ...bsc, tokenAddress });
  journal.retain({ ...asset, metadataAttempted: true });
  assert.equal(journal.restore(intent(asset)).metadataAttempted, true);
  const fresh = createTestnetLaunchJournal(() => store);
  assert.equal(
    fresh.restoreByToken("assetchain", tokenAddress).submission.hash,
    asset.submission.hash,
  );
  assert.equal(
    fresh.restoreByToken("bnb", tokenAddress).submission.hash,
    bsc.submission.hash,
  );
  fresh.retain({ ...asset, metadataSaved: true });
  assert.equal(fresh.restore(intent(asset)), undefined);
  assert.equal(
    fresh.restoreByToken("assetchain", tokenAddress).submission.hash,
    asset.submission.hash,
  );
  const approval = record(3, { action: "approve" }),
    otherToken = `0x${"b".repeat(40)}`;
  fresh.retain({ ...approval, tokenAddress: otherToken });
  assert.equal(fresh.restoreByToken("assetchain", otherToken), undefined);
});

test("Explore recovers a bounded set of chain-scoped protected launch hints across reloads", () => {
  const store = storage();
  const journal = createTestnetLaunchJournal(() => store);
  const address = (number) => `0x${number.toString(16).padStart(40, "0")}`;
  function retain(index, chain, tokenAddress, action = "create") {
    const fixture = record(index, { chain, action });
    const profile = requireTestnetCreationProfile(chain);
    const value = {
      ...fixture,
      tokenAddress,
      submission: {
        ...fixture.submission,
        to: action === "approve" ? profile.payment : profile.factory,
        factory: profile.factory,
        paymentToken: profile.payment,
        implementation: profile.implementation,
        tokenImplementation: profile.tokenImplementation,
      },
    };
    assert.equal(journal.retain(value).persistent, true);
    return value.submission.hash;
  }
  for (let index = 1; index <= 5; index++)
    retain(index, "assetchain", address(index));
  const latest = retain(6, "assetchain", address(5));
  const bnb = retain(7, "bnb", address(5));
  retain(8, "assetchain", undefined);
  retain(9, "assetchain", address(8), "approve");
  journal.retain({ ...record(10), tokenAddress: address(9) });

  const reopened = createTestnetLaunchJournal(() => store);
  const assetHints = reopened.listLookupHints("assetchain");
  assert.deepEqual(
    assetHints.map((hint) => hint.tokenAddress),
    [5, 4, 3, 2].map(address),
  );
  assert.equal(assetHints[0].hash, latest);
  assert.equal(assetHints[0].owner, account);
  assert.deepEqual(
    reopened.listLookupHints("bnb").map((hint) => hint.hash),
    [bnb],
  );
});

test("both Testnets restore creator artwork after reload and preserve verified indexed artwork", () => {
  const store = storage();
  const journal = createTestnetLaunchJournal(() => store);
  const image = `https://res.cloudinary.com/${TESTNET_IMAGE_UPLOAD.cloud}/image/upload/token/papi.png`;
  const tokenAddress = `0x${"a".repeat(40)}`;
  for (const chain of ["assetchain", "bnb"]) {
    const { submission } = record(1, { chain });
    const token = {
      chain,
      contractAddress: tokenAddress,
      name: submission.context.name,
      symbol: submission.context.symbol,
      owner: submission.context.account,
      image: "",
      testnet: {
        chainId: submission.context.chainId,
        launchHash: submission.hash,
        factory: submission.factory,
        paymentToken: submission.paymentToken,
      },
    };
    assert.equal(journal.withImage(token), token);
    // The hash is saved before receipt verification and can survive a reload
    // before the token address is attached to the journal record.
    journal.retain({ submission, logoUrl: image });
    assert.equal(
      createTestnetLaunchJournal(() => store).withImage(token).image,
      image,
    );
    journal.retain({ submission, tokenAddress });
    const fresh = createTestnetLaunchJournal(() => store);
    assert.equal(fresh.withImage(token).image, image);
    const indexed = { ...token, image: "https://verified.invalid/logo.png" };
    assert.equal(fresh.withImage(indexed), indexed);
    for (const different of [
      { ...token, owner: `0x${"9".repeat(40)}` },
      { ...token, contractAddress: `0x${"b".repeat(40)}` },
      {
        ...token,
        testnet: { ...token.testnet, launchHash: record(2).submission.hash },
      },
      {
        ...token,
        testnet: { ...token.testnet, factory: `0x${"c".repeat(40)}` },
      },
      { ...token, testnet: { ...token.testnet, chainId: 1 } },
    ]) {
      assert.equal(fresh.withImage(different), different);
    }
    const previousImage =
      "https://res.cloudinary.com/dhacpzea6/image/upload/token/papi.png";
    journal.retain({ submission, tokenAddress, logoUrl: previousImage });
    assert.equal(
      createTestnetLaunchJournal(() => store).withImage(token).image,
      previousImage,
    );
    for (const logoUrl of [
      "https://other.invalid/papi.png",
      "https://res.cloudinary.com/other-cloud/image/upload/token/papi.png",
    ]) {
      journal.retain({ submission, tokenAddress, logoUrl });
      assert.equal(
        createTestnetLaunchJournal(() => store).withImage(token),
        token,
      );
    }
  }
});

test("both networks remain distinct and a new accepted hash cannot be evicted by stored future timestamps", () => {
  const asset = record(1),
    bsc = record(1, { chain: "bnb" }),
    store = storage(),
    journal = createTestnetLaunchJournal(() => store);
  journal.retain(asset);
  journal.retain(bsc);
  assert.equal(
    journal.restore(intent(asset)).submission.context.chain,
    "assetchain",
  );
  assert.equal(journal.restore(intent(bsc)).submission.context.chain, "bnb");
  const future = Array.from({ length: 20 }, (_, i) => {
    const row = record(i + 1, { context: { draftKey: `old-${i}` } });
    row.submission.submittedAt = Number.MAX_SAFE_INTEGER - i;
    return row;
  });
  const poisoned = storage(JSON.stringify(future)),
    accepted = record(50),
    fresh = createTestnetLaunchJournal(() => poisoned);
  fresh.retain(accepted);
  assert.equal(
    fresh.restore(intent(accepted)).submission.hash,
    accepted.submission.hash,
  );
  assert.equal(JSON.parse(poisoned.value()).length, 20);
});
