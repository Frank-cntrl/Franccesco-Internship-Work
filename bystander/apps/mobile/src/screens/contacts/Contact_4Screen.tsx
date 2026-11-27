import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { SecuredBadge } from '../../components/SecuredBadge';
import { mockContacts, mockIncidents } from '../../mocks/fixtures';
import type { ContactsStackParamList } from '../../navigation/types';

export default function Contact_4Screen() {
  const nav = useNavigation<NativeStackNavigationProp<ContactsStackParamList>>();
  const contact = mockContacts[0]!;
  const incident = mockIncidents[0]!;
  const mins = Math.floor(incident.durationSec / 60);
  const secs = incident.durationSec % 60;
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.top}>
        <Text style={styles.eyebrow}>NEW EVIDENCE FROM {contact.name.toUpperCase()}</Text>
        <Text style={styles.title}>{incident.title}</Text>
        <SecuredBadge />
        <View style={styles.card}>
          <Row k="Recorded" v={new Date(incident.recordedAt).toLocaleString()} />
          <Row k="Duration" v={`${mins}m ${secs}s`} />
          <Row k="Location" v={incident.location} />
        </View>
      </View>
      <Pressable onPress={() => nav.navigate('Contact_5')} style={styles.primary}>
        <Text style={styles.primaryText}>View evidence</Text>
      </Pressable>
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
  root: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing[6],
    justifyContent: 'space-between',
  },
  top: { marginTop: spacing[8], gap: spacing[4] },
  eyebrow: {
    color: colors.text3,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1.5,
    fontWeight: '700',
  },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 26, lineHeight: 32 },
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
  primary: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: colors.text1,
  },
  primaryText: { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: colors.bg },
});
