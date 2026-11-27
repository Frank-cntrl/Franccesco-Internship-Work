import React from 'react';
import Svg, { Path } from 'react-native-svg';
export function Cloud({ size = 20, color = '#FAFAF9' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M7 18a4 4 0 0 1 0-8 6 6 0 0 1 11.5 2A3.5 3.5 0 0 1 18 18H7Z" stroke={color} strokeWidth={1.75} strokeLinejoin="round" />
    </Svg>
  );
}
