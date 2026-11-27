import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, spacing } from '@bystander/tokens';
import { ChevronRight } from '../../components/icons/ChevronRight';
import { resetOnboarding } from '../../navigation/RootNavigator';

const sections: { header: string; rows: string[] }[] = [
  { header: 'Account', rows: ['Profile', 'Sign out'] },
  { header: 'Privacy', rows: ['Trusted contacts', 'On-device encryption', 'Data export'] },
  { header: 'About', rows: ['Version', 'Threat model', 'Licenses'] },
];

export default function SettingsScreen() {
  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Text style={styles.h1}>Settings</Text>
      <ScrollView contentContainerStyle={{ padding: spacing[4], gap: spacing[5] }}>
        {sections.map((s) => (
          <View key={s.header}>
            <Text style={styles.header}>{s.header}</Text>
            <View style={styles.card}>
              {s.rows.map((r, i) => (
                <View
                  key={r}
                  style={[styles.row, i < s.rows.length - 1 && styles.rowBorder]}
                >
                  <Text style={styles.rowText}>{r}</Text>
                  <ChevronRight size={16} color={colors.text3} />
                </View>
              ))}
            </View>
          </View>
        ))}
        <Pressable onPress={resetOnboarding} style={styles.destructive}>
          <Text style={styles.destructiveText}>Reset onboarding (dev)</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  h1: { color: colors.text1, fontFamily: fonts.display, fontSize: 26, padding: spacing[4] },
  header: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  row: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowText: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
  destructive: { padding: 14, alignItems: 'center' },
  destructiveText: { color: colors.rec, fontFamily: fonts.body, fontSize: 13 },
});
