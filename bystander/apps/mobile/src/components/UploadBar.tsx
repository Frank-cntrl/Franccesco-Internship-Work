import React from 'react';
import { StyleSheet, View, Text } from 'react-native';
import { colors, fonts } from '@bystander/tokens';

export function UploadBar({ progress, label }: { progress: number; label?: string }) {
  const pct = Math.max(0, Math.min(1, progress));
  return (
    <View style={styles.root}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct * 100}%` }]} />
      </View>
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { width: '100%' },
  track: {
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.elevated,
    overflow: 'hidden',
  },
  fill: { height: 4, backgroundColor: colors.secured },
  label: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    marginTop: 6,
  },
});
