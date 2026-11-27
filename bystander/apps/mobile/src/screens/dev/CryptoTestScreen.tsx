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
import { getKey, type DeviceKey } from '../../crypto/secureEnclave';
import {
  selfRoundTrip,
  type RoundTripResult,
} from '../../crypto/cryptoCore';

type ErrShape = { code?: string; message?: string };

const SIZES: { label: string; bytes: number }[] = [
  { label: '0 B', bytes: 0 },
  { label: '1 KiB', bytes: 1024 },
  { label: '1 MiB', bytes: 1 << 20 },
  { label: '1 MiB + 1 B', bytes: (1 << 20) + 1 },
  { label: '16 MiB', bytes: 16 << 20 },
];

export default function CryptoTestScreen() {
  const nav = useNavigation();
  const [seKey, setSeKey] = useState<DeviceKey | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [last, setLast] = useState<RoundTripResult | null>(null);
  const [err, setErr] = useState<ErrShape | null>(null);

  const refresh = useCallback(async () => {
    try {
      const k = await getKey();
      setSeKey(k);
    } catch (e: any) {
      setErr({ code: e?.code, message: e?.message });
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const onRun = async (label: string, bytes: number) => {
    setBusy(label);
    setErr(null);
    setLast(null);
    try {
      const r = await selfRoundTrip(bytes);
      setLast(r);
    } catch (e: any) {
      setErr({ code: e?.code, message: e?.message });
    } finally {
      setBusy(null);
    }
  };

  const sePresent = !!seKey;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => nav.goBack()} hitSlop={12}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Crypto Core round-trip</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.h2}>SE key</Text>
        {!loaded ? (
          <Text style={styles.dim}>Loading…</Text>
        ) : sePresent ? (
          <View style={styles.card}>
            <Row label="backend">
              <View
                style={[
                  styles.pill,
                  { backgroundColor: 'rgba(52,199,89,0.12)', borderColor: '#34C759' },
                ]}
              >
                <Text style={[styles.pillText, { color: '#34C759' }]}>{seKey!.backend}</Text>
              </View>
            </Row>
            <Row label="publicKey">
              <Text style={styles.monoWrap} selectable>
                {seKey!.publicKey}
              </Text>
            </Row>
          </View>
        ) : (
          <Text style={styles.dim}>
            No SE key. Generate it via the Secure Enclave test screen first.
          </Text>
        )}

        <Text style={styles.h2}>Run round-trip</Text>
        <View style={styles.actions}>
          {SIZES.map((s) => (
            <Btn
              key={s.label}
              label={busy === s.label ? `… ${s.label}` : s.label}
              onPress={() => onRun(s.label, s.bytes)}
              disabled={!!busy || !sePresent}
            />
          ))}
        </View>

        <Text style={styles.h2}>Last result</Text>
        {last ? (
          <View style={styles.card}>
            <Row label="match">
              <View
                style={[
                  styles.pill,
                  {
                    backgroundColor: last.ok ? 'rgba(52,199,89,0.12)' : 'rgba(255,59,48,0.12)',
                    borderColor: last.ok ? '#34C759' : '#FF3B30',
                  },
                ]}
              >
                <Text style={[styles.pillText, { color: last.ok ? '#34C759' : '#FF3B30' }]}>
                  {last.ok ? '✓ sha256 matches' : '✗ mismatch'}
                </Text>
              </View>
            </Row>
            <Row label="bytes">
              <Text style={styles.mono}>{last.bytes.toLocaleString()}</Text>
            </Row>
            <Row label="chunkCount">
              <Text style={styles.mono}>{last.chunkCount}</Text>
            </Row>
            <Row label="encryptMs">
              <Text style={styles.mono}>{last.encryptMs} ms</Text>
            </Row>
            <Row label="decryptMs">
              <Text style={styles.mono}>{last.decryptMs} ms</Text>
            </Row>
            <Row label="sha256(orig)">
              <Text style={styles.mono}>{last.sha256OriginalHex.slice(0, 12)}…</Text>
            </Row>
            <Row label="sha256(dec)">
              <Text style={styles.mono}>{last.sha256DecryptedHex.slice(0, 12)}…</Text>
            </Row>
            <Row label="metadata">
              <Text style={styles.monoTiny} selectable>
                {pretty(last.metadataJson)}
              </Text>
            </Row>
          </View>
        ) : (
          <Text style={styles.dim}>—</Text>
        )}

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

function pretty(json: string): string {
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return json;
  }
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
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[styles.btn, disabled && { opacity: 0.4 }]}
    >
      <Text style={styles.btnText}>{label}</Text>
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
  monoTiny: {
    color: colors.text2,
    fontFamily: fonts.mono,
    fontSize: 10,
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
  btnText: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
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
