import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { saveMnemonicToKeychain } from '../../crypto/recoveryKeychain';
import type { RootStackParamList } from '../../navigation/types';

export default function ShowMnemonicScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'RecoveryShow'>>();
  const mnemonic = route.params.mnemonic;
  const words = mnemonic.split(' ');

  const [keychainSaved, setKeychainSaved] = useState(false);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onSaveKeychain = async () => {
    setErr(null);
    const ok = await saveMnemonicToKeychain(mnemonic);
    if (ok) {
      setKeychainSaved(true);
    } else {
      setErr('Could not save to iCloud Keychain. You can still copy or write it down.');
    }
  };

  const onCopy = () => {
    Clipboard.setString(mnemonic);
    setCopied(true);
  };

  const onContinue = () => {
    nav.navigate('RecoveryConfirm', { mnemonic, keychainSaved });
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <Text style={styles.title}>Your recovery code</Text>
        <Text style={styles.subtitle}>
          Write these down or save them. We can't show them again.
        </Text>

        <View style={styles.grid}>
          {words.map((w, i) => (
            <View key={i} style={styles.cell}>
              <Text style={styles.cellNum}>{i + 1}</Text>
              <Text style={styles.cellWord}>{w}</Text>
            </View>
          ))}
        </View>

        <View style={{ gap: spacing[2] }}>
          <Pressable
            onPress={onSaveKeychain}
            style={[styles.btn, styles.btnPrimary, keychainSaved && { opacity: 0.6 }]}
            disabled={keychainSaved}
          >
            <Text style={styles.btnPrimaryText}>
              {keychainSaved ? '✓ Saved to iCloud Keychain' : 'Save to iCloud Keychain'}
            </Text>
          </Pressable>
          <Pressable onPress={onCopy} style={[styles.btn, styles.btnSecondary]}>
            <Text style={styles.btnSecondaryText}>{copied ? '✓ Copied' : 'Copy'}</Text>
          </Pressable>
        </View>

        {err ? <Text style={styles.err}>{err}</Text> : null}
      </View>

      <Pressable onPress={onContinue} style={[styles.btn, styles.btnPrimary]}>
        <Text style={styles.btnPrimaryText}>
          {keychainSaved ? 'Continue' : "I've saved it — continue"}
        </Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[4], justifyContent: 'space-between' },
  body: { gap: spacing[4] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 24 },
  subtitle: { color: colors.text2, fontFamily: fonts.body, fontSize: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  cell: {
    width: '31%',
    backgroundColor: colors.surface,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 8,
    padding: spacing[2],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cellNum: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11, width: 18 },
  cellWord: { color: colors.text1, fontFamily: fonts.mono, fontSize: 14, flex: 1 },
  btn: { borderRadius: 12, padding: spacing[3], alignItems: 'center' },
  btnPrimary: { backgroundColor: '#0A84FF' },
  btnPrimaryText: { color: '#fff', fontFamily: fonts.body, fontSize: 15 },
  btnSecondary: { backgroundColor: colors.elevated, borderColor: colors.border, borderWidth: 1 },
  btnSecondaryText: { color: colors.text1, fontFamily: fonts.body, fontSize: 15 },
  err: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
});
