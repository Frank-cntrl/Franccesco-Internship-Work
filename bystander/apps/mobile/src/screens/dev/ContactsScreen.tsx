import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import {
  addContact,
  isValidPubkey,
  listContacts,
  removeContact,
  type Contact,
} from '../../contacts/contacts';
import { generateKey, getKey, type DeviceKey } from '../../crypto/secureEnclave';
import type { RootStackParamList } from '../../navigation/types';

type ErrShape = { code?: string; message?: string };

export default function ContactsScreen() {
  const nav = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'Contacts'>>();

  const [seKey, setSeKey] = useState<DeviceKey | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [labelInput, setLabelInput] = useState('');
  const [pubkeyInput, setPubkeyInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ErrShape | null>(null);
  const [confirmedAdd, setConfirmedAdd] = useState<string | null>(null);
  const [arrivedViaLink, setArrivedViaLink] = useState(false);
  const labelInputRef = useRef<TextInput>(null);

  const refresh = useCallback(async () => {
    const list = await listContacts();
    setContacts(list);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        let k = await getKey();
        if (!k) {
          k = await generateKey();
        }
        setSeKey(k);
      } catch (e: any) {
        setErr({ code: 'SE_KEY_FAILED', message: e?.message ?? String(e) });
      }
    })();
    refresh();
  }, [refresh]);

  // If we navigated here via deep link with a pubkey, prefill the form, focus
  // the label field, and surface a hint asking the user to give the contact a name.
  useEffect(() => {
    const params = route.params;
    if (params?.pubkey && isValidPubkey(params.pubkey)) {
      setPubkeyInput(params.pubkey);
      setLabelInput(params.suggested_label ?? '');
      setArrivedViaLink(true);
      // Defer focus until after layout so the keyboard reliably appears.
      setTimeout(() => labelInputRef.current?.focus(), 250);
    }
  }, [route.params]);

  const onAdd = async () => {
    setBusy(true);
    setErr(null);
    setConfirmedAdd(null);
    try {
      const c = await addContact({ label: labelInput, pubkeyHex: pubkeyInput });
      setLabelInput('');
      setPubkeyInput('');
      setArrivedViaLink(false);
      setConfirmedAdd(c.label);
      await refresh();
    } catch (e: any) {
      setErr({ code: 'ADD_FAILED', message: e?.message ?? String(e) });
    } finally {
      setBusy(false);
    }
  };

  const onRemove = async (pubkey: string) => {
    setBusy(true);
    setErr(null);
    try {
      await removeContact(pubkey);
      await refresh();
    } catch (e: any) {
      setErr({ code: 'REMOVE_FAILED', message: e?.message ?? String(e) });
    } finally {
      setBusy(false);
    }
  };

  const onInvite = async () => {
    if (!seKey) return;
    setErr(null);
    try {
      const url = `bystander://add-contact?pubkey=${seKey.publicKey}`;
      await Share.share({
        message: `Add me on Witness: ${url}`,
      });
    } catch (e: any) {
      setErr({ code: 'INVITE_FAILED', message: e?.message ?? String(e) });
    }
  };

  const myPubkeyDisplay = seKey?.publicKey
    ? `${seKey.publicKey.slice(0, 18)}…${seKey.publicKey.slice(-8)}`
    : '—';

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => nav.goBack()} hitSlop={12}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Contacts</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {arrivedViaLink ? (
          <View style={styles.hintBox}>
            <Text style={styles.hintTitle}>Someone wants to connect</Text>
            <Text style={styles.hintMsg}>
              Give them a name you'll remember (e.g. "Sarah") and tap Add.
              They'll show up in your contacts and any video you share will be encrypted for them too.
            </Text>
          </View>
        ) : null}

        <Text style={styles.h2}>My pubkey</Text>
        <View style={styles.card}>
          <Text style={styles.mono} selectable>{myPubkeyDisplay}</Text>
          <Pressable onPress={onInvite} disabled={!seKey} style={[styles.btn, styles.btnPrimary, !seKey && { opacity: 0.4 }]}>
            <Text style={styles.btnPrimaryText}>↗ Invite contact</Text>
          </Pressable>
          <Text style={styles.dim}>
            Tap to share via iMessage / AirDrop / etc. Your friend taps the link and the app prompts them to add you.
          </Text>
        </View>

        <Text style={styles.h2}>Add contact manually</Text>
        <View style={styles.card}>
          <Text style={styles.rowLabel}>label</Text>
          <TextInput
            ref={labelInputRef}
            value={labelInput}
            onChangeText={setLabelInput}
            placeholder="e.g. Sarah"
            placeholderTextColor={colors.text3}
            style={styles.input}
            autoCorrect={false}
            autoCapitalize="words"
            returnKeyType="done"
          />
          <Text style={styles.rowLabel}>pubkey (130 hex chars, leading 04)</Text>
          <TextInput
            value={pubkeyInput}
            onChangeText={setPubkeyInput}
            placeholder="04ab12..."
            placeholderTextColor={colors.text3}
            style={[styles.input, styles.mono]}
            autoCorrect={false}
            autoCapitalize="none"
            multiline
          />
          <Pressable
            onPress={onAdd}
            disabled={busy || !labelInput.trim() || !isValidPubkey(pubkeyInput)}
            style={[
              styles.btn,
              styles.btnPrimary,
              (busy || !labelInput.trim() || !isValidPubkey(pubkeyInput)) && { opacity: 0.4 },
            ]}
          >
            <Text style={styles.btnPrimaryText}>{busy ? '…' : '+ Add'}</Text>
          </Pressable>
          {confirmedAdd ? (
            <Text style={styles.success}>✓ added {confirmedAdd}</Text>
          ) : null}
        </View>

        <Text style={styles.h2}>Contacts ({contacts.length})</Text>
        {contacts.length === 0 ? (
          <Text style={styles.dim}>—</Text>
        ) : (
          <View style={styles.card}>
            {contacts.map((c) => (
              <View key={c.pubkeyHex} style={styles.contactRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.contactLabel}>{c.label}</Text>
                  <Text style={styles.contactPubkey} numberOfLines={1}>
                    {c.pubkeyHex.slice(0, 18)}…{c.pubkeyHex.slice(-8)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => onRemove(c.pubkeyHex)}
                  style={styles.removeBtn}
                  hitSlop={8}
                >
                  <Text style={styles.removeText}>remove</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}

        {err ? (
          <View style={styles.errBox}>
            <Text style={styles.errCode}>{err.code ?? '(no code)'}</Text>
            <Text style={styles.errMsg}>{err.message ?? '(no message)'}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: {
    paddingHorizontal: spacing[4],
    paddingTop: spacing[2],
    paddingBottom: spacing[3],
    gap: spacing[2],
  },
  back: { color: colors.text2, fontFamily: fonts.body, fontSize: 14 },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 26 },
  body: { padding: spacing[4], gap: spacing[3] },
  h2: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginTop: spacing[3],
  },
  dim: { color: colors.text3, fontFamily: fonts.body, fontSize: 13 },
  success: { color: '#34C759', fontFamily: fonts.mono, fontSize: 12 },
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
  input: {
    color: colors.text1,
    fontFamily: fonts.body,
    fontSize: 14,
    backgroundColor: colors.elevated,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    minHeight: 40,
  },
  mono: { fontFamily: fonts.mono, fontSize: 11, color: colors.text1 },
  btn: {
    backgroundColor: colors.elevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    alignItems: 'center',
  },
  btnPrimary: { backgroundColor: '#0A84FF', borderColor: '#0A84FF' },
  btnPrimaryText: { color: '#fff', fontFamily: fonts.body, fontSize: 14 },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing[2],
    gap: spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  contactLabel: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
  contactPubkey: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11 },
  removeBtn: { paddingHorizontal: spacing[2], paddingVertical: 4 },
  removeText: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 11 },
  hintBox: {
    backgroundColor: 'rgba(10,132,255,0.10)',
    borderColor: '#0A84FF',
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing[3],
    gap: 4,
  },
  hintTitle: { color: '#0A84FF', fontFamily: fonts.body, fontSize: 14 },
  hintMsg: { color: colors.text2, fontFamily: fonts.body, fontSize: 12 },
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
