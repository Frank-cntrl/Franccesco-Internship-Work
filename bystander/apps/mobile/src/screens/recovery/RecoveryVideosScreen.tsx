import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Video from 'react-native-video';
import { SaveToPhotosButton } from '../../components/SaveToPhotosButton';
import { useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { listVideosForPubkey, getVideo, type SharedListedVideo } from '../../api/witnessApi';
import {
  downloadFile,
  readTextFile,
  tempPath,
  decryptFileWithKey,
  deleteFile,
  type RecipientsMetadataV1,
} from '../../crypto/cryptoCore';
import { unwrapKeyWithRawPriv } from '../../crypto/recoveryUnwrap';
import type { RootStackParamList } from '../../navigation/types';

export default function RecoveryVideosScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'RecoveryVideos'>>();
  const { recoveryPub, recoveryPriv } = route.params;

  const [videos, setVideos] = useState<SharedListedVideo[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [playingPath, setPlayingPath] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const res = await listVideosForPubkey(recoveryPub);
        setVideos(res.videos);
      } catch (e: any) {
        setErr(e?.message ?? String(e));
      } finally {
        setLoading(false);
      }
    })();
  }, [recoveryPub]);

  const onPlay = async (videoId: string) => {
    setErr(null);
    setBusyId(videoId);
    let cipherPath = '';
    let metaPath = '';
    let plainPath = '';
    try {
      const got = await getVideo(videoId);
      cipherPath = await tempPath('.dl.enc');
      metaPath = await tempPath('.dl.metadata.json');
      plainPath = await tempPath('.dl.mov');
      const dl1 = await downloadFile(got.video_get_url, cipherPath);
      if (dl1.statusCode !== 200) throw new Error(`download video: HTTP ${dl1.statusCode}`);
      const dl2 = await downloadFile(got.metadata_get_url, metaPath);
      if (dl2.statusCode !== 200) throw new Error(`download metadata: HTTP ${dl2.statusCode}`);
      const metaText = await readTextFile(metaPath);
      const metadata = JSON.parse(metaText) as RecipientsMetadataV1;

      const target = recoveryPub.toLowerCase();
      const entry = metadata.recipients.find(
        (r) => (r.recipient_pubkey || '').toLowerCase() === target,
      );
      if (!entry) throw new Error('recovery key is not a recipient of this video');

      const { keyB64 } = await unwrapKeyWithRawPriv({
        privHex: recoveryPriv,
        peerPubHex: metadata.sender_pubkey,
        wrapNonceB64: entry.wrap_nonce,
        wrappedKeyB64: entry.wrapped_key,
      });

      await decryptFileWithKey({
        ciphertextPath: cipherPath,
        plaintextPath: plainPath,
        keyB64,
        chunkSize: metadata.aes_chunk_size,
      });
      setPlayingPath(plainPath);
    } catch (e: any) {
      setErr(e?.message ?? String(e));
      if (plainPath) try { await deleteFile(plainPath); } catch {}
    } finally {
      for (const p of [cipherPath, metaPath]) {
        if (p) try { await deleteFile(p); } catch {}
      }
      setBusyId(null);
    }
  };

  if (playingPath) {
    return (
      <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
        <Pressable
          onPress={async () => {
            const old = playingPath;
            setPlayingPath(null);
            try { await deleteFile(old); } catch {}
          }}
          hitSlop={12}
          style={{ padding: spacing[3] }}
        >
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Video
          source={{ uri: 'file://' + playingPath }}
          style={{ flex: 1 }}
          controls
          resizeMode="contain"
        />
        <View style={{ padding: spacing[3] }}>
          <SaveToPhotosButton filePath={playingPath} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => nav.goBack()} hitSlop={12}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Found {videos.length} video{videos.length === 1 ? '' : 's'}</Text>
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        {loading ? <Text style={styles.dim}>Loading…</Text> : null}
        {err ? <Text style={styles.err}>{err}</Text> : null}
        {videos.length === 0 && !loading ? (
          <Text style={styles.dim}>
            No videos found for this recovery code. Make sure you typed it correctly.
          </Text>
        ) : null}
        {videos.map((v) => (
          <Pressable
            key={v.video_id}
            onPress={() => onPlay(v.video_id)}
            disabled={busyId !== null}
            style={[styles.row, busyId === v.video_id && { opacity: 0.5 }]}
          >
            <Text style={styles.rowTitle}>{v.video_id.slice(0, 12)}…</Text>
            {v.uploaded_at ? <Text style={styles.rowMeta}>{v.uploaded_at}</Text> : null}
            {busyId === v.video_id ? <Text style={styles.rowMeta}>decrypting…</Text> : null}
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  header: { padding: spacing[4], gap: spacing[2] },
  back: { color: colors.text2, fontFamily: fonts.body, fontSize: 14 },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 22 },
  body: { padding: spacing[4], gap: spacing[2] },
  dim: { color: colors.text3, fontFamily: fonts.body, fontSize: 13 },
  err: { color: '#FF3B30', fontFamily: fonts.mono, fontSize: 12 },
  row: {
    backgroundColor: colors.surface,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing[3],
    gap: 4,
  },
  rowTitle: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
  rowMeta: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11 },
});
