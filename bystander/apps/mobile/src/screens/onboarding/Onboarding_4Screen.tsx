import React from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { OnboardingScaffold } from './OnboardingScaffold';
import type { OnboardingStackParamList } from '../../navigation/types';

export default function Onboarding_4Screen() {
  const nav = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  return (
    <OnboardingScaffold
      eyebrow="Witness"
      title="You're ready to record"
      body="Tap the record button any time to capture what's happening. Videos stay encrypted on your device until they're shared."
      primaryLabel="Continue"
      onPrimary={() => nav.navigate('Onboarding_5')}
    />
  );
}
