import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { SecuredBadge } from '../../components/SecuredBadge';
import type { RecordStackParamList } from '../../navigation/types';

export default function SecuredScreen() {
  const nav = useNavigation<NativeStackNavigationProp<RecordStackParamList>>();
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.center}>
        <SecuredBadge label="Secured" />
        <Text style={styles.title}>Your recording is safe.</Text>
        <Text style={styles.sub}>
          It can't be erased by taking your phone. It's time-stamped, location-stamped, and
          cryptographically sealed.
        </Text>
      </View>
      <Pressable
        onPress={() => nav.navigate('Shared')}
        style={[styles.btn, { backgroundColor: colors.text1 }]}
      >
        <Text style={[styles.btnText, { color: colors.bg }]}>Share with contacts</Text>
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
  center: { marginTop: 80, gap: 16 },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 28 },
  sub: { color: colors.text2, fontFamily: fonts.body, fontSize: 15, lineHeight: 22 },
  btn: { paddingVertical: 14, borderRadius: 12, alignItems: 'center' },
  btnText: { fontFamily: fonts.body, fontSize: 15, fontWeight: '600' },
});
