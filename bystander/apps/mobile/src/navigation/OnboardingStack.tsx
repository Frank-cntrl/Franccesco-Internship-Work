import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { OnboardingStackParamList } from './types';

import Onboarding_0Screen  from '../screens/onboarding/Onboarding_0Screen';
import Onboarding_1Screen  from '../screens/onboarding/Onboarding_1Screen';
import Onboarding_2Screen  from '../screens/onboarding/Onboarding_2Screen';
import Onboarding_3Screen  from '../screens/onboarding/Onboarding_3Screen';
import Onboarding_4Screen  from '../screens/onboarding/Onboarding_4Screen';
import Onboarding_5Screen  from '../screens/onboarding/Onboarding_5Screen';
import Onboarding_6Screen  from '../screens/onboarding/Onboarding_6Screen';
import Onboarding_7Screen  from '../screens/onboarding/Onboarding_7Screen';
import Onboarding_8Screen  from '../screens/onboarding/Onboarding_8Screen';
import Onboarding_9Screen  from '../screens/onboarding/Onboarding_9Screen';
import Onboarding_10Screen from '../screens/onboarding/Onboarding_10Screen';
import Onboarding_11Screen from '../screens/onboarding/Onboarding_11Screen';

const Stack = createNativeStackNavigator<OnboardingStackParamList>();

export function OnboardingStack() {
  return (
    // initialRouteName="Onboarding_1" skips the email/password mock screen
    // (Onboarding_0). The screen is still registered so the dev picker can
    // jump to it for design reference, but real users start at the Generate
    // step.
    <Stack.Navigator initialRouteName="Onboarding_1" screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Onboarding_0"  component={Onboarding_0Screen}  />
      <Stack.Screen name="Onboarding_1"  component={Onboarding_1Screen}  />
      <Stack.Screen name="Onboarding_2"  component={Onboarding_2Screen}  />
      <Stack.Screen name="Onboarding_3"  component={Onboarding_3Screen}  />
      <Stack.Screen name="Onboarding_4"  component={Onboarding_4Screen}  />
      <Stack.Screen name="Onboarding_5"  component={Onboarding_5Screen}  />
      <Stack.Screen name="Onboarding_6"  component={Onboarding_6Screen}  />
      <Stack.Screen name="Onboarding_7"  component={Onboarding_7Screen}  />
      <Stack.Screen name="Onboarding_8"  component={Onboarding_8Screen}  />
      <Stack.Screen name="Onboarding_9"  component={Onboarding_9Screen}  />
      <Stack.Screen name="Onboarding_10" component={Onboarding_10Screen} />
      <Stack.Screen name="Onboarding_11" component={Onboarding_11Screen} />
    </Stack.Navigator>
  );
}
