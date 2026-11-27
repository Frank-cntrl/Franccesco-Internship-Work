import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTokens } from '../theme/useTokens';

export function Placeholder({ name }: { name: string }) {
  const { colors, fonts } = useTokens();
  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <Text style={{ color: colors.text1, fontFamily: fonts.display, fontSize: 24 }}>{name}</Text>
      <Text style={{ color: colors.text3, fontFamily: fonts.mono, fontSize: 12, marginTop: 8 }}>
        stub — see prototype
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
