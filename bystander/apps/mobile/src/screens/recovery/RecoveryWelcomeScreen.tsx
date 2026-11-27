import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { generateKey, getKey } from '../../crypto/secureEnclave';
import { generateRecoveryMnemonic } from '../../crypto/recovery';
import type { RootStackParamList } from '../../navigation/types';

export default function RecoveryWelcomeScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onContinue = async () => {
    setBusy(true);
    setErr(null);
    try {
      const existing = await getKey();
      if (!existing) await generateKey();
      const { mnemonic } = generateRecoveryMnemonic();
      nav.navigate('RecoveryShow', { mnemonic });
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <Text style={styles.title}>Set up your recovery code</Text>
        <Text style={styles.body1}>
          Witness encrypts every video to your device. If you lose this device, your only way back is a 12-word recovery code.
        </Text>
        <Text style={styles.body1}>
          We're going to generate it now. You'll see it once.
        </Text>
        {err ? <Text style={styles.err}>{err}</Text> : null}
      </View>
      <Pressable onPress={onContinue} disabled={busy} style={[styles.btn, busy && { opacity: 0.4 }]}>
        <Text style={styles.btnText}>{busy ? '…' : 'Continue'}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[4], justifyContent: 'space-between' },
  body: { gap: spacing[3] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 28 },
  body1: { color: colors.text2, fontFamily: fonts.body, fontSize: 16, lineHeight: 22 },
  err: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
  btn: { backgroundColor: '#0A84FF', borderRadius: 12, padding: spacing[3], alignItems: 'center' },
  btnText: { color: '#fff', fontFamily: fonts.body, fontSize: 16 },
});
