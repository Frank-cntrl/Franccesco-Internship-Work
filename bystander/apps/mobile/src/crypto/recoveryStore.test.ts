jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  getRecoveryPub,
  setRecoveryPub,
  hasOnboardedRecovery,
  markRecoveryOnboarded,
  clearRecoveryState,
} from './recoveryStore';

beforeEach(async () => {
  await AsyncStorage.clear();
});

test('getRecoveryPub returns null when nothing is stored', async () => {
  expect(await getRecoveryPub()).toBeNull();
});

test('setRecoveryPub then getRecoveryPub round-trips', async () => {
  await setRecoveryPub('04ab12');
  expect(await getRecoveryPub()).toBe('04ab12');
});

test('hasOnboardedRecovery is false initially, true after marking', async () => {
  expect(await hasOnboardedRecovery()).toBe(false);
  await markRecoveryOnboarded();
  expect(await hasOnboardedRecovery()).toBe(true);
});

test('clearRecoveryState wipes both keys', async () => {
  await setRecoveryPub('04ab');
  await markRecoveryOnboarded();
  await clearRecoveryState();
  expect(await getRecoveryPub()).toBeNull();
  expect(await hasOnboardedRecovery()).toBe(false);
});
