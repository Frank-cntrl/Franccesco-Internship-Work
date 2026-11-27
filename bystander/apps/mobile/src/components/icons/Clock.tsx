import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';
export function Clock({ size = 20, color = '#FAFAF9' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={1.75} />
      <Path d="M12 7v5l3 2" stroke={color} strokeWidth={1.75} strokeLinecap="round" />
    </Svg>
  );
}
