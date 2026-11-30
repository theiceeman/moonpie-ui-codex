export type DemoWallet = "okx" | "metamask" | "brave";

/** Fictional preview identities only. No private keys or wallet ownership exists. */
export const DEMO_WALLET_ACCOUNTS = Object.freeze({
  okx: "0x7a91f04b2d68e3c950a6f13d8742ce095bb6d8a1",
  metamask: "0x3e5c82d1a690f74b2c08e936ad15b7f40962c8de",
  brave: "0xb46d90e237ac518f6d03b8e95a72c1f4086ed39a",
} satisfies Record<DemoWallet, string>);

export function isDemoWallet(value: unknown): value is DemoWallet {
  return value === "okx" || value === "metamask" || value === "brave";
}

export function isDemoWalletAccount(value: unknown): value is string {
  return (
    typeof value === "string" &&
    Object.values(DEMO_WALLET_ACCOUNTS).some(
      (account) => account === value.toLowerCase(),
    )
  );
}
