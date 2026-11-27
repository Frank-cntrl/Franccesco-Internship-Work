import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { OnboardingScaffold } from './OnboardingScaffold';
import type { OnboardingStackParamList } from '../../navigation/types';

export default function Onboarding_6Screen() {
  const nav = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  return (
    <OnboardingScaffold
      title="Add Trusted Contact"
      body="Give them a name you'll recognize."
      primaryLabel="Share invite link"
      onPrimary={() => nav.navigate('Onboarding_7')}
    >
      <TextInput
        style={styles.input}
        placeholder="Contact name (e.g., Mom, Sarah, Lawyer)"
        placeholderTextColor={colors.text3}
      />
      <View style={styles.card}>
        <Text style={styles.cardTitle}>What happens</Text>
        <Text style={styles.cardBody}>
          They'll create a Witness account and automatically receive access to all your
          videos.
        </Text>
      </View>
      <View style={styles.warning}>
        <Text style={styles.warningText}>
          Send this link privately. Anyone with this link can connect to your account.
        </Text>
      </View>
    </OnboardingScaffold>
  );
}

const styles = StyleSheet.create({
  input: {
    backgroundColor: colors.elevated,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: spacing[4],
    paddingVertical: spacing[3],
    color: colors.text1,
    fontFamily: fonts.body,
    fontSize: 15,
    marginTop: spacing[3],
  },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 12,
    padding: spacing[4],
    marginTop: spacing[4],
  },
  cardTitle: {
    color: colors.text1,
    fontFamily: fonts.body,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: spacing[1],
  },
  cardBody: {
    color: colors.text2,
    fontFamily: fonts.body,
    fontSize: 12,
    lineHeight: 18,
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
