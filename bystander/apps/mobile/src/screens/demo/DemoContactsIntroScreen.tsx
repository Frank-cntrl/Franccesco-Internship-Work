import React, { useEffect, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { generateKey, getKey, type DeviceKey } from '../../crypto/secureEnclave';
import type { RootStackParamList } from '../../navigation/types';

export default function DemoContactsIntroScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const [seKey, setSeKey] = useState<DeviceKey | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        let k = await getKey();
        if (!k) k = await generateKey();
        setSeKey(k);
      } catch (e: any) {
        setErr(e?.message ?? String(e));
      }
    })();
  }, []);

  const onInvite = async () => {
    if (!seKey) return;
    setErr(null);
    try {
      const url = `bystander://add-contact?pubkey=${seKey.publicKey}`;
      await Share.share({ message: `Add me on Witness: ${url}` });
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <Text style={styles.title}>Add contacts</Text>
        <Text style={styles.body1}>
          Inviting another person makes their videos accessible to you. When they invite you back, your videos become accessible to them.
        </Text>
        <Text style={styles.body1}>
          Send a friend an invite link now, or skip and add contacts later.
        </Text>
        {err ? <Text style={styles.err}>{err}</Text> : null}
      </View>
      <View style={{ gap: spacing[2] }}>
        <Pressable
          onPress={onInvite}
          disabled={!seKey}
          style={[styles.btn, styles.btnPrimary, !seKey && { opacity: 0.4 }]}
        >
          <Text style={styles.btnPrimaryText}>↗ Send invite link</Text>
        </Pressable>
        <Pressable
          onPress={() => nav.navigate('DemoMain')}
          style={[styles.btn, styles.btnSecondary]}
        >
          <Text style={styles.btnSecondaryText}>Continue →</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[4], justifyContent: 'space-between' },
  body: { gap: spacing[3], marginTop: spacing[5] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 32 },
  body1: { color: colors.text2, fontFamily: fonts.body, fontSize: 16, lineHeight: 23 },
  err: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
  btn: { borderRadius: 12, padding: spacing[3], alignItems: 'center' },
  btnPrimary: { backgroundColor: '#0A84FF' },
  btnPrimaryText: { color: '#fff', fontFamily: fonts.body, fontSize: 16 },
  btnSecondary: { backgroundColor: colors.elevated, borderColor: colors.border, borderWidth: 1 },
  btnSecondaryText: { color: colors.text1, fontFamily: fonts.body, fontSize: 15 },
});
