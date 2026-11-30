import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { test } from "node:test";
import {
  LEGACY_TESTNET_CONTRACT_VERSION,
  parseTestnetNetworkConfiguration,
  requireTestnetApiOrigin,
  requireTestnetCreationProfile,
  requireTestnetFactoryProfile,
  requireTestnetNetwork,
  supportsProtectedTestnetCurve,
  TESTNET_MARKETS,
  TESTNET_PROTECTED_DEPLOYMENTS,
  TestnetFactoryProfileMismatchError,
  testnetFactoryProfiles,
} from "../lib/testnet/config.ts";

const fixture = Object.fromEntries(
  fs
    .readFileSync(new URL("../.env.example", import.meta.url), "utf8")
    .split(/\r?\n/)
    .flatMap((line) => {
      const match = /^([A-Z][A-Z_0-9]*)=(.*)$/.exec(line);
      return match ? [[match[1], match[2]]] : [];
    }),
);

test("the explicit env fixture configures both networks without confusing payment TKN with bridged xRWA", () => {
  for (const [chain, id] of [
    ["assetchain", 42421],
    ["bnb", 97],
  ]) {
    const config = parseTestnetNetworkConfiguration(chain, fixture);
    assert.equal(config.configurationError, undefined);
    assert.equal(config.chainId, id);
    assert.match(config.factory, /^0x[\da-f]{40}$/i);
    assert.match(config.payment, /^0x[\da-f]{40}$/i);
    assert.notEqual(config.payment, config.bridgedXrwa);
    assert.equal(requireTestnetNetwork(chain).factory, config.factory);
  }
  assert.equal(requireTestnetApiOrigin(), "https://safelaunch.zenlabs.tech");
  assert.notEqual(
    TESTNET_MARKETS.assetchain.factory,
    TESTNET_MARKETS.bnb.factory,
  );
});

test("missing, malformed, mainnet IDs, insecure URLs and credential URLs never form a valid testnet configuration", () => {
  assert.ok(
    parseTestnetNetworkConfiguration("assetchain", {}).configurationError,
  );
  for (const [key, value] of [
    ["CHAIN_ID", "42420"],
    ["CHAIN_ID", "97"],
    ["CHAIN_ID", "0xa5b5"],
    ["RPC_URL", "http://localhost:8545"],
    ["RPC_URL", "https://user:secret@example.com"],
    ["EXPLORER_URL", "https://example.com/path"],
    ["FACTORY", `0x${"0".repeat(40)}`],
    ["FACTORY", "0x123"],
    ["PAYMENT_TOKEN", ""],
    ["TOKEN_IMPLEMENTATION", ""],
    ["NATIVE_DECIMALS", "8"],
  ]) {
    const config = parseTestnetNetworkConfiguration("assetchain", {
      ...fixture,
      [`NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_${key}`]: value,
    });
    assert.ok(config.configurationError, key);
  }
});

test("both networks keep legacy recovery and select the verified protected profile for new launches", () => {
  for (const chain of ["assetchain", "bnb"]) {
    const profile = requireTestnetFactoryProfile(chain);
    const deployment = TESTNET_PROTECTED_DEPLOYMENTS[chain];
    const otherChain = chain === "assetchain" ? "bnb" : "assetchain";
    const protectedProfile = requireTestnetCreationProfile(chain);
    assert.equal(profile, requireTestnetNetwork(chain));
    assert.equal(profile.profileId, "legacy-v0.0.9");
    assert.equal(profile.contractVersion, LEGACY_TESTNET_CONTRACT_VERSION);
    assert.equal(profile.status, "active");
    assert.equal(protectedProfile.profileId, "protected-v1");
    assert.equal(protectedProfile.contractVersion, undefined);
    assert.equal(protectedProfile.factory, deployment.factory);
    assert.equal(protectedProfile.implementation, deployment.implementation);
    assert.equal(protectedProfile.chainId, profile.chainId);
    assert.equal(protectedProfile.payment, profile.payment.toLowerCase());
    assert.deepEqual(testnetFactoryProfiles(chain), [
      profile,
      protectedProfile,
    ]);
    assert.equal(
      supportsProtectedTestnetCurve(chain, deployment.factory),
      true,
    );
    assert.equal(supportsProtectedTestnetCurve(chain, profile.factory), false);
    assert.equal(supportsProtectedTestnetCurve(chain), false);
    assert.equal(
      requireTestnetFactoryProfile(chain, profile.factory.toLowerCase()),
      profile,
    );
    assert.deepEqual(
      requireTestnetFactoryProfile(chain, deployment.factory.toLowerCase()),
      protectedProfile,
    );
    assert.throws(
      () =>
        requireTestnetFactoryProfile(
          chain,
          TESTNET_PROTECTED_DEPLOYMENTS[otherChain].factory,
        ),
      TestnetFactoryProfileMismatchError,
    );
  }
});

