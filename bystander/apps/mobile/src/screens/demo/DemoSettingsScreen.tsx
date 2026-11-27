import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { getKey, type DeviceKey } from '../../crypto/secureEnclave';
import { getRecoveryPub, hasOnboardedRecovery } from '../../crypto/recoveryStore';
import type { RootStackParamList } from '../../navigation/types';

export default function DemoSettingsScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const [seKey, setSeKey] = useState<DeviceKey | null>(null);
  const [recoveryPub, setRecoveryPub] = useState<string | null>(null);
  const [recoverySetup, setRecoverySetup] = useState(false);

  const refresh = async () => {
    setSeKey(await getKey());
    setRecoveryPub(await getRecoveryPub());
    setRecoverySetup(await hasOnboardedRecovery());
  };

  useEffect(() => {
    void refresh();
    const t = setInterval(refresh, 2000);
    return () => clearInterval(t);
  }, []);

  const fmtKey = (s: string | null | undefined) =>
    s ? `${s.slice(0, 18)}…${s.slice(-8)}` : '—';

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title}>Settings</Text>

        <Text style={styles.h2}>Identity</Text>
        <View style={styles.card}>
          <Text style={styles.rowLabel}>device pubkey</Text>
          <Text style={styles.mono} selectable>{fmtKey(seKey?.publicKey)}</Text>
        </View>

        <Text style={styles.h2}>Recovery</Text>
        <View style={styles.card}>
          <Text style={styles.rowLabel}>status</Text>
          <Text style={styles.value}>
            {recoverySetup ? '✓ Set up' : '— Not set up'}
          </Text>
          {recoveryPub ? (
            <>
              <Text style={styles.rowLabel}>recovery pubkey</Text>
              <Text style={styles.mono} selectable>{fmtKey(recoveryPub)}</Text>
            </>
          ) : null}
          <Pressable
            onPress={() => nav.navigate('RecoveryWelcome')}
            style={[styles.btn, styles.btnPrimary]}
          >
            <Text style={styles.btnPrimaryText}>
              {recoverySetup ? 'Set up new recovery code' : 'Set up recovery code'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => nav.navigate('RecoveryEnter')}
            style={[styles.btn, styles.btnSecondary]}
          >
            <Text style={styles.btnSecondaryText}>Recover videos with existing code</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  body: { padding: spacing[4], gap: spacing[3] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 28 },
  h2: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: spacing[3],
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing[3],
    gap: spacing[2],
  },
  rowLabel: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  value: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
  mono: { color: colors.text1, fontFamily: fonts.mono, fontSize: 12 },
  btn: { borderRadius: 10, padding: spacing[2], alignItems: 'center', marginTop: spacing[2] },
  btnPrimary: { backgroundColor: '#0A84FF' },
  btnPrimaryText: { color: '#fff', fontFamily: fonts.body, fontSize: 14 },
  btnSecondary: { backgroundColor: colors.elevated, borderColor: colors.border, borderWidth: 1 },
  btnSecondaryText: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
});
