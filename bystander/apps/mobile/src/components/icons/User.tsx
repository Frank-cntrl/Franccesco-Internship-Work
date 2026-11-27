import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
export function User({ size = 20, color = '#FAFAF9' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={8} r={4} stroke={color} strokeWidth={1.75} />
      <Path d="M4 21a8 8 0 0 1 16 0" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  );
}
