import React, { useEffect } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { OnboardingScaffold } from './OnboardingScaffold';
import type { OnboardingStackParamList } from '../../navigation/types';

export default function Onboarding_1Screen() {
  const nav = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  useEffect(() => {
    const t = setTimeout(() => nav.navigate('Onboarding_2'), 1500);
    return () => clearTimeout(t);
  }, [nav]);
  return (
    <OnboardingScaffold
      title="Setting up encryption"
      body="Generating your keys..."
      primaryLabel="Continue"
      onPrimary={() => nav.navigate('Onboarding_2')}
    />
  );
}
