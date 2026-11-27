export const colors = {
  bg: '#0C0A09',
  surface: '#1C1917',
  elevated: '#292524',
  border: '#44403C',
  borderSubtle: '#292524',
  text1: '#FAFAF9',
  text2: '#A8A29E',
  text3: '#78716C',
  rec: '#EF4444',
  recDark: '#DC2626',
  recGlow: 'rgba(239, 68, 68, 0.35)',
  secured: '#10B981',
  securedDim: 'rgba(16, 185, 129, 0.15)',
  warning: '#F59E0B',
  warningDim: 'rgba(245, 158, 11, 0.15)',
} as const;

export type ColorToken = keyof typeof colors;
