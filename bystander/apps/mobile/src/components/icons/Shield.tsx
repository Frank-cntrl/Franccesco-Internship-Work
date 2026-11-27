import React from 'react';
import Svg, { Path } from 'react-native-svg';
export function Shield({ size = 20, color = '#FAFAF9' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5l-8-3Z" stroke={color} strokeWidth={1.75} strokeLinejoin="round" />
    </Svg>
  );
}
