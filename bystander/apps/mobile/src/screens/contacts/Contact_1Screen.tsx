import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { mockContacts } from '../../mocks/fixtures';
import type { ContactsStackParamList } from '../../navigation/types';

export default function Contact_1Screen() {
  const nav = useNavigation<NativeStackNavigationProp<ContactsStackParamList>>();
  const contact = mockContacts[0]!;
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.top}>
        <Text style={styles.eyebrow}>LIVE NOW</Text>
        <Text style={styles.title}>{contact.name} is recording</Text>
        <Text style={styles.body}>
          You can watch live now or acknowledge the alert and review the full video once it has
          been secured.
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable onPress={() => nav.navigate('Contact_2')} style={styles.primary}>
          <Text style={styles.primaryText}>Watch live</Text>
        </Pressable>
        <Pressable onPress={() => nav.navigate('Contact_3')} style={styles.secondary}>
          <Text style={styles.secondaryText}>Acknowledge later</Text>
        </Pressable>
      </View>
    </SafeAreaView>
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
    color: colors.rec,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1.5,
    fontWeight: '700',
  },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 28, lineHeight: 34 },
  body: { color: colors.text2, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  actions: { gap: spacing[2] },
  primary: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: colors.text1,
  },
  primaryText: { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: colors.bg },
  secondary: { paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  secondaryText: { fontFamily: fonts.body, fontSize: 14, color: colors.text2 },
});
