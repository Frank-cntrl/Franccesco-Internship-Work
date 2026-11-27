import React, { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { isValidMnemonic, deriveRecoveryKeypair } from '../../crypto/recovery';
import type { RootStackParamList } from '../../navigation/types';

export default function RecoveryEnterScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const [words, setWords] = useState<string[]>(Array(12).fill(''));
  const [err, setErr] = useState<string | null>(null);
  const refs = useRef<Array<TextInput | null>>(Array(12).fill(null));

  const allFilled = useMemo(() => words.every((w) => w.trim().length > 0), [words]);

  const setWord = (i: number, raw: string) => {
    const v = raw.trim().toLowerCase();
    // Paste-from-Passwords support: if user pastes a multi-word string into
    // any field, fan it out across the 12 fields.
    if (v.includes(' ')) {
      const parts = v.split(/\s+/).slice(0, 12);
      const next = Array(12).fill('');
      parts.forEach((p, idx) => (next[idx] = p));
      setWords(next);
      return;
    }
    setWords((prev) => prev.map((w, idx) => (idx === i ? v : w)));
  };

  const onRecover = () => {
    setErr(null);
    const mnemonic = words.map((w) => w.trim()).join(' ');
    if (!isValidMnemonic(mnemonic)) {
      setErr("That code isn't valid. Check spelling and order.");
      return;
    }
    try {
      const { privHex, pubHex } = deriveRecoveryKeypair(mnemonic);
      nav.navigate('RecoveryVideos', { recoveryPub: pubHex, recoveryPriv: privHex });
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => nav.goBack()} hitSlop={12}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Recover videos</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.subtitle}>Enter your 12-word recovery code.</Text>
        <View style={styles.grid}>
          {words.map((w, i) => (
            <View key={i} style={styles.cell}>
              <Text style={styles.cellNum}>{i + 1}</Text>
              <TextInput
                ref={(r) => { refs.current[i] = r; }}
                value={w}
                onChangeText={(s) => setWord(i, s)}
                autoCorrect={false}
                autoCapitalize="none"
                style={styles.cellInput}
                returnKeyType={i === 11 ? 'done' : 'next'}
                onSubmitEditing={() => {
                  if (i < 11) refs.current[i + 1]?.focus();
                }}
              />
            </View>
          ))}
        </View>
        {err ? <Text style={styles.err}>{err}</Text> : null}
      </ScrollView>
      <Pressable
        onPress={onRecover}
        disabled={!allFilled}
        style={[styles.btn, !allFilled && { opacity: 0.4 }]}
      >
        <Text style={styles.btnText}>Recover</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { padding: spacing[4], gap: spacing[2] },
  back: { color: colors.text2, fontFamily: fonts.body, fontSize: 14 },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 24 },
  body: { padding: spacing[4], gap: spacing[3] },
  subtitle: { color: colors.text2, fontFamily: fonts.body, fontSize: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2] },
  cell: {
    width: '31%',
    backgroundColor: colors.surface,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 8,
    padding: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  cellNum: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11, width: 18 },
  cellInput: {
    flex: 1,
    color: colors.text1,
    fontFamily: fonts.mono,
    fontSize: 14,
    paddingVertical: 4,
  },
  err: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
  btn: { backgroundColor: '#0A84FF', borderRadius: 12, padding: spacing[3], alignItems: 'center', margin: spacing[4] },
  btnText: { color: '#fff', fontFamily: fonts.body, fontSize: 16 },
});
