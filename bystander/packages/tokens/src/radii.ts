export const radii = {
  sm: 6,
  md: 8,
  lg: 12,
  xl: 16,
  pill: 999,
  phone: 44,
} as const;

export type RadiusToken = keyof typeof radii;
