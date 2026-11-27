import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import {
  useCameraPermission,
  useMicrophonePermission,
} from 'react-native-vision-camera';
import Video from 'react-native-video';
import { SaveToPhotosButton } from '../../components/SaveToPhotosButton';
import { colors, fonts, spacing } from '@bystander/tokens';
import { concatFiles, deleteFile, tempPath } from '../../crypto/cryptoCore';
import {
  configure,
  teardown,
  startRecording as nativeStartRecording,
  stopRecording as nativeStopRecording,
  subscribeSegmentReady,
  type SegmentEvent,
} from '../../streaming/segmentedRecorder';
import { SegmentedRecorderPreview } from '../../streaming/SegmentedRecorderPreview';
import {
  StreamUploader,
  type UploaderState,
} from '../../streaming/streamUploader';

type Status = 'idle' | 'recording' | 'draining' | 'finalized' | 'error';

export default function CameraTestScreen() {
  const nav = useNavigation();
  const { hasPermission: hasCam, requestPermission: requestCam } = useCameraPermission();
  const { hasPermission: hasMic, requestPermission: requestMic } = useMicrophonePermission();

  const [configured, setConfigured] = useState(false);
  const [status, setStatus] = useState<Status>('idle');
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState(0);
  const [uploaderState, setUploaderState] = useState<UploaderState | null>(null);
  const [assembledPath, setAssembledPath] = useState<string | null>(null);
  const [assembling, setAssembling] = useState(false);
  const [playing, setPlaying] = useState(false);

  const uploaderRef = useRef<StreamUploader | null>(null);
  const localSegmentsRef = useRef<SegmentEvent[]>([]);
  const segmentSubRef = useRef<(() => void) | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<number | null>(null);

  const askPermissions = useCallback(async () => {
    if (!hasCam) await requestCam();
    if (!hasMic) await requestMic();
  }, [hasCam, hasMic, requestCam, requestMic]);

  useEffect(() => {
    askPermissions();
  }, [askPermissions]);

  // Configure the recorder session once permissions are granted.
  useEffect(() => {
    if (!hasCam || !hasMic || configured) return;
    configure()
      .then(() => setConfigured(true))
      .catch((e) => setErrMsg(`configure: ${e?.message ?? String(e)}`));
  }, [hasCam, hasMic, configured]);

  // Tear down on unmount.
  useEffect(() => {
    return () => {
      stopTimer();
      segmentSubRef.current?.();
      teardown().catch(() => {});
      if (assembledPath) deleteFile(assembledPath).catch(() => {});
    };
  }, [assembledPath]);

  const stopTimer = () => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    startedAtRef.current = null;
  };

  const onStart = async () => {
    if (!configured) {
      setErrMsg('recorder not configured yet');
      return;
    }
    setErrMsg(null);
    setUploaderState(null);
    setAssembledPath(null);
    setPlaying(false);
    setDurationMs(0);
    localSegmentsRef.current = [];

    // Local segment listener — used after stop to assemble plaintext for
    // playback / Save to Photos.
    segmentSubRef.current?.();
    segmentSubRef.current = subscribeSegmentReady((e) => {
      localSegmentsRef.current.push(e);
    });

    // Spin up the streaming uploader BEFORE startRecording so it's already
    // subscribed to SegmentReady when the first segment fires.
    const uploader = new StreamUploader();
    uploaderRef.current = uploader;
    uploader.subscribe(setUploaderState);
    try {
      await uploader.start();
    } catch (e: any) {
      setErrMsg(`uploader start: ${e?.message ?? String(e)}`);
      uploaderRef.current = null;
      segmentSubRef.current?.();
      segmentSubRef.current = null;
      return;
    }

    try {
      await nativeStartRecording(2);
      setStatus('recording');
      startedAtRef.current = Date.now();
      tickRef.current = setInterval(() => {
        if (startedAtRef.current) {
          setDurationMs(Date.now() - startedAtRef.current);
        }
      }, 100);
    } catch (e: any) {
      setErrMsg(`startRecording: ${e?.message ?? String(e)}`);
      setStatus('error');
    }
  };

  const onStop = async () => {
    stopTimer();
    setStatus('draining');
    try {
      await nativeStopRecording();
    } catch (e: any) {
      setErrMsg(`stopRecording: ${e?.message ?? String(e)}`);
    }

    const uploader = uploaderRef.current;
    if (uploader) {
      try {
        await uploader.stop();
        const s = uploader.getState();
        setStatus(s.finalized ? 'finalized' : 'error');
        if (!s.finalized && s.finalizeError) {
          setErrMsg(`finalize: ${s.finalizeError}`);
        }
      } catch (e: any) {
        setErrMsg(`uploader stop: ${e?.message ?? String(e)}`);
        setStatus('error');
      }
    }

    // Stop watching for new segments — we have the full local list now.
    segmentSubRef.current?.();
    segmentSubRef.current = null;

    // Assemble local plaintext for in-app playback.
    await assembleLocalPlayback();
  };

  const assembleLocalPlayback = async () => {
    setAssembling(true);
    try {
      const segs = localSegmentsRef.current;
      const init = segs.find((e) => e.segmentType === 'init');
      const media = segs
        .filter((e) => e.segmentType === 'media')
        .sort((a, b) => a.index - b.index);
      if (!init || media.length === 0) return;
      const out = await tempPath('.assembled.mp4');
      await concatFiles([init.path, ...media.map((m) => m.path)], out);
      setAssembledPath(out);
    } catch (e: any) {
      setErrMsg(`assemble: ${e?.message ?? String(e)}`);
    } finally {
      setAssembling(false);
    }
  };

  if (!hasCam || !hasMic) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <Header title="Record" onBack={() => nav.goBack()} />
        <View style={styles.center}>
          <Text style={styles.dim}>Camera or microphone permission missing.</Text>
          <Pressable onPress={askPermissions} style={styles.btn}>
            <Text style={styles.btnText}>Request permissions</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const recording = status === 'recording';
  const draining = status === 'draining';

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Header title="Record" onBack={() => nav.goBack()} />

      <View style={styles.preview}>
        <SegmentedRecorderPreview style={StyleSheet.absoluteFill} />
        {recording ? (
          <View style={styles.recBadge}>
            <View style={styles.recDot} />
            <Text style={styles.recText}>REC {(durationMs / 1000).toFixed(1)}s</Text>
          </View>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.controls}>
        {!recording && !draining ? (
          <Pressable
            onPress={onStart}
            disabled={!configured}
            style={[styles.bigBtn, styles.startBtn, !configured && { opacity: 0.4 }]}
          >
            <Text style={styles.bigBtnText}>● Record</Text>
          </Pressable>
        ) : null}

        {recording ? (
          <Pressable onPress={onStop} style={[styles.bigBtn, styles.stopBtn]}>
            <Text style={styles.bigBtnText}>■ Stop</Text>
          </Pressable>
        ) : null}

        {draining ? (
          <View style={[styles.bigBtn, styles.drainBtn]}>
            <Text style={styles.bigBtnText}>uploading remaining…</Text>
          </View>
        ) : null}

        {uploaderState ? <UploaderPanel state={uploaderState} /> : null}

        {status === 'finalized' && assembledPath ? (
          <View style={styles.playerBox}>
            <Text style={styles.h2}>Local playback</Text>
            <View style={styles.playerFrame}>
              <Video
                source={{ uri: 'file://' + assembledPath }}
                style={StyleSheet.absoluteFill}
                paused={!playing}
                controls
                resizeMode="contain"
                onError={(e) => setErrMsg(`player: ${JSON.stringify(e)}`)}
              />
            </View>
            <Pressable
              onPress={() => setPlaying((p) => !p)}
              style={[styles.bigBtn, styles.playBtn]}
            >
              <Text style={styles.bigBtnText}>{playing ? '⏸ Pause' : '▶ Play'}</Text>
            </Pressable>
            <SaveToPhotosButton filePath={assembledPath} />
          </View>
        ) : null}

        {status === 'finalized' && !assembledPath && !assembling ? (
          <Text style={styles.dim}>upload finalized — no local playback (no segments).</Text>
        ) : null}

        {errMsg ? (
          <View style={styles.errBox}>
            <Text style={styles.errMsg}>{errMsg}</Text>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function UploaderPanel({ state }: { state: UploaderState }) {
  const done = state.segments.filter((s) => s.status === 'done').length;
  const failed = state.segments.filter((s) => s.status === 'failed').length;
  const pending = state.segments.length - done - failed;

  return (
    <>
      <Text style={styles.h2}>Stream upload</Text>
      <View style={styles.card}>
        <Row label="video_id">
          <Text style={styles.mono} selectable numberOfLines={1}>
            {state.videoId ?? '—'}
          </Text>
        </Row>
        <Row label="segments">
          <Text style={styles.mono}>
            {done} done · {pending} pending · {failed} failed
          </Text>
        </Row>
        <Row label="finalize">
          <Text style={styles.mono}>
            {state.finalized
              ? '✓ finalized'
              : state.finalizing
                ? 'finalizing…'
                : state.finalizeError
                  ? `failed: ${state.finalizeError}`
                  : '—'}
          </Text>
        </Row>
      </View>
      {state.segments.length > 0 ? (
        <View style={styles.card}>
          {state.segments.slice(-8).reverse().map((s) => (
            <View key={`${s.type}-${s.index}`} style={styles.segRow}>
              <Text style={styles.segIndex}>
                {s.type === 'init' ? 'init' : `#${s.index}`}
              </Text>
              <Text style={styles.segBytes}>
                {s.status}
                {s.attempts > 1 ? ` (try ${s.attempts})` : ''}
              </Text>
              <Text style={styles.segPath} numberOfLines={1}>
                {s.error ?? (s.bytesCiphertext ? `${s.bytesCiphertext.toLocaleString()} B` : '')}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </>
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

function Header({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={12}>
        <Text style={styles.back}>← Back</Text>
      </Pressable>
      <Text style={styles.title}>{title}</Text>
    </View>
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
  preview: {
    height: 280,
    margin: spacing[4],
    backgroundColor: '#000',
    borderRadius: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  recBadge: {
    position: 'absolute',
    top: spacing[3],
    left: spacing[3],
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#FF3B30' },
  recText: { color: '#fff', fontFamily: fonts.mono, fontSize: 12 },
  controls: { padding: spacing[4], gap: spacing[3] },
  bigBtn: {
    paddingVertical: spacing[4],
    borderRadius: 14,
    alignItems: 'center',
  },
  startBtn: { backgroundColor: '#34C759' },
  stopBtn: { backgroundColor: '#FF3B30' },
  drainBtn: { backgroundColor: '#0A84FF', opacity: 0.6 },
  playBtn: { backgroundColor: '#0A84FF', marginTop: spacing[2] },
  bigBtnText: { color: '#fff', fontFamily: fonts.body, fontSize: 18 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing[3],
    gap: spacing[2],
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
  mono: { color: colors.text1, fontFamily: fonts.mono, fontSize: 12 },
  h2: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  dim: { color: colors.text3, fontFamily: fonts.body, fontSize: 13 },
  segRow: { flexDirection: 'row', gap: spacing[2], alignItems: 'center' },
  segIndex: { color: colors.text1, fontFamily: fonts.mono, fontSize: 12, width: 56 },
  segBytes: { color: colors.text2, fontFamily: fonts.mono, fontSize: 11, width: 110 },
  segPath: { color: colors.text3, fontFamily: fonts.mono, fontSize: 10, flex: 1 },
  playerBox: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: spacing[3],
    gap: spacing[2],
  },
  playerFrame: {
    aspectRatio: 16 / 9,
    backgroundColor: '#000',
    borderRadius: 8,
    overflow: 'hidden',
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing[3] },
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
  },
  errMsg: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
});
