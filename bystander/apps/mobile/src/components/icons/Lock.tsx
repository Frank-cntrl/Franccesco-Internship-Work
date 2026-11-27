import React from 'react';
import Svg, { Path } from 'react-native-svg';
export function Lock({ size = 20, color = '#FAFAF9' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M6 10V8a6 6 0 0 1 12 0v2" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
      <Path d="M5 10h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1Z" stroke={color} strokeWidth={1.75} strokeLinejoin="round" />
    </Svg>
  );
}
