import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { Viewfinder } from '../../components/Viewfinder';
import { SecuredBadge } from '../../components/SecuredBadge';
import { mockContacts, mockIncidents } from '../../mocks/fixtures';
import type { ContactsStackParamList } from '../../navigation/types';

export default function Contact_5Screen() {
  const nav = useNavigation<NativeStackNavigationProp<ContactsStackParamList>>();
  const contact = mockContacts[0]!;
  const incident = mockIncidents[0]!;
  const mins = Math.floor(incident.durationSec / 60);
  const secs = incident.durationSec % 60;
  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.viewfinder}>
        <Viewfinder />
      </View>
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={styles.title}>{incident.title}</Text>
        <View style={styles.badgeRow}>
          <SecuredBadge />
          <SecuredBadge label="C2PA signed" />
        </View>
        <View style={styles.card}>
          <Row k="Source" v={`${contact.name}'s device`} />
          <Row k="Captured" v={new Date(incident.recordedAt).toLocaleString()} />
          <Row k="Duration" v={`${mins}m ${secs}s`} />
          <Row k="Location" v={incident.location} />
          <Row k="Signed by" v="Witness keystore · Ed25519" />
        </View>
        <Text style={styles.note}>
          Provenance chain verified. This recording has not been modified since capture.
        </Text>
      </ScrollView>
      <View style={styles.footer}>
        <Pressable onPress={() => nav.navigate('Contact_6')} style={styles.primary}>
          <Text style={styles.primaryText}>Forward</Text>
        </Pressable>
      </View>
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
  body: { padding: spacing[4], gap: spacing[3] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 22 },
  badgeRow: { flexDirection: 'row', gap: spacing[2], flexWrap: 'wrap' },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 12,
    padding: spacing[4],
    gap: spacing[2],
  },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing[3] },
  k: { color: colors.text3, fontFamily: fonts.mono, fontSize: 12 },
  v: { color: colors.text1, fontFamily: fonts.mono, fontSize: 12, flexShrink: 1, textAlign: 'right' },
  note: { color: colors.text3, fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  footer: { padding: spacing[4] },
  primary: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: colors.text1,
  },
  primaryText: { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: colors.bg },
});
