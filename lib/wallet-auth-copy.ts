/** Ownership-proof messaging is separate from connection and token-spending approval. */
export const WALLET_AUTH_COPY = Object.freeze({
  action: "Verify wallet",
  pending: "Confirm in wallet",
  verifying: "Verifying wallet",
  prompt:
    "Sign a message in your wallet to verify ownership. This does not approve token spending or send a transaction.",
  declined: "Wallet verification declined",
  cancelled: "Wallet verification cancelled",
  failed: "Could not verify wallet",
});
