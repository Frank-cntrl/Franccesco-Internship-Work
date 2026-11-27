import React, { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  useNavigation,
  useRoute,
  type NavigationProp,
  type RouteProp,
} from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { addContact, isValidPubkey } from '../../contacts/contacts';
import type { RootStackParamList } from '../../navigation/types';

type ErrShape = { code?: string; message?: string };

export default function AddContactScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'AddContact'>>();
  const pubkey = route.params.pubkey;
  const suggestedLabel = route.params.suggested_label ?? '';

  const [label, setLabel] = useState(suggestedLabel);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ErrShape | null>(null);
  const [done, setDone] = useState(false);
  const labelRef = useRef<TextInput>(null);

  // Auto-focus the name field on arrival.
  useEffect(() => {
    console.log('[DeepLink] AddContactScreen mounted with params:', route.params);
    const t = setTimeout(() => labelRef.current?.focus(), 250);
    return () => clearTimeout(t);
  }, [route.params]);

  const valid = isValidPubkey(pubkey) && label.trim().length > 0;
  const pubkeyDisplay = isValidPubkey(pubkey)
    ? `${pubkey.slice(0, 18)}…${pubkey.slice(-8)}`
    : pubkey;

  const onAdd = async () => {
    setBusy(true);
    setErr(null);
    try {
      await addContact({ label: label.trim(), pubkeyHex: pubkey });
      setDone(true);
    } catch (e: any) {
      setErr({ code: 'ADD_FAILED', message: e?.message ?? String(e) });
    } finally {
      setBusy(false);
    }
  };

  if (!isValidPubkey(pubkey)) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.body}>
          <Text style={styles.title}>Invalid invite</Text>
          <Text style={styles.subtitle}>
            The link doesn't look right. Ask your contact to send a fresh invite.
          </Text>
          <Text style={styles.mono} selectable>{pubkey || '(no pubkey)'}</Text>
        </View>
        <Pressable onPress={() => nav.goBack()} style={[styles.btn, styles.btnSecondary]}>
          <Text style={styles.btnSecondaryText}>Close</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  if (done) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <View style={styles.body}>
          <Text style={styles.title}>✓ Added {label.trim()}</Text>
          <Text style={styles.subtitle}>
            They'll be available when you upload a video. You can manage contacts anytime.
          </Text>
        </View>
        <Pressable
          onPress={() => nav.navigate('Contacts')}
          style={[styles.btn, styles.btnPrimary]}
        >
          <Text style={styles.btnPrimaryText}>Open contacts</Text>
        </Pressable>
        <Pressable
          onPress={() => nav.goBack()}
          style={[styles.btn, styles.btnSecondary, { marginTop: spacing[2] }]}
        >
          <Text style={styles.btnSecondaryText}>Done</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <Text style={styles.title}>Add contact</Text>
        <Text style={styles.subtitle}>
          Someone sent you an invite. Give them a name you'll remember (e.g. "Sarah").
        </Text>

        <View style={styles.card}>
          <Text style={styles.rowLabel}>their pubkey</Text>
          <Text style={styles.mono} selectable>{pubkeyDisplay}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.rowLabel}>name</Text>
          <TextInput
            ref={labelRef}
            value={label}
            onChangeText={setLabel}
            placeholder="e.g. Sarah"
            placeholderTextColor={colors.text3}
            style={styles.input}
            autoCorrect={false}
            autoCapitalize="words"
            returnKeyType="done"
            onSubmitEditing={() => valid && !busy && onAdd()}
          />
        </View>

        {err ? (
          <View style={styles.errBox}>
            <Text style={styles.errCode}>{err.code ?? '(no code)'}</Text>
            <Text style={styles.errMsg}>{err.message ?? '(no message)'}</Text>
          </View>
        ) : null}
      </View>

      <View style={{ gap: spacing[2] }}>
        <Pressable
          onPress={onAdd}
          disabled={!valid || busy}
          style={[styles.btn, styles.btnPrimary, (!valid || busy) && { opacity: 0.4 }]}
        >
          <Text style={styles.btnPrimaryText}>{busy ? '…' : 'Add contact'}</Text>
        </Pressable>
        <Pressable onPress={() => nav.goBack()} style={[styles.btn, styles.btnSecondary]}>
          <Text style={styles.btnSecondaryText}>Cancel</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[4], justifyContent: 'space-between' },
  body: { gap: spacing[3] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 26 },
  subtitle: { color: colors.text2, fontFamily: fonts.body, fontSize: 15, lineHeight: 21 },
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
  mono: { color: colors.text1, fontFamily: fonts.mono, fontSize: 12 },
  input: {
    color: colors.text1,
    fontFamily: fonts.body,
    fontSize: 15,
    backgroundColor: colors.elevated,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    minHeight: 44,
  },
  btn: { borderRadius: 12, padding: spacing[3], alignItems: 'center' },
  btnPrimary: { backgroundColor: '#0A84FF' },
  btnPrimaryText: { color: '#fff', fontFamily: fonts.body, fontSize: 16 },
  btnSecondary: { backgroundColor: colors.elevated, borderColor: colors.border, borderWidth: 1 },
  btnSecondaryText: { color: colors.text1, fontFamily: fonts.body, fontSize: 15 },
  errBox: {
    backgroundColor: 'rgba(255,59,48,0.08)',
    borderColor: '#FF3B30',
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing[3],
    gap: 4,
  },
  errCode: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
  errMsg: { color: colors.text2, fontFamily: fonts.body, fontSize: 12 },
});
