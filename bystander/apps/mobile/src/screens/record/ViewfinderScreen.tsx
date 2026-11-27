import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { colors, fonts } from '@bystander/tokens';
import { Viewfinder } from '../../components/Viewfinder';
import { RecButton } from '../../components/RecButton';
import type { RecordStackParamList } from '../../navigation/types';

export default function ViewfinderScreen() {
  const nav = useNavigation<NativeStackNavigationProp<RecordStackParamList>>();
  return (
    <View style={styles.root}>
      <Viewfinder />
      <SafeAreaView style={styles.topBar} edges={['top']}>
        <View style={styles.pill}>
          <Text style={styles.pillText}>Ready</Text>
        </View>
      </SafeAreaView>
      <SafeAreaView style={styles.bottom} edges={['bottom']}>
        <RecButton recording={false} onPress={() => nav.navigate('Recording')} />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  topBar: { alignItems: 'center', paddingTop: 8 },
  pill: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 999,
  },
  pillText: { color: colors.text1, fontFamily: fonts.body, fontSize: 12, fontWeight: '600' },
  bottom: { position: 'absolute', left: 0, right: 0, bottom: 24, alignItems: 'center' },
});
