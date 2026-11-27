import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@bystander/tokens';
import { Check } from './icons/Check';

export function SecuredBadge({ label = 'Secured' }: { label?: string }) {
  return (
    <View style={styles.root}>
      <View style={styles.dot}>
        <Check size={14} color={colors.secured} />
      </View>
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.securedDim,
    alignSelf: 'flex-start',
    gap: 6,
  },
  dot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: 'rgba(16,185,129,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { color: colors.secured, fontFamily: fonts.body, fontSize: 12, fontWeight: '600' },
});