test("protected factories and exchange implementations cannot be used as legacy configuration", () => {
  for (const [chain, prefix] of [
    ["assetchain", "ASSET"],
    ["bnb", "BSC"],
  ]) {
    const candidate = TESTNET_PROTECTED_DEPLOYMENTS[chain];
    for (const [key, value] of [
      ["FACTORY", candidate.factory.toLowerCase()],
      [
        "EXCHANGE_IMPLEMENTATION",
        `0x${candidate.implementation.slice(2).toUpperCase()}`,
      ],
    ]) {
      const config = parseTestnetNetworkConfiguration(chain, {
        ...fixture,
        [`NEXT_PUBLIC_MOONPIE_${prefix}_TESTNET_${key}`]: value,
      });
      assert.ok(config.configurationError, `${chain} ${key}`);
    }
  }
});

function isolated(script, changes = {}, publicFixture = false) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        !key.startsWith("NEXT_PUBLIC_MOONPIE_") &&
        key !== "MOONPIE_TESTNET_API_ORIGIN" &&
        key !== "MOONPIE_TESTNET_INDEXER_ORIGIN" &&
        key !== "NETLIFY",
    ),
  );
  if (publicFixture)
    for (const [key, value] of Object.entries(fixture))
      if (key.startsWith("NEXT_PUBLIC_MOONPIE_")) env[key] = value;
  const result = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", script],
    {
      cwd: new URL("..", import.meta.url),
      env: { ...env, ...changes },
      encoding: "utf8",
    },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

test("missing or mismatched protected settings leave legacy markets usable", () => {
  isolated(
    `
    import assert from 'node:assert/strict';
    import {
      requireTestnetCreationProfile, requireTestnetFactoryProfile,
      testnetFactoryProfiles, TESTNET_PROTECTED_DEPLOYMENTS
    } from './lib/testnet/config.ts';
    for (const chain of ['assetchain', 'bnb']) {
      assert.equal(testnetFactoryProfiles(chain).length, 1);
      assert.equal(requireTestnetFactoryProfile(chain).profileId, 'legacy-v0.0.9');
      assert.throws(() => requireTestnetCreationProfile(chain), /not configured/);
      assert.throws(() => requireTestnetFactoryProfile(chain, TESTNET_PROTECTED_DEPLOYMENTS[chain].factory), /original testnet factory/);
    }
  `,
    {
      NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_PROTECTED_FACTORY: "",
      NEXT_PUBLIC_MOONPIE_BSC_TESTNET_PROTECTED_TOKEN_IMPLEMENTATION:
        TESTNET_PROTECTED_DEPLOYMENTS.assetchain.tokenImplementation,
    },
    true,
  );
});

test("a genuinely cleaned process keeps Demo importable and fails real reads/connect before any network request", () => {
  isolated(`
    import assert from 'node:assert/strict';
    import {parseExecutionMode,canExecuteContext,TESTNET_FACTORY} from './lib/execution-context.ts';
    import {readTestnetMarketPage} from './lib/testnet/market-api.ts';
    import {knownTestnetAssets,readKnownTestnetAssets} from './lib/testnet/wallet-assets.ts';
    import {launchpadRpc} from './lib/testnet/launchpad-rpc.ts';
    import {connectSelectedWallet,testnetWalletNetwork} from './lib/wallet/network.ts';
    assert.equal(parseExecutionMode(undefined),'testnet');
    assert.equal(typeof TESTNET_FACTORY,'string');
    assert.equal(canExecuteContext({mode:'mainnet'}),false);
    assert.equal(Array.isArray(knownTestnetAssets(42421)),true);
    assert.equal(Array.isArray(knownTestnetAssets(97)),true);
    let calls=0;
    const fetcher=async()=>{++calls;throw Error('unexpected request');};
    await assert.rejects(readTestnetMarketPage('assetchain',1,undefined,fetcher),/not configured/);
    await assert.rejects(readKnownTestnetAssets('0x${"1".repeat(40)}',42421,{fetcher}),/configuration/);
    await assert.rejects(launchpadRpc('eth_chainId',[],{fetcher}),/configuration/);
    await assert.rejects(connectSelectedWallet({provider:{request:fetcher},network:testnetWalletNetwork('assetchain')}),/configuration/);
    assert.equal(calls,0);
  `);
});

test("missing/invalid private API origin has no mainnet, public or request-host fallback", () => {
  const script = `
    import assert from 'node:assert/strict';
    import {requireTestnetApiOrigin} from './lib/testnet/config.ts';
    assert.throws(()=>requireTestnetApiOrigin(),/not configured/);
  `;
  for (const value of [
    undefined,
    "http://localhost:3001",
    "https://example.com/api",
    "https://user:secret@example.com",
  ])
    isolated(
      script,
      value === undefined ? {} : { MOONPIE_TESTNET_API_ORIGIN: value },
      true,
    );
});

