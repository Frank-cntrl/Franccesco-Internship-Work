import React, { useState } from 'react';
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
  writeRandomFile,
  deleteFile,
  tempPath,
} from '../../crypto/cryptoCore';
import { listVideos } from '../../api/witnessApi';
import {
  runEncryptUploadVerify,
  type Step,
  type StepStatus,
  type UploadFlowResult,
} from '../../crypto/uploadFlow';

type ErrShape = { code?: string; message?: string };

const SIZES: { label: string; bytes: number }[] = [
  { label: '1 KiB', bytes: 1024 },
  { label: '1 MiB', bytes: 1 << 20 },
  { label: '16 MiB', bytes: 16 << 20 },
];

export default function UploadTestScreen() {
  const nav = useNavigation();
  const [busy, setBusy] = useState<string | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [result, setResult] = useState<UploadFlowResult | null>(null);
  const [err, setErr] = useState<ErrShape | null>(null);

  const onRun = async (label: string, bytes: number) => {
    setBusy(label);
    setErr(null);
    setResult(null);
    const trace: Step[] = [];
    const emit = {
      push: (label: string) => {
        trace.push({ label, status: 'running' as StepStatus });
        setSteps([...trace]);
      },
      update: (status: StepStatus, detail?: string) => {
        const last = trace[trace.length - 1];
        if (!last) return;
        trace[trace.length - 1] = { ...last, status, detail };
        setSteps([...trace]);
      },
    };

    let plainPath = '';
    try {
      emit.push(`write ${bytes.toLocaleString()} random bytes`);
      plainPath = await tempPath('.plain');
      await writeRandomFile(plainPath, bytes);
      emit.update('ok');

      const r = await runEncryptUploadVerify(plainPath, emit);
      // No reason to keep random bytes around.
      try { await deleteFile(r.decryptedPath); } catch {}
      setResult(r);
    } catch (e: any) {
      const last = trace[trace.length - 1];
      if (last && last.status === 'running') {
        emit.update('fail', e?.message ?? String(e));
      }
      setErr({ code: e?.code ?? 'ERR', message: e?.message ?? String(e) });
    } finally {
      if (plainPath) try { await deleteFile(plainPath); } catch {}
      setBusy(null);
    }
  };

  const onListVideos = async () => {
    setBusy('list');
    setErr(null);
    try {
      const res = await listVideos();
      setSteps([{
        label: `${res.videos.length} videos in bucket`,
        status: 'ok',
        detail: res.videos.slice(0, 3).map(v => v.video_id.slice(0, 8)).join(', '),
      }]);
    } catch (e: any) {
      setErr({ code: e?.code ?? 'ERR', message: e?.message ?? String(e) });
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
        <Text style={styles.title}>AWS round-trip</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.h2}>Run</Text>
        <View style={styles.actions}>
          {SIZES.map((s) => (
            <Btn
              key={s.label}
              label={busy === s.label ? `… ${s.label}` : s.label}
              onPress={() => onRun(s.label, s.bytes)}
              disabled={!!busy}
            />
          ))}
          <Btn
            label={busy === 'list' ? '…' : 'List videos'}
            onPress={onListVideos}
            disabled={!!busy}
          />
        </View>

        <Text style={styles.h2}>Steps</Text>
        {steps.length === 0 ? (
          <Text style={styles.dim}>—</Text>
        ) : (
          <View style={styles.card}>
            {steps.map((s, i) => (
              <View key={i} style={styles.stepRow}>
                <Text style={styles.stepIcon}>{iconFor(s.status)}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.stepLabel}>{s.label}</Text>
                  {s.detail ? <Text style={styles.stepDetail}>{s.detail}</Text> : null}
                </View>
              </View>
            ))}
          </View>
        )}

        <Text style={styles.h2}>Result</Text>
        {result ? (
          <View style={styles.card}>
            <Row label="overall">
              <View
                style={[
                  styles.pill,
                  {
                    backgroundColor: result.ok ? 'rgba(52,199,89,0.12)' : 'rgba(255,59,48,0.12)',
                    borderColor: result.ok ? '#34C759' : '#FF3B30',
                  },
                ]}
              >
                <Text style={[styles.pillText, { color: result.ok ? '#34C759' : '#FF3B30' }]}>
                  {result.ok ? '✓ network round-trip ok' : '✗ mismatch'}
                </Text>
              </View>
            </Row>
            <Row label="video_id">
              <Text style={styles.mono} selectable>{result.videoId}</Text>
            </Row>
            <Row label="bytes (plain / cipher)">
              <Text style={styles.mono}>
                {result.bytesPlaintext.toLocaleString()} / {result.bytesCiphertext.toLocaleString()}
              </Text>
            </Row>
            <Row label="enc / up / dn / dec (ms)">
              <Text style={styles.mono}>
                {result.encryptMs} / {result.uploadMs} / {result.downloadMs} / {result.decryptMs}
              </Text>
            </Row>
            <Row label="sha256(orig)">
              <Text style={styles.mono}>{result.sha256Original.slice(0, 16)}…</Text>
            </Row>
            <Row label="sha256(dec)">
              <Text style={styles.mono}>{result.sha256Decrypted.slice(0, 16)}…</Text>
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

function iconFor(s: StepStatus): string {
  switch (s) {
    case 'pending': return '·';
    case 'running': return '⋯';
    case 'ok': return '✓';
    case 'fail': return '✗';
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
  stepRow: { flexDirection: 'row', gap: spacing[2], alignItems: 'flex-start' },
  stepIcon: { color: colors.text1, fontFamily: fonts.mono, fontSize: 14, width: 16 },
  stepLabel: { color: colors.text1, fontFamily: fonts.body, fontSize: 13 },
  stepDetail: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11, marginTop: 2 },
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
