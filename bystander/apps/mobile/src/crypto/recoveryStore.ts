import AsyncStorage from '@react-native-async-storage/async-storage';

const PUB_KEY = 'recovery.pub';
const ONBOARDED_KEY = 'recovery.onboarded';

let listeners: Array<() => void> = [];

function notify() {
  for (const cb of listeners) cb();
}

/**
 * Subscribe to recovery-state mutations (markRecoveryOnboarded / clearRecoveryState).
 * Used by RootNavigator so it can re-evaluate which stack to mount when
 * recovery onboarding completes mid-session.
 */
export function onRecoveryStateChange(cb: () => void): () => void {
  listeners.push(cb);
  return () => {
    listeners = listeners.filter((l) => l !== cb);
  };
}

export async function getRecoveryPub(): Promise<string | null> {
  return AsyncStorage.getItem(PUB_KEY);
}

export async function setRecoveryPub(pubHex: string): Promise<void> {
  await AsyncStorage.setItem(PUB_KEY, pubHex);
  notify();
}

export async function hasOnboardedRecovery(): Promise<boolean> {
  const v = await AsyncStorage.getItem(ONBOARDED_KEY);
  return v === '1';
}

export async function markRecoveryOnboarded(): Promise<void> {
  await AsyncStorage.setItem(ONBOARDED_KEY, '1');
  notify();
}

export async function clearRecoveryState(): Promise<void> {
  await AsyncStorage.multiRemove([PUB_KEY, ONBOARDED_KEY]);
  notify();
}