test("browser imports cannot access the private origin even when the server env contains it", () => {
  isolated(
    `
    import assert from 'node:assert/strict';
    globalThis.window={};
    const config=await import('./lib/testnet/config.ts');
    assert.equal(config.TESTNET_API_ORIGIN,'');
    assert.throws(()=>config.requireTestnetApiOrigin(),/not configured/);
  `,
    { MOONPIE_TESTNET_API_ORIGIN: fixture.MOONPIE_TESTNET_API_ORIGIN },
    true,
  );
});

test("the private Testnet API accepts only exact loopback HTTP outside Netlify", () => {
  const script = `
    import assert from 'node:assert/strict';
    import {requireTestnetApiOrigin} from './lib/testnet/config.ts';
    if (process.env.NETLIFY) {
      assert.throws(requireTestnetApiOrigin, /not configured/);
    } else {
      assert.equal(requireTestnetApiOrigin(), 'http://127.0.0.1:3335');
    }
  `;
  for (const netlify of ["", "true"]) {
    isolated(script, {
      MOONPIE_TESTNET_API_ORIGIN: "http://127.0.0.1:3335/",
      NETLIFY: netlify,
    });
  }
});

test("indexer origin is server-only and HTTP is limited to local loopback", () => {
  const script = `
    import assert from 'node:assert/strict';
    import {requireTestnetApiOrigin,requireTestnetIndexerOrigin} from './lib/testnet/config.ts';
    assert.equal(requireTestnetApiOrigin(),'https://api.fixture.example');
    if (process.env.EXPECTED_INDEXER_ORIGIN) {
      assert.equal(requireTestnetIndexerOrigin(),process.env.EXPECTED_INDEXER_ORIGIN);
    } else {
      assert.throws(requireTestnetIndexerOrigin,/not configured/);
    }
    globalThis.window={};
    assert.throws(requireTestnetIndexerOrigin,/not configured/);
  `;
  for (const [origin, expected, netlify] of [
    ["", "https://api.fixture.example", ""],
    ["http://127.0.0.1:3335/", "http://127.0.0.1:3335", ""],
    ["https://index.fixture.example", "https://index.fixture.example", "true"],
    ["http://127.0.0.1:3335", "", "true"],
    ["http://127.0.0.1:3335/api", "", ""],
    ["http://127.0.0.1:99999", "", ""],
    ["http://index.fixture.example:3335", "", ""],
  ]) {
    isolated(script, {
      MOONPIE_TESTNET_API_ORIGIN: "https://api.fixture.example",
      MOONPIE_TESTNET_INDEXER_ORIGIN: origin,
      EXPECTED_INDEXER_ORIGIN: expected,
      NETLIFY: netlify,
    });
  }
});

test("changing env metadata updates shared readers and wallet URLs without enabling Mainnet or Demo execution", () => {
  isolated(
    `
    import assert from 'node:assert/strict';
    import {TESTNET_FACTORY,parseExecutionContext} from './lib/execution-context.ts';
    import {LAUNCHPAD_TESTNET} from './lib/testnet/launchpad-rpc.ts';
    import {TESTNET_MARKETS} from './lib/testnet/market-api.ts';
    import {launchpadActionGate,assetTestnetTransactionUrl} from './lib/testnet/launchpad-execution.ts';
    import {testnetWalletNetwork} from './lib/wallet/network.ts';
    const factory='0x${"1".repeat(40)}';
    assert.equal(TESTNET_FACTORY,factory);
    assert.equal(LAUNCHPAD_TESTNET.factory,factory);
    assert.equal(TESTNET_MARKETS.assetchain.factory,factory);
    assert.equal(LAUNCHPAD_TESTNET.rpcUrl,'https://rpc.fixture.example');
    assert.equal(testnetWalletNetwork('assetchain').rpcUrls[0],'https://rpc.fixture.example');
    assert.equal(assetTestnetTransactionUrl('0x${"a".repeat(64)}'),'https://scan.fixture.example/tx/0x${"a".repeat(64)}');
    for(const mode of ['demo','testnet','mainnet']) assert.equal(launchpadActionGate('create',mode).allowed,mode==='testnet');
    assert.equal(parseExecutionContext({mode:'mainnet'}),undefined);
  `,
    {
      NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_FACTORY: `0x${"1".repeat(40)}`,
      NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_RPC_URL: "https://rpc.fixture.example",
      NEXT_PUBLIC_MOONPIE_ASSET_TESTNET_EXPLORER_URL:
        "https://scan.fixture.example",
    },
    true,
  );
});
