import assert from "node:assert/strict";
import { test } from "node:test";
import { tokenWalletMatches } from "../features/token/token-wallet-search-state.ts";

test("wallet search matches address, trader name and system role case insensitively", () => {
  const address = "0x123456789012345678901234567890123456789abc";
  assert.ok(tokenWalletMatches("  MOONWoj  ", address, "MoonWoj45"));
  assert.ok(tokenWalletMatches("0X1234", address, "MoonWoj45"));
  assert.ok(tokenWalletMatches("9abc", address, "MoonWoj45"));
  assert.ok(tokenWalletMatches("0x1234…9abc", address, "MoonWoj45"));
  assert.ok(
    tokenWalletMatches("bonding curve", address, "MoonWoj45", "Bonding curve"),
  );
  assert.ok(tokenWalletMatches("moonwoj 9abc", address, "MoonWoj45"));
  assert.ok(!tokenWalletMatches("MoonWoj unrelated", address, "MoonWoj45"));
  assert.ok(tokenWalletMatches("", undefined, ""));
  assert.ok(!tokenWalletMatches("1234", undefined, ""));
});
