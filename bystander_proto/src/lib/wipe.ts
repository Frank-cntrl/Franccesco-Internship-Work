import { KeyStore } from "./storage";

export interface WipeResult {
  wiped: boolean;
  keysCleared: boolean;
  timestamp: number;
}

export async function executePanicWipe(): Promise<WipeResult> {
  let keysCleared = false;

  try {
    await KeyStore.clearAll();
    keysCleared = true;
  } catch {
    // Best effort — continue even if storage clear fails
  }

  return {
    wiped: true,
    keysCleared,
    timestamp: Date.now(),
  };
}
