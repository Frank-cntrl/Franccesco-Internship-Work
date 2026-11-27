import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@bystander/tokens';

function fmt(totalSec: number) {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = Math.floor(totalSec % 60);
  return [h, m, s].map((n) => n.toString().padStart(2, '0')).join(':');
}

export function TimecodeHUD({ seconds, bytes }: { seconds: number; bytes: number }) {
  const mb = (bytes / 1_000_000).toFixed(1);
  return (
    <View style={styles.row}>
      <View style={[styles.dot]} />
      <Text style={styles.time}>{fmt(seconds)}</Text>
      <Text style={styles.bytes}>{mb} MB secured</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.rec },
  time: { color: colors.text1, fontFamily: fonts.mono, fontSize: 14 },
  bytes: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11, marginLeft: 8 },
});
