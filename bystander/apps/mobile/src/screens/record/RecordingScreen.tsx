import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts } from '@bystander/tokens';
import { Viewfinder } from '../../components/Viewfinder';
import { RecButton } from '../../components/RecButton';
import { TimecodeHUD } from '../../components/TimecodeHUD';
import type { RecordStackParamList } from '../../navigation/types';

export default function RecordingScreen() {
  const nav = useNavigation<NativeStackNavigationProp<RecordStackParamList>>();
  const [secs, setSecs] = useState(0);
  const [bytes, setBytes] = useState(0);

  useEffect(() => {
    const id = setInterval(() => {
      setSecs((s) => s + 1);
      setBytes((b) => b + 820_000 + Math.floor(Math.random() * 200_000));
    }, 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <View style={styles.root}>
      <Viewfinder />
      <View pointerEvents="none" style={styles.redBorder} />
      <SafeAreaView style={styles.topBar} edges={['top']}>
        <TimecodeHUD seconds={secs} bytes={bytes} />
      </SafeAreaView>
      <SafeAreaView style={styles.bottom} edges={['bottom']}>
        <Text style={styles.caption}>Encrypted. Uploading live.</Text>
        <RecButton recording onPress={() => nav.navigate('Uploading')} />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  redBorder: {
    ...StyleSheet.absoluteFillObject,
    borderColor: colors.rec,
    borderWidth: 3,
  },
  topBar: { alignItems: 'center', paddingTop: 8 },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 24,
    alignItems: 'center',
    gap: 12,
  },
  caption: { color: colors.text2, fontFamily: fonts.body, fontSize: 12 },
});
