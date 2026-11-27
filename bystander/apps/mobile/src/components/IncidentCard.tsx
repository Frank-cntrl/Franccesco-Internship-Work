import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { SecuredBadge } from './SecuredBadge';
import type { MockIncident } from '../mocks/fixtures';

export function IncidentCard({
  incident,
  onPress,
}: {
  incident: MockIncident;
  onPress: () => void;
}) {
  const mins = Math.floor(incident.durationSec / 60);
  const secs = incident.durationSec % 60;
  return (
    <Pressable onPress={onPress} style={styles.card}>
      <Text style={styles.title} numberOfLines={1}>
        {incident.title}
      </Text>
      <Text style={styles.meta}>
        {new Date(incident.recordedAt).toLocaleString()} · {mins}m {secs}s · {incident.location}
      </Text>
      <View style={{ marginTop: spacing[2] }}>
        <SecuredBadge label={incident.uploadStatus === 'uploading' ? 'Uploading…' : 'Secured'} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing[4],
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: spacing[1],
  },
  title: { color: colors.text1, fontFamily: fonts.body, fontSize: 15, fontWeight: '600' },
  meta: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11 },
});
