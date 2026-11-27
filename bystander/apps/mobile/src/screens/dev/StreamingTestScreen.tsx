import React, { useEffect, useRef, useState } from 'react';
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
import { colors, fonts, spacing } from '@bystander/tokens';
import {
  configure,
  teardown,
  startRecording,
  stopRecording,
  subscribeSegmentReady,
  type SegmentEvent,
} from '../../streaming/segmentedRecorder';
import { SegmentedRecorderPreview } from '../../streaming/SegmentedRecorderPreview';
import Video from 'react-native-video';
import { SaveToPhotosButton } from '../../components/SaveToPhotosButton';
import { concatFiles, deleteFile, tempPath } from '../../crypto/cryptoCore';
import { StreamUploader, type UploaderState } from '../../streaming/streamUploader';

export default function StreamingTestScreen() {
  const nav = useNavigation();
  const { hasPermission: hasCam, requestPermission: requestCam } = useCameraPermission();
  const { hasPermission: hasMic, requestPermission: requestMic } = useMicrophonePermission();

  const [configured, setConfigured] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingId, setRecordingId] = useState<string | null>(null);
  const [segments, setSegments] = useState<SegmentEvent[]>([]);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState(0);
  const [assembledPath, setAssembledPath] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [assembling, setAssembling] = useState(false);
  const [streamMode, setStreamMode] = useState(false);
  const [uploaderState, setUploaderState] = useState<UploaderState | null>(null);
  const uploaderRef = useRef<StreamUploader | null>(null);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAtRef = useRef<number | null>(null);

  // Permissions
  useEffect(() => {
    if (!hasCam) requestCam();
    if (!hasMic) requestMic();
  }, [hasCam, hasMic, requestCam, requestMic]);

  // Configure session once permissions granted
  useEffect(() => {
    if (!hasCam || !hasMic || configured) return;
    configure()
      .then(() => setConfigured(true))
      .catch((e) => setErrMsg(e?.message ?? String(e)));
  }, [hasCam, hasMic, configured]);

  // Subscribe to segment events for the lifetime of the screen
  useEffect(() => {
    return subscribeSegmentReady((e) => {
      setSegments((prev) => [...prev, e]);
    });
  }, []);

  // Tear down session on unmount
  useEffect(() => {
    return () => {
      teardown().catch(() => {});
      stopTimer();
    };
  }, []);

  const stopTimer = () => {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    startedAtRef.current = null;
  };

  const onStart = async () => {
    setErrMsg(null);
    setSegments([]);
    setRecordingId(null);
    setDurationMs(0);
    setUploaderState(null);
    try {
      // The uploader needs to know the recordingId to filter segment events,
      // but the recordingId is generated inside startRecording. So: start the
      // recorder first, capture the id, then prime the uploader. Segments
      // emitted in the tiny window between the two will still be handled
      // because subscribe is called before any media segment lands (the very
      // first segment is the init, which only arrives after camera startup —
      // typically tens of ms).
      const id = await startRecording(2);
      setRecordingId(id);
      if (streamMode) {
        const uploader = new StreamUploader();
        uploaderRef.current = uploader;
        uploader.subscribe(setUploaderState);
        try {
          await uploader.start();
        } catch (e: any) {
          setErrMsg(`uploader start: ${e?.message ?? String(e)}`);
        }
      }
      setRecording(true);
      startedAtRef.current = Date.now();
      tickRef.current = setInterval(() => {
        if (startedAtRef.current) setDurationMs(Date.now() - startedAtRef.current);
      }, 100);
    } catch (e: any) {
      setErrMsg(e?.message ?? String(e));
    }
  };

  const onStop = async () => {
    stopTimer();
    try {
      await stopRecording();
    } catch (e: any) {
      setErrMsg(e?.message ?? String(e));
    } finally {
      setRecording(false);
    }
    const uploader = uploaderRef.current;
    if (uploader) {
      try {
        await uploader.stop();
      } catch (e: any) {
        setErrMsg(`uploader stop: ${e?.message ?? String(e)}`);
      }
    }
  };

  const onAssemble = async () => {
    setErrMsg(null);
    setAssembling(true);
    setPlaying(false);
    try {
      // Cleanup any prior assembled file.
      if (assembledPath) {
        try { await deleteFile(assembledPath); } catch {}
      }
      const init = segments.find((e) => e.segmentType === 'init');
      const media = segments
        .filter((e) => e.segmentType === 'media')
        .sort((a, b) => a.index - b.index);
      if (!init) throw new Error('no init segment yet');
      if (media.length === 0) throw new Error('no media segments yet');
      const out = await tempPath('.assembled.mp4');
      await concatFiles([init.path, ...media.map((m) => m.path)], out);
      setAssembledPath(out);
      setPlaying(true);
    } catch (e: any) {
      setErrMsg(e?.message ?? String(e));
    } finally {
      setAssembling(false);
    }
  };

  // Cleanup assembled file on unmount.
  useEffect(() => {
    return () => {
      if (assembledPath) {
        deleteFile(assembledPath).catch(() => {});
      }
    };
  }, [assembledPath]);

  if (!hasCam || !hasMic) {
    return (
      <SafeAreaView style={styles.root} edges={['top']}>
        <Header title="Streaming" onBack={() => nav.goBack()} />
        <View style={styles.center}>
          <Text style={styles.dim}>Camera or microphone permission missing.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const totalBytes = segments.reduce((s, e) => s + e.bytes, 0);
  const initSeg = segments.find((e) => e.segmentType === 'init');
  const mediaCount = segments.filter((e) => e.segmentType === 'media').length;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Header title="Streaming" onBack={() => nav.goBack()} />

      <View style={styles.previewWrap}>
        <SegmentedRecorderPreview style={StyleSheet.absoluteFill} />
        {recording ? (
          <View style={styles.recBadge}>
            <View style={styles.recDot} />
            <Text style={styles.recText}>REC {(durationMs / 1000).toFixed(1)}s</Text>
          </View>
        ) : null}
      </View>

      <ScrollView contentContainerStyle={styles.body}>
        <View style={styles.actions}>
          <Pressable
            onPress={() => setStreamMode((m) => !m)}
            disabled={recording}
            style={[
              styles.toggle,
              streamMode && styles.toggleOn,
              recording && { opacity: 0.4 },
            ]}
          >
            <Text style={styles.toggleText}>
              {streamMode ? '☁︎ Stream upload: ON' : '☁︎ Stream upload: OFF'}
            </Text>
          </Pressable>

          {!recording ? (
            <Pressable
              onPress={onStart}
              disabled={!configured}
              style={[styles.bigBtn, styles.startBtn, !configured && { opacity: 0.4 }]}
            >
              <Text style={styles.bigBtnText}>● Start streaming</Text>
            </Pressable>
          ) : (
            <Pressable onPress={onStop} style={[styles.bigBtn, styles.stopBtn]}>
              <Text style={styles.bigBtnText}>■ Stop</Text>
            </Pressable>
          )}
        </View>

        {uploaderState ? (
          <UploaderPanel state={uploaderState} />
        ) : null}

        {!recording && segments.filter((e) => e.segmentType === 'media').length > 0 ? (
          <Pressable
            onPress={onAssemble}
            disabled={assembling}
            style={[styles.bigBtn, styles.assembleBtn, assembling && { opacity: 0.4 }]}
          >
            <Text style={styles.bigBtnText}>
              {assembling ? '…' : '▶ Assemble + play'}
            </Text>
          </Pressable>
        ) : null}

        {assembledPath ? (
          <View style={styles.playerBox}>
            <Text style={styles.h2}>Playback</Text>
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
              style={[styles.bigBtn, styles.assembleBtn]}
            >
              <Text style={styles.bigBtnText}>{playing ? '⏸ Pause' : '▶ Play'}</Text>
            </Pressable>
            <SaveToPhotosButton filePath={assembledPath} />
          </View>
        ) : null}

        <Text style={styles.h2}>Stats</Text>
        <View style={styles.card}>
          <Row label="recording_id">
            <Text style={styles.mono} selectable>{recordingId ?? '—'}</Text>
          </Row>
          <Row label="init segment">
            <Text style={styles.mono}>{initSeg ? `${initSeg.bytes.toLocaleString()} B` : '—'}</Text>
          </Row>
          <Row label="media segments">
            <Text style={styles.mono}>{mediaCount}</Text>
          </Row>
          <Row label="total bytes">
            <Text style={styles.mono}>{totalBytes.toLocaleString()}</Text>
          </Row>
        </View>

        <Text style={styles.h2}>Segments ({segments.length})</Text>
        {segments.length === 0 ? (
          <Text style={styles.dim}>—</Text>
        ) : (
          <View style={styles.card}>
            {segments.slice(-20).reverse().map((s, i) => (
              <View key={`${s.segmentType}-${s.index}-${i}`} style={styles.segRow}>
                <Text style={styles.segIndex}>
                  {s.segmentType === 'init' ? 'init' : `#${s.index}`}
                </Text>
                <Text style={styles.segBytes}>{s.bytes.toLocaleString()} B</Text>
                <Text style={styles.segPath} numberOfLines={1}>{tail(s.path)}</Text>
              </View>
            ))}
          </View>
        )}

        <Text style={styles.h2}>Error</Text>
        {errMsg ? (
          <View style={styles.errBox}>
            <Text style={styles.errMsg}>{errMsg}</Text>
          </View>
        ) : (
          <Text style={styles.dim}>—</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function tail(path: string): string {
  const i = path.lastIndexOf('/');
  return i >= 0 ? path.slice(i + 1) : path;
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

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowValue}>{children}</View>
    </View>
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
          <Text style={styles.mono} selectable>{state.videoId ?? '—'}</Text>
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
          {state.segments.slice(-10).reverse().map((s) => (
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
  previewWrap: {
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
  body: { padding: spacing[4], gap: spacing[3] },
  actions: { gap: spacing[2] },
  bigBtn: {
    paddingVertical: spacing[4],
    borderRadius: 14,
    alignItems: 'center',
  },
  startBtn: { backgroundColor: '#34C759' },
  stopBtn: { backgroundColor: '#FF3B30' },
  assembleBtn: { backgroundColor: '#0A84FF' },
  toggle: {
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[3],
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
  },
  toggleOn: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  toggleText: { color: colors.text1, fontFamily: fonts.mono, fontSize: 12 },
  bigBtnText: { color: '#fff', fontFamily: fonts.body, fontSize: 18 },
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
  segRow: {
    flexDirection: 'row',
    gap: spacing[2],
    alignItems: 'center',
  },
  segIndex: {
    color: colors.text1,
    fontFamily: fonts.mono,
    fontSize: 12,
    width: 56,
  },
  segBytes: {
    color: colors.text2,
    fontFamily: fonts.mono,
    fontSize: 11,
    width: 80,
  },
  segPath: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 10,
    flex: 1,
  },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  errBox: {
    backgroundColor: 'rgba(255,59,48,0.08)',
    borderColor: '#FF3B30',
    borderWidth: 1,
    borderRadius: 10,
    padding: spacing[3],
  },
  errMsg: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
});
