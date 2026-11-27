import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { ChevronRight } from '../../components/icons/ChevronRight';
import type { ContactsStackParamList } from '../../navigation/types';

const destinations = [
  { key: 'attorney', name: 'Atty. Sarah Lin', sub: 'Pacific Legal Aid' },
  { key: 'family', name: 'Maria Hernandez', sub: 'Family · Sister' },
  { key: 'journalist', name: 'Leah Park', sub: 'Journalist · The Bay Sentinel' },
];

export default function Contact_6Screen() {
  const nav = useNavigation<NativeStackNavigationProp<ContactsStackParamList>>();
  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.body}>
        <Text style={styles.title}>Forward evidence</Text>
        <Text style={styles.sub}>
          Share a cryptographically-signed copy. Recipients will see the original provenance.
        </Text>
        <View style={styles.card}>
          {destinations.map((d, i) => (
            <View
              key={d.key}
              style={[styles.row, i < destinations.length - 1 && styles.rowBorder]}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.rowName}>{d.name}</Text>
                <Text style={styles.rowSub}>{d.sub}</Text>
              </View>
              <ChevronRight size={16} color={colors.text3} />
            </View>
          ))}
        </View>
      </View>
      <View style={styles.footer}>
        <Pressable onPress={() => nav.navigate('Contact_7')} style={styles.primary}>
          <Text style={styles.primaryText}>Archive</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, justifyContent: 'space-between' },
  body: { padding: spacing[6], gap: spacing[4], marginTop: spacing[4] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 26 },
  sub: { color: colors.text2, fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 12,
  },
  row: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  rowName: { color: colors.text1, fontFamily: fonts.body, fontSize: 14, fontWeight: '600' },
  rowSub: { color: colors.text3, fontFamily: fonts.mono, fontSize: 11, marginTop: 2 },
  footer: { padding: spacing[6] },
  primary: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: colors.text1,
  },
  primaryText: { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: colors.bg },
});
