import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { Check } from '../../components/icons/Check';
import type { ContactsStackParamList } from '../../navigation/types';

export default function Contact_7Screen() {
  const nav = useNavigation<NativeStackNavigationProp<ContactsStackParamList>>();
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.top}>
        <View style={styles.iconWrap}>
          <Check size={28} color={colors.secured} />
        </View>
        <Text style={styles.title}>Archived</Text>
        <Text style={styles.body}>
          The evidence is stored in your secured library and a signed copy has been delivered to
          the selected recipients. You can revisit it any time from Incidents.
        </Text>
      </View>
      <Pressable onPress={() => nav.goBack()} style={styles.primary}>
        <Text style={styles.primaryText}>Done</Text>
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
    backgroundColor: colors.securedDim,
    alignItems: 'center',
    justifyContent: 'center',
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
