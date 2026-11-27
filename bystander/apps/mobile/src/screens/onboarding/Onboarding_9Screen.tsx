import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { OnboardingScaffold } from './OnboardingScaffold';
import type { OnboardingStackParamList } from '../../navigation/types';

export default function Onboarding_9Screen() {
  const nav = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  return (
    <OnboardingScaffold
      title="Send Invite"
      body="We'll send Sarah your invite link"
      primaryLabel="Send invite"
      onPrimary={() => nav.navigate('Onboarding_10')}
    >
      <View style={styles.card}>
        <View style={styles.header}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>S</Text>
          </View>
          <View>
            <Text style={styles.name}>Sarah Chen</Text>
            <Text style={styles.via}>via iMessage</Text>
          </View>
        </View>
        <Text style={styles.message}>
          Hey Sarah — I added you as a trusted contact on Witness. If I ever record
          something, you'll automatically get access to the video.
          {'\n\n'}
          Tap to accept: <Text style={styles.link}>witness.app/invite/a8f3k2</Text>
        </Text>
      </View>
      <Text style={styles.note}>Message is pre-filled. You can edit before sending.</Text>
      <View style={styles.warning}>
        <Text style={styles.warningText}>
          Send this privately. Anyone with this link can connect to your account.
        </Text>
      </View>
    </OnboardingScaffold>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 12,
    padding: spacing[4],
    marginTop: spacing[3],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[3],
    paddingBottom: spacing[3],
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    marginBottom: spacing[3],
  },
  avatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.elevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: colors.text1,
    fontFamily: fonts.body,
    fontSize: 13,
    fontWeight: '600',
  },
  name: { color: colors.text1, fontFamily: fonts.body, fontSize: 13, fontWeight: '600' },
  via: { color: colors.text3, fontFamily: fonts.body, fontSize: 11, marginTop: 2 },
  message: {
    color: colors.text2,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 20,
  },
  link: { color: colors.secured, fontFamily: fonts.mono, fontSize: 12 },
  note: {
    color: colors.text3,
    fontFamily: fonts.body,
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: spacing[3],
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
});
