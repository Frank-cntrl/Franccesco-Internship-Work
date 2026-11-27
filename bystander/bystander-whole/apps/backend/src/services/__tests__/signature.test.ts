/**
 * Signature Verification Service Tests
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { base64Decode, isValidBase64, verifyEd25519Signature, verifyP256Signature, verifySignature } from '../signature';
import { generateP256Keypair, generateEd25519Keypair, signP256Hash } from '../../routes/__tests__/test-helpers';

// Helper: base64-encode a Uint8Array
function base64Encode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

describe('Signature Service', () => {
  describe('isValidBase64', () => {
    it('should accept valid standard Base64', () => {
      expect(isValidBase64('SGVsbG8gV29ybGQ=')).toBe(true);
      expect(isValidBase64('YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXo=')).toBe(true);
    });

    it('should accept valid URL-safe Base64', () => {
      expect(isValidBase64('SGVsbG8gV29ybGQ')).toBe(true);
      expect(isValidBase64('YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXo')).toBe(true);
      expect(isValidBase64('a-b_c')).toBe(true); // URL-safe chars
    });

    it('should reject invalid Base64', () => {
      expect(isValidBase64('')).toBe(false);
      expect(isValidBase64('Hello World')).toBe(false); // spaces
      expect(isValidBase64('Hello@World')).toBe(false); // invalid char
      expect(isValidBase64('Hello#World')).toBe(false); // invalid char
    });
  });

  describe('verifyEd25519Signature', () => {
    it('should verify a valid Ed25519 signature', async () => {
      const keypair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);
      const publicKeyRaw = await crypto.subtle.exportKey('raw', keypair.publicKey);
      const publicKeyBase64 = base64Encode(new Uint8Array(publicKeyRaw));

      const hashBytes = new Uint8Array(32);
      crypto.getRandomValues(hashBytes);
      const hashBase64 = base64Encode(hashBytes);

      const sigBuffer = await crypto.subtle.sign('Ed25519', keypair.privateKey, hashBytes);
      const sigBase64 = base64Encode(new Uint8Array(sigBuffer));

      const result = await verifyEd25519Signature(hashBase64, sigBase64, publicKeyBase64);
      expect(result).toBe(true);
    });

    it('should reject signature with wrong hash length', async () => {
      const shortHash = 'AAAAAAAAAAAAAAAAAAAAAA==';
      const validSignature = 'A'.repeat(88);
      const validPublicKey = 'B'.repeat(44);

      const result = await verifyEd25519Signature(shortHash, validSignature, validPublicKey);
      expect(result).toBe(false);
    });

    it('should reject signature with wrong signature length', async () => {
      const validHash = 'A'.repeat(44);
      const shortSignature = 'AAAA';
      const validPublicKey = 'B'.repeat(44);

      const result = await verifyEd25519Signature(validHash, shortSignature, validPublicKey);
      expect(result).toBe(false);
    });

    it('should reject signature with wrong public key length', async () => {
      const validHash = 'A'.repeat(44);
      const validSignature = 'C'.repeat(88);
      const shortPublicKey = 'AAAA';

      const result = await verifyEd25519Signature(validHash, validSignature, shortPublicKey);
      expect(result).toBe(false);
    });

    it('should handle malformed Base64 gracefully', async () => {
      const malformedHash = '!!!invalid!!!';
      const validSignature = 'C'.repeat(88);
      const validPublicKey = 'B'.repeat(44);

      const result = await verifyEd25519Signature(malformedHash, validSignature, validPublicKey);
      expect(result).toBe(false);
    });

    it('should reject random invalid signature', async () => {
      const hash = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
      const signature = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
      const publicKey = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

      const result = await verifyEd25519Signature(hash, signature, publicKey);
      expect(result).toBe(false);
    });

    describe('silent failure — no console.error on error paths', () => {
      let consoleErrorSpy: ReturnType<typeof vi.spyOn>;

      beforeEach(() => {
        consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
      });

      afterEach(() => {
        consoleErrorSpy.mockRestore();
      });

      it('should not call console.error on invalid hash length', async () => {
        const shortHash = 'AAAAAAAAAAAAAAAAAAAAAA==';
        const validSignature = 'A'.repeat(88);
        const validPublicKey = 'B'.repeat(44);

        const result = await verifyEd25519Signature(shortHash, validSignature, validPublicKey);
        expect(result).toBe(false);
        expect(consoleErrorSpy).not.toHaveBeenCalled();
      });

      it('should not call console.error on invalid signature length', async () => {
        const validHash = 'A'.repeat(44);
        const shortSignature = 'AAAA';
        const validPublicKey = 'B'.repeat(44);

        const result = await verifyEd25519Signature(validHash, shortSignature, validPublicKey);
        expect(result).toBe(false);
        expect(consoleErrorSpy).not.toHaveBeenCalled();
      });

      it('should not call console.error on invalid public key length', async () => {
        const validHash = 'A'.repeat(44);
        const validSignature = 'C'.repeat(88);
        const shortPublicKey = 'AAAA';

        const result = await verifyEd25519Signature(validHash, validSignature, shortPublicKey);
        expect(result).toBe(false);
        expect(consoleErrorSpy).not.toHaveBeenCalled();
      });

      it('should not call console.error on malformed Base64', async () => {
        const malformedHash = '!!!invalid!!!';
        const validSignature = 'C'.repeat(88);
        const validPublicKey = 'B'.repeat(44);

        const result = await verifyEd25519Signature(malformedHash, validSignature, validPublicKey);
        expect(result).toBe(false);
        expect(consoleErrorSpy).not.toHaveBeenCalled();
      });

      it('should not call console.error on crypto verification failure', async () => {
        const hash = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';
        const signature = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
        const publicKey = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=';

        const result = await verifyEd25519Signature(hash, signature, publicKey);
        expect(result).toBe(false);
        expect(consoleErrorSpy).not.toHaveBeenCalled();
      });
    });
  });

  describe('verifyP256Signature', () => {
    it('should verify a valid P-256 signature', async () => {
      const { publicKeyBase64, keypair } = await generateP256Keypair();

      // Create a 32-byte hash
      const hashBytes = new Uint8Array(32);
      crypto.getRandomValues(hashBytes);
      const hashBase64 = base64Encode(hashBytes);

      const signatureBase64 = await signP256Hash(keypair.privateKey, hashBytes);

      const result = await verifyP256Signature(hashBase64, signatureBase64, publicKeyBase64);
      expect(result).toBe(true);
    });

    it('should reject signature from different P-256 key', async () => {
      const { publicKeyBase64 } = await generateP256Keypair();
      const { keypair: otherKeypair } = await generateP256Keypair();

      const hashBytes = new Uint8Array(32);
      crypto.getRandomValues(hashBytes);
      const hashBase64 = base64Encode(hashBytes);

      const signatureBase64 = await signP256Hash(otherKeypair.privateKey, hashBytes);

      const result = await verifyP256Signature(hashBase64, signatureBase64, publicKeyBase64);
      expect(result).toBe(false);
    });

    it('should reject corrupted signature bytes', async () => {
      const { publicKeyBase64, keypair } = await generateP256Keypair();

      const hashBytes = new Uint8Array(32);
      crypto.getRandomValues(hashBytes);
      const hashBase64 = base64Encode(hashBytes);

      const signatureBase64 = await signP256Hash(keypair.privateKey, hashBytes);
      // Corrupt the signature
      const sigBytes = base64Decode(signatureBase64);
      sigBytes[0] ^= 0xff;
      const corruptedSig = base64Encode(sigBytes);

      const result = await verifyP256Signature(hashBase64, corruptedSig, publicKeyBase64);
      expect(result).toBe(false);
    });

    it('should reject wrong hash length', async () => {
      const shortHash = 'AAAAAAAAAAAAAAAAAAAAAA=='; // 16 bytes
      const validSig = base64Encode(new Uint8Array(64));
      const validPubKey = base64Encode(new Uint8Array(65));

      const result = await verifyP256Signature(shortHash, validSig, validPubKey);
      expect(result).toBe(false);
    });

    it('should reject wrong signature length', async () => {
      const validHash = base64Encode(new Uint8Array(32));
      const shortSig = base64Encode(new Uint8Array(32)); // 32 instead of 64
      const validPubKey = base64Encode(new Uint8Array(65));

      const result = await verifyP256Signature(validHash, shortSig, validPubKey);
      expect(result).toBe(false);
    });

    it('should reject wrong public key length', async () => {
      const validHash = base64Encode(new Uint8Array(32));
      const validSig = base64Encode(new Uint8Array(64));
      const shortPubKey = base64Encode(new Uint8Array(32)); // 32 instead of 65

      const result = await verifyP256Signature(validHash, validSig, shortPubKey);
      expect(result).toBe(false);
    });
  });

  describe('verifySignature (dispatcher)', () => {
    it('should delegate to Ed25519 for 32-byte key', async () => {
      // Use a 32-byte public key — dispatcher should call verifyEd25519Signature
      // which will fail (not a valid Ed25519 key), but proves delegation
      const hash = base64Encode(new Uint8Array(32));
      const sig = base64Encode(new Uint8Array(64));
      const ed25519Key = base64Encode(new Uint8Array(32));

      // Should not throw — should return false (invalid key data)
      const result = await verifySignature(hash, sig, ed25519Key);
      expect(result).toBe(false);
    });

    it('should delegate to Ed25519 for 32-byte key and verify correctly', async () => {
      const { publicKeyBase64, keypair } = await generateEd25519Keypair();

      const hashBytes = new Uint8Array(32);
      crypto.getRandomValues(hashBytes);
      const hashBase64 = base64Encode(hashBytes);

      const sigBuffer = await crypto.subtle.sign('Ed25519', keypair.privateKey, hashBytes);
      const sigBase64 = base64Encode(new Uint8Array(sigBuffer));

      // Dispatcher should detect 32-byte key → Ed25519
      const result = await verifySignature(hashBase64, sigBase64, publicKeyBase64);
      expect(result).toBe(true);
    });

    it('should delegate to P-256 for 65-byte key and verify correctly', async () => {
      const { publicKeyBase64, keypair } = await generateP256Keypair();

      const hashBytes = new Uint8Array(32);
      crypto.getRandomValues(hashBytes);
      const hashBase64 = base64Encode(hashBytes);

      const signatureBase64 = await signP256Hash(keypair.privateKey, hashBytes);

      // Dispatcher should detect 65-byte key → P-256
      const result = await verifySignature(hashBase64, signatureBase64, publicKeyBase64);
      expect(result).toBe(true);
    });

    it('should reject unknown key length', async () => {
      const hash = base64Encode(new Uint8Array(32));
      const sig = base64Encode(new Uint8Array(64));
      const badKey = base64Encode(new Uint8Array(48)); // Not 32 or 65

      const result = await verifySignature(hash, sig, badKey);
      expect(result).toBe(false);
    });
  });

  describe('base64Decode', () => {
    it('should decode standard Base64', () => {
      const result = base64Decode('AQID');
      expect(result).toEqual(new Uint8Array([1, 2, 3]));
    });

    it('should handle URL-safe Base64', () => {
      // URL-safe: - → +, _ → /
      const standard = base64Encode(new Uint8Array([251, 239]));
      const urlSafe = standard.replace(/\+/g, '-').replace(/\//g, '_');
      const result = base64Decode(urlSafe);
      expect(result).toEqual(new Uint8Array([251, 239]));
    });
  });
});
