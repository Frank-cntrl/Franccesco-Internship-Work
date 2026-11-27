import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { deriveRecoveryKeypair } from '../../crypto/recovery';
import { setRecoveryPub, markRecoveryOnboarded } from '../../crypto/recoveryStore';
import type { RootStackParamList } from '../../navigation/types';

function pickTwoDistinct(maxIdx: number): [number, number] {
  const a = Math.floor(Math.random() * maxIdx);
  let b = Math.floor(Math.random() * maxIdx);
  while (b === a) b = Math.floor(Math.random() * maxIdx);
  return [Math.min(a, b), Math.max(a, b)];
}

export default function ConfirmMnemonicScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'RecoveryConfirm'>>();
  const { mnemonic, keychainSaved } = route.params;
  const words = useMemo(() => mnemonic.split(' '), [mnemonic]);

  const [askIdxA, askIdxB] = useMemo(() => pickTwoDistinct(words.length), [words.length]);
  const [pickedA, setPickedA] = useState<string | null>(null);
  const [pickedB, setPickedB] = useState<string | null>(null);
  const [wrongCount, setWrongCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const grid = useMemo(() => [...words].sort(() => Math.random() - 0.5), [words]);

  const finalize = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { pubHex } = deriveRecoveryKeypair(mnemonic);
      await setRecoveryPub(pubHex);
      await markRecoveryOnboarded();
      // Pop the three recovery screens (Welcome → Show → Confirm) so the
      // user lands back wherever they came from (dev picker, demo flow, etc.)
      nav.getParent()?.goBack?.() ?? nav.goBack();
      // Try to pop multiple times to clear the whole recovery sub-flow.
      for (let i = 0; i < 3; i++) {
        if (nav.canGoBack()) nav.goBack();
      }
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  // Skip confirmation entirely if the mnemonic was saved to Keychain.
  useEffect(() => {
    if (keychainSaved) {
      void finalize();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keychainSaved]);

  const submit = async () => {
    if (!pickedA || !pickedB) return;
    if (pickedA === words[askIdxA] && pickedB === words[askIdxB]) {
      await finalize();
    } else {
      setWrongCount((c) => c + 1);
      setPickedA(null);
      setPickedB(null);
    }
  };

  if (keychainSaved) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.body}>
          <Text style={styles.title}>Saved.</Text>
          <Text style={styles.subtitle}>Your recovery code is in iCloud Keychain.</Text>
          {err ? <Text style={styles.err}>{err}</Text> : null}
        </View>
      </SafeAreaView>
    );
  }

  const slotA = pickedA ?? '___';
  const slotB = pickedB ?? '___';

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <Text style={styles.title}>Confirm</Text>
        <Text style={styles.subtitle}>
          Tap word #{askIdxA + 1} and word #{askIdxB + 1} from your code.
        </Text>

        <View style={styles.slots}>
          <Text style={styles.slot}>#{askIdxA + 1}: {slotA}</Text>
          <Text style={styles.slot}>#{askIdxB + 1}: {slotB}</Text>
        </View>

        <View style={styles.grid}>
          {grid.map((w, i) => {
            const used = pickedA === w || pickedB === w;
            return (
              <Pressable
                key={`${w}-${i}`}
                onPress={() => {
                  if (used) return;
                  if (!pickedA) setPickedA(w);
                  else if (!pickedB) setPickedB(w);
                }}
                style={[styles.wordBtn, used && { opacity: 0.3 }]}
              >
                <Text style={styles.wordText}>{w}</Text>
              </Pressable>
            );
          })}
        </View>

        {wrongCount > 0 ? (
          <Text style={styles.err}>That's not right. Try again. ({wrongCount} wrong)</Text>
        ) : null}
        {err ? <Text style={styles.err}>{err}</Text> : null}
      </View>

      <Pressable
        onPress={submit}
        disabled={!pickedA || !pickedB || busy}
        style={[styles.btn, (!pickedA || !pickedB || busy) && { opacity: 0.4 }]}
      >
        <Text style={styles.btnText}>{busy ? '…' : 'Confirm'}</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[4], justifyContent: 'space-between' },
  body: { gap: spacing[3] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 24 },
  subtitle: { color: colors.text2, fontFamily: fonts.body, fontSize: 15 },
  slots: { gap: 4 },
  slot: { color: colors.text1, fontFamily: fonts.mono, fontSize: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing[2], marginTop: spacing[3] },
  wordBtn: {
    backgroundColor: colors.surface,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[2],
  },
  wordText: { color: colors.text1, fontFamily: fonts.mono, fontSize: 14 },
  err: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
  btn: { backgroundColor: '#0A84FF', borderRadius: 12, padding: spacing[3], alignItems: 'center' },
  btnText: { color: '#fff', fontFamily: fonts.body, fontSize: 16 },
});
