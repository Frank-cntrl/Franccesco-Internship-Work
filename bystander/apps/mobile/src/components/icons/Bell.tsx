import React from 'react';
import Svg, { Path } from 'react-native-svg';
export function Bell({ size = 20, color = '#FAFAF9' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4l2-2Z" stroke={color} strokeWidth={1.75} strokeLinejoin="round" />
      <Path d="M10 21a2 2 0 0 0 4 0" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  );
}
