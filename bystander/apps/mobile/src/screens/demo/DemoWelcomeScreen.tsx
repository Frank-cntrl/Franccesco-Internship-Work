import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { colors, fonts, spacing } from '@bystander/tokens';
import type { RootStackParamList } from '../../navigation/types';

export default function DemoWelcomeScreen() {
  const nav = useNavigation<NavigationProp<RootStackParamList>>();
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.body}>
        <Text style={styles.title}>Witness</Text>
        <Text style={styles.body1}>
          Record video evidence that's encrypted to your device. Share it with people you trust — only they can decrypt it.
        </Text>
        <Text style={styles.body1}>
          A 12-word recovery code lets you decrypt your own videos on a future device. It's optional but recommended.
        </Text>
      </View>
      <View style={{ gap: spacing[2] }}>
        <Pressable
          onPress={() => nav.navigate('RecoveryWelcome')}
          style={[styles.btn, styles.btnPrimary]}
        >
          <Text style={styles.btnPrimaryText}>Set up recovery code</Text>
        </Pressable>
        <Pressable
          onPress={() => nav.navigate('DemoContactsIntro')}
          style={[styles.btn, styles.btnSecondary]}
        >
          <Text style={styles.btnSecondaryText}>Skip for now →</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[4], justifyContent: 'space-between' },
  body: { gap: spacing[3], marginTop: spacing[5] },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 36 },
  body1: { color: colors.text2, fontFamily: fonts.body, fontSize: 16, lineHeight: 23 },
  btn: { borderRadius: 12, padding: spacing[3], alignItems: 'center' },
  btnPrimary: { backgroundColor: '#0A84FF' },
  btnPrimaryText: { color: '#fff', fontFamily: fonts.body, fontSize: 16 },
  btnSecondary: { backgroundColor: colors.elevated, borderColor: colors.border, borderWidth: 1 },
  btnSecondaryText: { color: colors.text1, fontFamily: fonts.body, fontSize: 15 },
});
