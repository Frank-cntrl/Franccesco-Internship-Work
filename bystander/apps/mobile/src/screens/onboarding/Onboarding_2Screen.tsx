import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { OnboardingScaffold } from './OnboardingScaffold';
import type { OnboardingStackParamList } from '../../navigation/types';

const WORDS = [
  'witness', 'shield', 'verify', 'orbit',
  'cinder', 'patrol', 'lantern', 'compass',
  'foundry', 'silent', 'harbor', 'tundra',
];

export default function Onboarding_2Screen() {
  const nav = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  return (
    <OnboardingScaffold
      title="Recovery Words"
      body="Twelve words. Save them somewhere safe — they're the only way to decrypt your videos on a future device."
      primaryLabel="I've saved them securely"
      onPrimary={() => nav.navigate('Onboarding_3')}
    >
      <View style={styles.card}>
        <View style={styles.grid}>
          {WORDS.map((w, i) => (
            <View key={w} style={styles.cell}>
              <Text style={styles.cellNum}>{i + 1}</Text>
              <Text style={styles.cellWord}>{w}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.copyBtn}>Copy to clipboard</Text>
      </View>
      <View style={styles.warning}>
        <Text style={styles.warningText}>
          <Text style={styles.warningStrong}>These won't be shown again. </Text>
          Store them in a password manager or locked note — not on paper that can be seized.
        </Text>
      </View>
    </OnboardingScaffold>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    padding: spacing[4],
    marginTop: spacing[3],
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing[2],
  },
  cell: {
    width: '31%',
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[2],
    backgroundColor: colors.elevated,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cellNum: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 10,
    width: 16,
  },
  cellWord: {
    color: colors.text1,
    fontFamily: fonts.mono,
    fontSize: 13,
    flex: 1,
  },
  copyBtn: {
    color: colors.text2,
    fontFamily: fonts.body,
    fontSize: 12,
    marginTop: spacing[3],
    textAlign: 'center',
  },
  warning: {
    marginTop: spacing[3],
    padding: spacing[3],
    borderRadius: 10,
    backgroundColor: colors.warningDim,
    borderWidth: 1,
    borderColor: colors.warning,
  },
  warningText: {
    color: colors.text2,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },
  warningStrong: {
    color: colors.text1,
    fontWeight: '600',
  },
});
