import React from 'react';
import Svg, { Path } from 'react-native-svg';
export function Upload({ size = 20, color = '#FAFAF9' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 3v13M6 9l6-6 6 6" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M4 21h16" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  );
}
