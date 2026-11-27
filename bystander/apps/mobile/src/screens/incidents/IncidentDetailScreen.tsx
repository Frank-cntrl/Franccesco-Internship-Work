import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, spacing } from '@bystander/tokens';
import { Viewfinder } from '../../components/Viewfinder';
import { SecuredBadge } from '../../components/SecuredBadge';
import { mockIncidents } from '../../mocks/fixtures';

export default function IncidentDetailScreen() {
  const incident = mockIncidents[0]!;
  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.viewfinder}>
        <Viewfinder />
      </View>
      <ScrollView contentContainerStyle={{ padding: spacing[4], gap: spacing[3] }}>
        <Text style={styles.title}>{incident.title}</Text>
        <SecuredBadge />
        <View style={styles.card}>
          <Row k="Recorded" v={new Date(incident.recordedAt).toLocaleString()} />
          <Row
            k="Duration"
            v={`${Math.floor(incident.durationSec / 60)}m ${incident.durationSec % 60}s`}
          />
          <Row k="Location" v={incident.location} />
          <Row k="Size" v={`${(incident.bytesTotal / 1_000_000).toFixed(1)} MB`} />
          <Row k="Status" v={incident.uploadStatus} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.k}>{k}</Text>
      <Text style={styles.v}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  viewfinder: { height: 220 },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 22 },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 12,
    padding: spacing[4],
    gap: spacing[2],
  },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  k: { color: colors.text3, fontFamily: fonts.mono, fontSize: 12 },
  v: { color: colors.text1, fontFamily: fonts.mono, fontSize: 12 },
});
