import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
export function Users({ size = 20, color = '#FAFAF9' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={9} cy={8} r={3.5} stroke={color} strokeWidth={1.75} />
      <Path d="M2 20a7 7 0 0 1 14 0" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
      <Circle cx={17} cy={9} r={2.75} stroke={color} strokeWidth={1.75} />
      <Path d="M16 20a5 5 0 0 1 6-4.6" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  );
}
