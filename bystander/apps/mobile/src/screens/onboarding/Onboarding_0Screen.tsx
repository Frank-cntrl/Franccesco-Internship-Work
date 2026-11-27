import React from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { OnboardingScaffold } from './OnboardingScaffold';
import type { OnboardingStackParamList } from '../../navigation/types';

export default function Onboarding_0Screen() {
  const nav = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  return (
    <OnboardingScaffold
      title="Create Account"
      primaryLabel="Create account"
      onPrimary={() => nav.navigate('Onboarding_1')}
      secondaryLabel="Have an account? Sign in"
      onSecondary={() => {}}
    >
      <View style={styles.fields}>
        <TextInput
          style={styles.input}
          placeholder="Email"
          placeholderTextColor={colors.text3}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <TextInput
          style={styles.input}
          placeholder="Password"
          placeholderTextColor={colors.text3}
          secureTextEntry
        />
        <TextInput
          style={styles.input}
          placeholder="Confirm password"
          placeholderTextColor={colors.text3}
          secureTextEntry
        />
      </View>
    </OnboardingScaffold>
  );
}

const styles = StyleSheet.create({
  fields: { gap: spacing[3], marginTop: spacing[4] },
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
  },
});
