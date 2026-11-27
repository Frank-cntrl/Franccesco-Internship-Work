import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { OnboardingScaffold } from './OnboardingScaffold';
import type { OnboardingStackParamList } from '../../navigation/types';

export default function Onboarding_5Screen() {
  const nav = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  return (
    <OnboardingScaffold
      title="Trusted Contacts"
      primaryLabel="Add a contact"
      onPrimary={() => nav.navigate('Onboarding_6')}
    >
      <View style={styles.empty}>
        <View style={styles.icon} />
        <Text style={styles.emptyTitle}>No trusted contacts yet</Text>
        <Text style={styles.emptySub}>
          People you trust will automatically receive access to your videos
        </Text>
      </View>
    </OnboardingScaffold>
  );
}

const styles = StyleSheet.create({
  empty: {
    alignItems: 'center',
    marginTop: spacing[10],
    gap: spacing[2],
  },
  icon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.elevated,
    marginBottom: spacing[3],
  },
  emptyTitle: {
    color: colors.text1,
    fontFamily: fonts.body,
    fontSize: 15,
    fontWeight: '600',
  },
  emptySub: {
    color: colors.text3,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    paddingHorizontal: spacing[6],
  },
});
