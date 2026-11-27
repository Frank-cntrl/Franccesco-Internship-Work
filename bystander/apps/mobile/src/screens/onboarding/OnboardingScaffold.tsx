import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, spacing } from '@bystander/tokens';

type Props = {
  eyebrow?: string;
  title: string;
  body?: string | React.ReactNode;
  primaryLabel?: string;
  onPrimary?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  children?: React.ReactNode;
};

export function OnboardingScaffold({
  eyebrow,
  title,
  body,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
  children,
}: Props) {
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.body}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.title}>{title}</Text>
        {typeof body === 'string' ? <Text style={styles.copy}>{body}</Text> : body}
        {children}
      </View>
      <View style={styles.actions}>
        {secondaryLabel ? (
          <Pressable onPress={onSecondary} style={[styles.btn, styles.btnSecondary]}>
            <Text style={[styles.btnText, { color: colors.text1 }]}>{secondaryLabel}</Text>
          </Pressable>
        ) : null}
        {primaryLabel ? (
          <Pressable
            onPress={onPrimary}
            style={[styles.btn, { backgroundColor: colors.text1 }]}
          >
            <Text style={[styles.btnText, { color: colors.bg }]}>{primaryLabel}</Text>
          </Pressable>
        ) : null}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: spacing[6],
    paddingBottom: spacing[6],
    justifyContent: 'space-between',
  },
  body: { paddingTop: spacing[10], gap: spacing[3] },
  eyebrow: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 30, lineHeight: 36 },
  copy: { color: colors.text2, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  actions: { gap: spacing[2] },
  btn: { paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  btnSecondary: { backgroundColor: colors.elevated },
  btnText: { fontFamily: fonts.body, fontSize: 15, fontWeight: '600' },
});
