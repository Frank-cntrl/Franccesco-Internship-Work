import { NativeModules } from 'react-native';

const { CryptoCore } = NativeModules as {
  CryptoCore: {
    saveMnemonicToKeychain(mnemonic: string): Promise<{ saved: boolean }>;
  };
};

/**
 * Save the recovery mnemonic to iCloud Keychain (synchronizable generic
 * password). The app never reads this back — it exists so the user can
 * find it via Settings or another device on the same iCloud account.
 *
 * Returns true on success, false on any failure (so callers can fall back
 * to manual save flows without throwing).
 */
export async function saveMnemonicToKeychain(mnemonic: string): Promise<boolean> {
  try {
    const { saved } = await CryptoCore.saveMnemonicToKeychain(mnemonic);
    return saved;
  } catch {
    return false;
  }
}
