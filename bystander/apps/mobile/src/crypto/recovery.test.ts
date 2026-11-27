import {
  generateRecoveryMnemonic,
  deriveRecoveryKeypair,
  isValidMnemonic,
} from './recovery';

describe('recovery', () => {
  test('generateRecoveryMnemonic returns 12 valid words', () => {
    const { mnemonic, pubHex } = generateRecoveryMnemonic();
    expect(mnemonic.split(' ')).toHaveLength(12);
    expect(isValidMnemonic(mnemonic)).toBe(true);
    expect(pubHex).toMatch(/^04[0-9a-f]{128}$/);
  });

  test('deriveRecoveryKeypair is deterministic', () => {
    const a = deriveRecoveryKeypair(
      'legal winner thank year wave sausage worth useful legal winner thank yellow',
    );
    const b = deriveRecoveryKeypair(
      'legal winner thank year wave sausage worth useful legal winner thank yellow',
    );
    expect(a.privHex).toEqual(b.privHex);
    expect(a.pubHex).toEqual(b.pubHex);
  });

  test('deriveRecoveryKeypair produces valid P-256 uncompressed pubkey', () => {
    const { mnemonic } = generateRecoveryMnemonic();
    const { privHex, pubHex } = deriveRecoveryKeypair(mnemonic);
    expect(privHex).toMatch(/^[0-9a-f]{64}$/);
    expect(pubHex).toMatch(/^04[0-9a-f]{128}$/);
  });

  test('different mnemonics produce different keys', () => {
    const a = deriveRecoveryKeypair(
      'legal winner thank year wave sausage worth useful legal winner thank yellow',
    );
    const b = deriveRecoveryKeypair(
      'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about',
    );
    expect(a.privHex).not.toEqual(b.privHex);
  });

  test('isValidMnemonic accepts valid', () => {
    expect(
      isValidMnemonic(
        'legal winner thank year wave sausage worth useful legal winner thank yellow',
      ),
    ).toBe(true);
  });

  test('isValidMnemonic rejects bad checksum', () => {
    expect(
      isValidMnemonic(
        'legal winner thank year wave sausage worth useful legal winner thank zoo',
      ),
    ).toBe(false);
  });

  test('isValidMnemonic rejects unknown words', () => {
    expect(
      isValidMnemonic(
        'xyzxyz winner thank year wave sausage worth useful legal winner thank yellow',
      ),
    ).toBe(false);
  });

  test('isValidMnemonic rejects wrong length', () => {
    expect(isValidMnemonic('legal winner thank')).toBe(false);
  });

  test('deriveRecoveryKeypair throws on invalid mnemonic', () => {
    expect(() => deriveRecoveryKeypair('not a real mnemonic')).toThrow();
  });
});
