import React from 'react';
import { StyleSheet, View, ViewProps } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';

export function Viewfinder({ style, children }: ViewProps & { children?: React.ReactNode }) {
  return (
    <View style={[StyleSheet.absoluteFill, style]}>
      <LinearGradient
        colors={['#1a1a1e', '#0d0d10', '#111115']}
        locations={[0, 0.4, 1]}
        start={{ x: 0.15, y: 0 }}
        end={{ x: 0.85, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
}
