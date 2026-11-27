import type { Config } from 'tailwindcss';
import { colors, radii, spacing } from '@bystander/tokens';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: { ...colors },
      spacing: { ...spacing },
      borderRadius: { ...radii },
      fontFamily: {
        display: ['Literata', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'monospace'],
      },
    },
  },
  plugins: [],
} satisfies Config;
