import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CommonActions, useNavigation } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { OnboardingScaffold } from './OnboardingScaffold';
import { markOnboardingComplete } from '../../navigation/RootNavigator';

export default function Onboarding_11Screen() {
  const nav = useNavigation<any>();
  async function finish() {
    await markOnboardingComplete();
    nav.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Main' }] }));
  }
  return (
    <OnboardingScaffold
      title="Sarah"
      body="Sarah automatically receives access to every video you record. They currently have access to 12 videos."
      primaryLabel="Finish setup"
      onPrimary={finish}
    >
      <View style={styles.hero}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>S</Text>
        </View>
        <Text style={styles.status}>Connected</Text>
        <Text style={styles.date}>Added Mar 3, 2026</Text>
      </View>
      <View style={styles.dangerZone}>
        <Text style={styles.dangerLabel}>Danger zone</Text>
        <View style={styles.dangerCard}>
          <Text style={styles.stopTitle}>Stop sharing with Sarah</Text>
          <Text style={styles.stopDesc}>
            New videos will no longer be shared. Sarah keeps access to videos already
            downloaded.
          </Text>
        </View>
      </View>
    </OnboardingScaffold>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', marginTop: spacing[3], marginBottom: spacing[4] },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[2],
  },
  avatarText: {
    color: colors.text1,
    fontFamily: fonts.body,
    fontSize: 24,
    fontWeight: '700',
  },
  status: {
    color: colors.secured,
    fontFamily: fonts.body,
    fontSize: 12,
    marginTop: spacing[1],
  },
  date: {
    color: colors.text3,
    fontFamily: fonts.body,
    fontSize: 11,
    marginTop: 4,
  },
  dangerZone: {
    marginTop: spacing[5],
    paddingTop: spacing[4],
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  dangerLabel: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: spacing[3],
  },
  dangerCard: {
    padding: spacing[4],
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.2)',
    backgroundColor: 'rgba(239,68,68,0.04)',
  },
  stopTitle: {
    color: colors.text1,
    fontFamily: fonts.body,
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 4,
  },
  stopDesc: {
    color: colors.text2,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
  },
});
