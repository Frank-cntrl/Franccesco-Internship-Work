import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { OnboardingScaffold } from './OnboardingScaffold';
import type { OnboardingStackParamList } from '../../navigation/types';

type Perm = { name: string; note: string };
const PERMS: Perm[] = [
  { name: 'Camera', note: 'Required' },
  { name: 'Microphone', note: 'Required' },
  { name: 'Location', note: 'Optional · Your video location is encrypted' },
];

export default function Onboarding_3Screen() {
  const nav = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  return (
    <OnboardingScaffold
      title="Almost ready"
      body="Witness needs access to record and tag your videos."
      primaryLabel="Grant permissions"
      onPrimary={() => nav.navigate('Onboarding_4')}
    >
      <View style={styles.list}>
        {PERMS.map((p) => (
          <View key={p.name} style={styles.row}>
            <View style={styles.icon} />
            <View>
              <Text style={styles.name}>{p.name}</Text>
              <Text style={styles.note}>{p.note}</Text>
            </View>
          </View>
        ))}
      </View>
    </OnboardingScaffold>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing[3], marginTop: spacing[4] },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    padding: spacing[3],
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: colors.elevated,
  },
  name: { color: colors.text1, fontFamily: fonts.body, fontSize: 15, fontWeight: '600' },
  note: { color: colors.text3, fontFamily: fonts.body, fontSize: 12, marginTop: 2 },
});
