import React from 'react';
import Svg, { Circle } from 'react-native-svg';
export function RecordDot({ size = 20, color = '#EF4444' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={6} fill={color} />
    </Svg>
  );
}
