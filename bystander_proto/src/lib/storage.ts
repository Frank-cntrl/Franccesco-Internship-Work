import { Preferences } from "@capacitor/preferences";

const KEY_PREFIX = "contact_key_";

export const KeyStore = {
  async saveContactKey(contactId: string, base64Key: string): Promise<void> {
    await Preferences.set({ key: `${KEY_PREFIX}${contactId}`, value: base64Key });
  },

  async getContactKey(contactId: string): Promise<string | null> {
    const { value } = await Preferences.get({ key: `${KEY_PREFIX}${contactId}` });
    return value;
  },

  async deleteContactKey(contactId: string): Promise<void> {
    await Preferences.remove({ key: `${KEY_PREFIX}${contactId}` });
  },

  async clearAll(): Promise<void> {
    await Preferences.clear();
  },

  async getAllContactIds(): Promise<string[]> {
    const { keys } = await Preferences.keys();
    return keys
      .filter((k) => k.startsWith(KEY_PREFIX))
      .map((k) => k.slice(KEY_PREFIX.length));
  },
};
