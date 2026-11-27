import React from 'react';
import { FlatList, StyleSheet, Text, View, Pressable } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import { mockContacts } from '../../mocks/fixtures';
import { Check } from '../../components/icons/Check';

export default function SharedScreen() {
  const nav = useNavigation<any>();
  return (
    <SafeAreaView style={styles.root}>
      <Text style={styles.title}>Notifying your contacts</Text>
      <Text style={styles.sub}>They'll receive a link to watch live and a copy after.</Text>
      <FlatList
        data={mockContacts}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ gap: 8, marginTop: 20 }}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={styles.name}>{item.name}</Text>
            <View style={styles.check}>
              <Check size={16} color={colors.secured} />
            </View>
          </View>
        )}
      />
      <Pressable onPress={() => nav.navigate('Incidents')} style={styles.done}>
        <Text style={styles.doneText}>Done</Text>
      </Pressable>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[6] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 24 },
  sub: { color: colors.text2, fontFamily: fonts.body, fontSize: 14, marginTop: 6 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  name: { color: colors.text1, fontFamily: fonts.body, fontSize: 14 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(16,185,129,0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  done: {
    marginTop: 16,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: colors.elevated,
  },
  doneText: { color: colors.text1, fontFamily: fonts.body, fontSize: 15, fontWeight: '600' },
});
