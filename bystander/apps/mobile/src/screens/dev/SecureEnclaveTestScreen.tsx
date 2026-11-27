import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import {
  deleteKey,
  generateKey,
  getKey,
  type DeviceKey,
} from '../../crypto/secureEnclave';

type ErrShape = { code?: string; message?: string };

export default function SecureEnclaveTestScreen() {
  const nav = useNavigation();
  const [key, setKey] = useState<DeviceKey | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<null | 'generate' | 'refresh' | 'delete'>(null);
  const [err, setErr] = useState<ErrShape | null>(null);

  const refresh = useCallback(async () => {
    setBusy('refresh');
    setErr(null);
    try {
      const k = await getKey();
      setKey(k);
    } catch (e: any) {
      setErr({ code: e?.code, message: e?.message });
    } finally {
      setBusy(null);
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const onGenerate = async () => {
    setBusy('generate');
    setErr(null);
    try {
      const k = await generateKey();
      setKey(k);
    } catch (e: any) {
      setErr({ code: e?.code, message: e?.message });
    } finally {
      setBusy(null);
    }
  };

  const onDelete = async () => {
    setBusy('delete');
    setErr(null);
    try {
      await deleteKey();
      setKey(null);
    } catch (e: any) {
      setErr({ code: e?.code, message: e?.message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => nav.goBack()} hitSlop={12}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Secure Enclave</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.h2}>State</Text>
        {!loaded ? (
          <Text style={styles.dim}>Loading…</Text>
        ) : key ? (
          <View style={styles.card}>
            <Row label="backend">
              <View
                style={[
                  styles.pill,
                  { backgroundColor: 'rgba(52,199,89,0.12)', borderColor: '#34C759' },
                ]}
              >
                <Text style={[styles.pillText, { color: '#34C759' }]}>{key.backend}</Text>
              </View>
            </Row>
            <Row label="keyId">
              <Text style={styles.mono}>{key.keyId}</Text>
            </Row>
            <Row label="publicKey">
              <Text style={styles.monoWrap} selectable>
                {key.publicKey}
              </Text>
            </Row>
          </View>
        ) : (
          <Text style={styles.dim}>No key yet.</Text>
        )}

        <Text style={styles.h2}>Actions</Text>
        <View style={styles.actions}>
          <Btn label={busy === 'generate' ? '…' : 'Generate key'} onPress={onGenerate} disabled={!!busy} />
          <Btn label={busy === 'refresh' ? '…' : 'Refresh'} onPress={refresh} disabled={!!busy} />
          <Btn label={busy === 'delete' ? '…' : 'Delete key'} onPress={onDelete} disabled={!!busy} destructive />
        </View>

        <Text style={styles.h2}>Error</Text>
        {err ? (
          <View style={styles.errBox}>
            <Text style={styles.errCode}>{err.code ?? '(no code)'}</Text>
            <Text style={styles.errMsg}>{err.message ?? '(no message)'}</Text>
          </View>
        ) : (
          <Text style={styles.dim}>—</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowValue}>{children}</View>
    </View>
  );
}

function Btn({
  label,
  onPress,
  disabled,
  destructive,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  destructive?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.btn,
        destructive && styles.btnDestructive,
        disabled && { opacity: 0.4 },
      ]}
    >
      <Text style={[styles.btnText, destructive && styles.btnTextDestructive]}>{label}</Text>
    </Pressable>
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
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing[3],
    gap: spacing[3],
  },
  row: { gap: 4 },
  rowLabel: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  rowValue: {},
  pill: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  pillText: { fontFamily: fonts.mono, fontSize: 11 },
  mono: { color: colors.text1, fontFamily: fonts.mono, fontSize: 12 },
  monoWrap: {
    color: colors.text1,
    fontFamily: fonts.mono,
    fontSize: 11,
    flexWrap: 'wrap',
  },
  actions: { flexDirection: 'row', gap: spacing[2], flexWrap: 'wrap' },
  btn: {
    backgroundColor: colors.elevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  btnDestructive: {
    backgroundColor: 'rgba(255,59,48,0.08)',
    borderColor: '#FF3B30',
  },
  btnText: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
  btnTextDestructive: { color: '#FF3B30' },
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
