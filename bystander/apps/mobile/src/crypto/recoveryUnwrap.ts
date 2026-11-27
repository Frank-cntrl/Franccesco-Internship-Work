import { NativeModules } from 'react-native';

const { CryptoCore } = NativeModules as {
  CryptoCore: {
    unwrapKeyWithRawPriv(
      privHex: string,
      peerPubHex: string,
      wrapNonceB64: string,
      wrappedKeyB64: string,
    ): Promise<{ keyB64: string }>;
  };
};

/**
 * Unwrap a recipient's wrapped content key using a raw P-256 private key
 * (typically derived from a BIP39 recovery mnemonic). Returns the unwrapped
 * 32-byte content key K as base64.
 */
export async function unwrapKeyWithRawPriv(args: {
  privHex: string;
  peerPubHex: string;
  wrapNonceB64: string;
  wrappedKeyB64: string;
}): Promise<{ keyB64: string }> {
  return CryptoCore.unwrapKeyWithRawPriv(
    args.privHex,
    args.peerPubHex,
    args.wrapNonceB64,
    args.wrappedKeyB64,
  );
}
