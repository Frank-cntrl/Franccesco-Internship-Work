import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { Viewfinder } from '../../components/Viewfinder';
import { TimecodeHUD } from '../../components/TimecodeHUD';
import { mockContacts } from '../../mocks/fixtures';
import type { ContactsStackParamList } from '../../navigation/types';

export default function Contact_2Screen() {
  const nav = useNavigation<NativeStackNavigationProp<ContactsStackParamList>>();
  const contact = mockContacts[0]!;
  return (
    <View style={styles.root}>
      <Viewfinder />
      <SafeAreaView style={styles.overlay}>
        <View style={styles.top}>
          <View style={styles.liveChip}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>LIVE · {contact.name}</Text>
          </View>
          <View style={styles.hudWrap}>
            <TimecodeHUD seconds={47} bytes={12_400_000} />
          </View>
        </View>
        <Pressable onPress={() => nav.navigate('Contact_3')} style={styles.primary}>
          <Text style={styles.primaryText}>Stop watching</Text>
        </Pressable>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  overlay: { flex: 1, padding: spacing[6], justifyContent: 'space-between' },
  top: { gap: spacing[4] },
  liveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: 'rgba(239,68,68,0.18)',
  },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.rec },
  liveText: {
    color: colors.text1,
    fontFamily: fonts.mono,
    fontSize: 11,
    letterSpacing: 1,
    fontWeight: '700',
  },
  hudWrap: { alignSelf: 'flex-start' },
  primary: {
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: colors.text1,
  },
  primaryText: { fontFamily: fonts.body, fontSize: 15, fontWeight: '600', color: colors.bg },
});
