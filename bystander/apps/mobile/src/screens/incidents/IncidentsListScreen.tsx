import React from 'react';
import { FlatList, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, fonts, spacing } from '@bystander/tokens';
import { mockIncidents } from '../../mocks/fixtures';
import { IncidentCard } from '../../components/IncidentCard';

export default function IncidentsListScreen() {
  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <Text style={styles.h1}>Incidents</Text>
      <FlatList
        data={mockIncidents}
        keyExtractor={(i) => i.id}
        contentContainerStyle={{ padding: spacing[4], gap: spacing[3] }}
        renderItem={({ item }) => <IncidentCard incident={item} onPress={() => {}} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  h1: { color: colors.text1, fontFamily: fonts.display, fontSize: 26, padding: spacing[4] },
});
