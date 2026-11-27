import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { OnboardingScaffold } from './OnboardingScaffold';
import type { OnboardingStackParamList } from '../../navigation/types';

type Row = { initial: string; name: string; status: string; pending?: boolean };
const ROWS: Row[] = [
  { initial: 'S', name: 'Sarah', status: 'Connected' },
  { initial: 'M', name: 'Mom', status: 'Connected' },
  { initial: 'D', name: 'David (Lawyer)', status: 'Invite pending', pending: true },
];

export default function Onboarding_10Screen() {
  const nav = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  return (
    <OnboardingScaffold
      title="Trusted Contacts"
      body="These people automatically receive access to every video you record."
      primaryLabel="Continue"
      onPrimary={() => nav.navigate('Onboarding_11')}
    >
      <View style={styles.list}>
        {ROWS.map((r) => (
          <View key={r.name} style={styles.row}>
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{r.initial}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{r.name}</Text>
              <Text style={[styles.status, r.pending ? styles.pending : styles.connected]}>
                {r.status}
              </Text>
            </View>
          </View>
        ))}
      </View>
      <Text style={styles.footer}>
        All your videos are automatically shared with connected contacts.
      </Text>
    </OnboardingScaffold>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing[2], marginTop: spacing[3] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    padding: spacing[3],
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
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
  name: { color: colors.text1, fontFamily: fonts.body, fontSize: 14, fontWeight: '600' },
  status: { fontFamily: fonts.body, fontSize: 11, marginTop: 2 },
  connected: { color: colors.secured },
  pending: { color: colors.warning },
  footer: {
    color: colors.text3,
    fontFamily: fonts.body,
    fontSize: 11,
    textAlign: 'center',
    marginTop: spacing[4],
  },
});
