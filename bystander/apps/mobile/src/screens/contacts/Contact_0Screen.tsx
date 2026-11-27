import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { Bell } from '../../components/icons/Bell';
import { mockContacts } from '../../mocks/fixtures';
import type { ContactsStackParamList } from '../../navigation/types';

export default function Contact_0Screen() {
  const nav = useNavigation<NativeStackNavigationProp<ContactsStackParamList>>();
  const contact = mockContacts[0]!;
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.top}>
        <View style={styles.iconWrap}>
          <Bell size={28} color={colors.rec} />
        </View>
        <Text style={styles.eyebrow}>WITNESS ALERT</Text>
        <Text style={styles.title}>Someone you know needs help</Text>
        <Text style={styles.body}>
          {contact.name} ({contact.relation}) just started recording and added you as a trusted
          contact.
        </Text>
      </View>
      <Pressable onPress={() => nav.navigate('Contact_1')} style={styles.primary}>
        <Text style={styles.primaryText}>Watch live</Text>
      </Pressable>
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
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(239,68,68,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    color: colors.rec,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1.5,
    fontWeight: '700',
  },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 28, lineHeight: 34 },
  body: { color: colors.text2, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  primary: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: colors.text1,
  },
  primaryText: { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: colors.bg },
});
