import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { OnboardingScaffold } from './OnboardingScaffold';
import type { OnboardingStackParamList } from '../../navigation/types';

type Contact = { initial: string; name: string; phone: string; suggested?: boolean };
const CONTACTS: Contact[] = [
  { initial: 'S', name: 'Sarah Chen', phone: '+1 (555) 234-5678', suggested: true },
  { initial: 'M', name: 'Mom', phone: '+1 (555) 111-2222' },
  { initial: 'D', name: 'David Nguyen', phone: '+1 (555) 987-6543' },
];

export default function Onboarding_7Screen() {
  const nav = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  return (
    <OnboardingScaffold
      title="Add Trusted Contact"
      body="Choose from your contacts"
      primaryLabel="Continue"
      onPrimary={() => nav.navigate('Onboarding_8')}
    >
      <Text style={styles.sectionLabel}>Suggested</Text>
      <View style={styles.list}>
        {CONTACTS.map((c) => (
          <View key={c.name} style={[styles.row, c.suggested && styles.rowSuggested]}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{c.initial}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{c.name}</Text>
              <Text style={styles.phone}>{c.phone}</Text>
            </View>
          </View>
        ))}
      </View>
    </OnboardingScaffold>
  );
}

const styles = StyleSheet.create({
  sectionLabel: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: spacing[4],
  },
  list: { gap: spacing[1], marginTop: spacing[2] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingVertical: spacing[3],
    paddingHorizontal: spacing[2],
    borderRadius: 8,
  },
  rowSuggested: {
    backgroundColor: colors.securedDim,
    borderWidth: 1,
    borderColor: colors.secured,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.text1,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '600',
  },
  name: { color: colors.text1, fontFamily: fonts.body, fontSize: 13, fontWeight: '600' },
  phone: { color: colors.text3, fontFamily: fonts.body, fontSize: 11, marginTop: 2 },
});
