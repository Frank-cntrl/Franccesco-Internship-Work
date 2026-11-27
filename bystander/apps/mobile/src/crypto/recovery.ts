import {
  generateMnemonic,
  mnemonicToSeedSync,
  validateMnemonic,
} from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english';
import { secp256r1 } from '@noble/curves/p256';
import { bytesToHex, hexToBytes } from '@noble/curves/abstract/utils';

/**
 * Generate a fresh 12-word BIP39 mnemonic and the P-256 public key derived
 * from it. The caller is responsible for showing `mnemonic` to the user once
 * and persisting only `pubHex` afterwards.
 */
export function generateRecoveryMnemonic(): { mnemonic: string; pubHex: string } {
  const mnemonic = generateMnemonic(wordlist, 128);
  const { pubHex } = deriveRecoveryKeypair(mnemonic);
  return { mnemonic, pubHex };
}

/**
 * Deterministically derive the recovery P-256 keypair from a 12-word BIP39
 * mnemonic. Throws if the mnemonic is invalid (bad checksum, unknown words,
 * or wrong length).
 */
export function deriveRecoveryKeypair(mnemonic: string): {
  privHex: string;
  pubHex: string;
} {
  const trimmed = mnemonic.trim().replace(/\s+/g, ' ');
  if (!validateMnemonic(trimmed, wordlist)) {
    throw new Error('Invalid recovery mnemonic');
  }
  const seed = mnemonicToSeedSync(trimmed);
  const seedBigInt = bytesToBigInt(seed.slice(0, 32));
  const n = secp256r1.CURVE.n;
  let priv = seedBigInt % n;
  if (priv === 0n) priv = 1n;
  const privBytes = bigIntToBytes(priv, 32);
  const privHex = bytesToHex(privBytes);
  const pubBytes = secp256r1.getPublicKey(privBytes, false);
  const pubHex = bytesToHex(pubBytes);
  return { privHex, pubHex };
}

/**
 * True if the string is a syntactically and checksum-valid BIP39 12-word
 * mnemonic from the English wordlist. Whitespace-tolerant.
 */
export function isValidMnemonic(s: string): boolean {
  const trimmed = s.trim().replace(/\s+/g, ' ');
  if (trimmed.split(' ').length !== 12) return false;
  return validateMnemonic(trimmed, wordlist);
}

function bytesToBigInt(b: Uint8Array): bigint {
  let n = 0n;
  for (const v of b) n = (n << 8n) | BigInt(v);
  return n;
}

function bigIntToBytes(n: bigint, length: number): Uint8Array {
  const out = new Uint8Array(length);
  let v = n;
  for (let i = length - 1; i >= 0; i--) {
    out[i] = Number(v & 0xffn);
    v >>= 8n;
  }
  return out;
}

export { hexToBytes };
