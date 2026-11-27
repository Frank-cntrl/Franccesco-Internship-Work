import React, { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { saveVideoToPhotos } from '../util/saveToPhotos';

type Props = {
  /** Plaintext video file path on disk (with or without file:// prefix). */
  filePath: string;
  /** Optional style override for layout. */
  style?: any;
};

/**
 * Reusable "Save to Photos" button. Drop next to a Video element after the
 * file is decrypted. Disabled while saving and shows ✓ Saved on success.
 */
export function SaveToPhotosButton({ filePath, style }: Props) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const onPress = async () => {
    setBusy(true);
    setErr(null);
    try {
      await saveVideoToPhotos(filePath);
      setDone(true);
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  const label = busy ? '…' : done ? '✓ Saved to Photos' : err ? `Failed (${err.slice(0, 40)})` : '⬇ Save to Photos';

  return (
    <Pressable
      onPress={onPress}
      disabled={busy || done}
      style={[styles.btn, (busy || done) && { opacity: 0.6 }, style]}
    >
      <Text style={styles.btnText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    backgroundColor: colors.elevated,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
    alignItems: 'center',
  },
  btnText: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
});
