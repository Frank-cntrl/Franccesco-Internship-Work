import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'contacts.v1';

export type Contact = {
  label: string;            // user-chosen display name
  pubkeyHex: string;        // 130 lowercase hex chars
  addedAt: string;          // ISO timestamp
};

function normalizePubkey(s: string): string {
  return s.trim().toLowerCase();
}

export function isValidPubkey(s: string): boolean {
  const p = normalizePubkey(s);
  return /^04[0-9a-f]{128}$/.test(p);
}

export async function listContacts(): Promise<Contact[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Contact[]) : [];
  } catch {
    return [];
  }
}

export async function addContact(input: { label: string; pubkeyHex: string }): Promise<Contact> {
  const pubkey = normalizePubkey(input.pubkeyHex);
  if (!isValidPubkey(pubkey)) {
    throw new Error('invalid pubkey: expected 130 hex chars starting with 04');
  }
  const label = input.label.trim();
  if (!label) throw new Error('label is required');

  const contacts = await listContacts();
  const existing = contacts.findIndex((c) => c.pubkeyHex === pubkey);
  const entry: Contact = {
    label,
    pubkeyHex: pubkey,
    addedAt: new Date().toISOString(),
  };
  if (existing >= 0) {
    contacts[existing] = entry; // update label
  } else {
    contacts.push(entry);
  }
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(contacts));
  return entry;
}

export async function removeContact(pubkeyHex: string): Promise<void> {
  const pubkey = normalizePubkey(pubkeyHex);
  const contacts = await listContacts();
  const next = contacts.filter((c) => c.pubkeyHex !== pubkey);
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

export async function clearContacts(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEY);
}
