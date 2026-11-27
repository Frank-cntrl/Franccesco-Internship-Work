import React, { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { RootStackParamList } from './types';
import { OnboardingStack } from './OnboardingStack';
import { MainTabs } from './MainTabs';
import SecureEnclaveTestScreen from '../screens/dev/SecureEnclaveTestScreen';
import CryptoTestScreen from '../screens/dev/CryptoTestScreen';
import UploadTestScreen from '../screens/dev/UploadTestScreen';
import CameraTestScreen from '../screens/dev/CameraTestScreen';
import StreamingTestScreen from '../screens/dev/StreamingTestScreen';
import ContactsScreen from '../screens/dev/ContactsScreen';
import SharedVideosScreen from '../screens/dev/SharedVideosScreen';
import RecoveryWelcomeScreen from '../screens/recovery/RecoveryWelcomeScreen';
import ShowMnemonicScreen from '../screens/recovery/ShowMnemonicScreen';
import ConfirmMnemonicScreen from '../screens/recovery/ConfirmMnemonicScreen';
import RecoveryEnterScreen from '../screens/recovery/RecoveryEnterScreen';
import RecoveryVideosScreen from '../screens/recovery/RecoveryVideosScreen';
import AddContactScreen from '../screens/contacts/AddContactScreen';
import DemoWelcomeScreen from '../screens/demo/DemoWelcomeScreen';
import DemoContactsIntroScreen from '../screens/demo/DemoContactsIntroScreen';
import DemoMainTabs from '../screens/demo/DemoMainTabs';
import { clearRecoveryState } from '../crypto/recoveryStore';

const ONBOARDING_KEY = 'onboarding.completed';
const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const [ready, setReady] = useState(false);
  const [designOnboardingDone, setDesignOnboardingDone] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(ONBOARDING_KEY).then((onb) => {
      setDesignOnboardingDone(onb === '1');
      setReady(true);
    });
  }, []);

  if (!ready) return null;

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {designOnboardingDone ? (
        <Stack.Screen name="Main" component={MainTabs} />
      ) : (
        <Stack.Screen name="Onboarding" component={OnboardingStack} />
      )}
      <Stack.Screen name="SecureEnclaveTest" component={SecureEnclaveTestScreen} />
      <Stack.Screen name="CryptoTest" component={CryptoTestScreen} />
      <Stack.Screen name="UploadTest" component={UploadTestScreen} />
      <Stack.Screen name="CameraTest" component={CameraTestScreen} />
      <Stack.Screen name="StreamingTest" component={StreamingTestScreen} />
      <Stack.Screen name="Contacts" component={ContactsScreen} />
      <Stack.Screen name="SharedVideos" component={SharedVideosScreen} />
      <Stack.Screen name="RecoveryWelcome" component={RecoveryWelcomeScreen} />
      <Stack.Screen name="RecoveryShow" component={ShowMnemonicScreen} />
      <Stack.Screen name="RecoveryConfirm" component={ConfirmMnemonicScreen} />
      <Stack.Screen name="RecoveryEnter" component={RecoveryEnterScreen} />
      <Stack.Screen name="RecoveryVideos" component={RecoveryVideosScreen} />
      <Stack.Screen name="AddContact" component={AddContactScreen} />
      <Stack.Screen name="DemoWelcome" component={DemoWelcomeScreen} />
      <Stack.Screen name="DemoContactsIntro" component={DemoContactsIntroScreen} />
      <Stack.Screen name="DemoMain" component={DemoMainTabs} />
    </Stack.Navigator>
  );
}

export async function markOnboardingComplete() {
  await AsyncStorage.setItem(ONBOARDING_KEY, '1');
}

export async function resetOnboarding() {
  await AsyncStorage.removeItem(ONBOARDING_KEY);
}

export async function resetRecoveryOnboarding() {
  await clearRecoveryState();
}
