import React, { useEffect, useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts, spacing } from '@bystander/tokens';
import { UploadBar } from '../../components/UploadBar';
import type { RecordStackParamList } from '../../navigation/types';

export default function UploadingScreen() {
  const nav = useNavigation<NativeStackNavigationProp<RecordStackParamList>>();
  const [progress, setProgress] = useState(0.1);

  useEffect(() => {
    const id = setInterval(() => {
      setProgress((p) => {
        const next = Math.min(1, p + 0.06);
        if (next >= 1) {
          clearInterval(id);
          setTimeout(() => nav.navigate('Secured'), 400);
        }
        return next;
      });
    }, 400);
    return () => clearInterval(id);
  }, [nav]);

  return (
    <SafeAreaView style={styles.root}>
      <Text style={styles.title}>Securing your recording</Text>
      <Text style={styles.sub}>Encrypting and uploading to cold storage.</Text>
      <UploadBar progress={progress} label={`${Math.round(progress * 100)}%`} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, padding: spacing[6], justifyContent: 'center' },
  title: { color: colors.text1, fontFamily: fonts.display, fontSize: 22, marginBottom: 8 },
  sub: { color: colors.text2, fontFamily: fonts.body, fontSize: 14, marginBottom: 24 },
});
