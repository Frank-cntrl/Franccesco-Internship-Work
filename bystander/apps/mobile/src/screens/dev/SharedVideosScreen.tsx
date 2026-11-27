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
import Video from 'react-native-video';
import { SaveToPhotosButton } from '../../components/SaveToPhotosButton';
import { colors, fonts, spacing } from '@bystander/tokens';
import { getKey, type DeviceKey } from '../../crypto/secureEnclave';
import {
  listVideosForPubkey,
  type SharedListedVideo,
} from '../../api/witnessApi';
import { runDownloadDecrypt, type Step, type StepStatus } from '../../crypto/uploadFlow';
import { deleteFile } from '../../crypto/cryptoCore';
import { listContacts, type Contact } from '../../contacts/contacts';

type ErrShape = { code?: string; message?: string };

export default function SharedVideosScreen() {
  const nav = useNavigation();
  const [seKey, setSeKey] = useState<DeviceKey | null>(null);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [videos, setVideos] = useState<SharedListedVideo[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [err, setErr] = useState<ErrShape | null>(null);

  // playback state
  const [steps, setSteps] = useState<Step[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [playPath, setPlayPath] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setErr(null);
    try {
      const [k, cs] = await Promise.all([getKey(), listContacts()]);
      setSeKey(k);
      setContacts(cs);
      if (!k) {
        setVideos([]);
        return;
      }
      const res = await listVideosForPubkey(k.publicKey);
      setVideos(res.videos);
    } catch (e: any) {
      setErr({ code: 'REFRESH_FAILED', message: e?.message ?? String(e) });
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // cleanup played file on unmount
  useEffect(() => {
    return () => {
      if (playPath) deleteFile(playPath).catch(() => {});
    };
  }, [playPath]);

  const onPlay = async (videoId: string) => {
    setBusy(videoId);
    setErr(null);
    setSteps([]);
    setPlayPath(null);
    setPlaying(false);
    if (playPath) {
      try { await deleteFile(playPath); } catch {}
    }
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
    try {
      const r = await runDownloadDecrypt(videoId, emit);
      setPlayPath(r.decryptedPath);
      setPlaying(true);
    } catch (e: any) {
      const last = trace[trace.length - 1];
      if (last && last.status === 'running') emit.update('fail', e?.message ?? String(e));
      setErr({ code: e?.code ?? 'ERR', message: e?.message ?? String(e) });
    } finally {
      setBusy(null);
    }
  };

  const labelForSender = (sender: string): string => {
    if (seKey && sender.toLowerCase() === seKey.publicKey.toLowerCase()) return 'me';
    const match = contacts.find((c) => c.pubkeyHex === sender.toLowerCase());
    return match?.label ?? `${sender.slice(0, 8)}…`;
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Pressable onPress={() => nav.goBack()} hitSlop={12}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Shared with me</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        {playPath ? (
          <View style={styles.playerBox}>
            <View style={styles.playerFrame}>
              <Video
                source={{ uri: 'file://' + playPath }}
                style={StyleSheet.absoluteFill}
                paused={!playing}
                controls
                resizeMode="contain"
                onError={(e) => setErr({ code: 'PLAYER', message: JSON.stringify(e) })}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: spacing[2] }}>
              <Pressable
                onPress={() => setPlaying((p) => !p)}
                style={[styles.btn, styles.btnPrimary, { flex: 1 }]}
              >
                <Text style={styles.btnPrimaryText}>{playing ? '⏸ Pause' : '▶ Play'}</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  const old = playPath;
                  setPlayPath(null);
                  setPlaying(false);
                  try { await deleteFile(old); } catch {}
                }}
                style={[styles.btn]}
              >
                <Text style={styles.btnText}>✕ Close</Text>
              </Pressable>
            </View>
            <SaveToPhotosButton filePath={playPath} />
          </View>
        ) : null}

        {steps.length > 0 ? (
          <>
            <Text style={styles.h2}>Steps</Text>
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
          </>
        ) : null}

        {err ? (
          <View style={styles.errBox}>
            <Text style={styles.errCode}>{err.code ?? '(no code)'}</Text>
            <Text style={styles.errMsg}>{err.message ?? '(no message)'}</Text>
          </View>
        ) : null}

        <Pressable
          onPress={refresh}
          disabled={refreshing}
          style={[styles.btn, refreshing && { opacity: 0.4 }]}
        >
          <Text style={styles.btnText}>{refreshing ? '…' : '↻ Refresh'}</Text>
        </Pressable>

        <Text style={styles.h2}>Videos ({videos.length})</Text>
        {videos.length === 0 ? (
          <Text style={styles.dim}>—</Text>
        ) : (
          <View style={styles.card}>
            {videos.map((v) => (
              <View key={v.video_id} style={styles.videoRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.videoSender}>
                    from {labelForSender(v.sender_pubkey)}
                  </Text>
                  <Text style={styles.videoMeta}>
                    {v.video_id.slice(0, 12)}…
                    {v.uploaded_at ? ` · ${new Date(v.uploaded_at).toLocaleString()}` : ''}
                  </Text>
                </View>
                <Pressable
                  onPress={() => onPlay(v.video_id)}
                  disabled={!!busy}
                  style={[styles.playBtn, !!busy && { opacity: 0.4 }]}
                >
                  <Text style={styles.playBtnText}>
                    {busy === v.video_id ? '…' : '▶ Play'}
                  </Text>
                </Pressable>
              </View>
            ))}
          </View>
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
    gap: spacing[2],
  },
  btn: {
    backgroundColor: colors.elevated,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    alignItems: 'center',
  },
  btnText: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
  btnPrimary: { backgroundColor: '#0A84FF', borderColor: '#0A84FF' },
  btnPrimaryText: { color: '#fff', fontFamily: fonts.body, fontSize: 14 },
  videoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing[2],
    gap: spacing[2],
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  videoSender: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
  videoMeta: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11 },
  playBtn: {
    backgroundColor: colors.elevated,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing[2],
    paddingVertical: 6,
  },
  playBtnText: { color: colors.text1, fontFamily: fonts.body, fontSize: 12 },
  stepRow: { flexDirection: 'row', gap: spacing[2], alignItems: 'flex-start' },
  stepIcon: { color: colors.text1, fontFamily: fonts.mono, fontSize: 14, width: 16 },
  stepLabel: { color: colors.text1, fontFamily: fonts.body, fontSize: 13 },
  stepDetail: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11, marginTop: 2 },
  playerBox: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing[3],
    gap: spacing[2],
  },
  playerFrame: {
    aspectRatio: 9 / 16,
    backgroundColor: '#000',
    borderRadius: 8,
    overflow: 'hidden',
  },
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
