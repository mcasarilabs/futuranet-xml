import type { Config } from 'tailwindcss';

/** Design tokens from docs/design/xml-manager-design.md §9.1. */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'] },
      colors: {
        sidebar: { DEFAULT: '#0F172A', active: '#334155', text: '#E2E8F0', muted: '#94A3B8' },
        page: '#F8FAFC',
        card: { DEFAULT: '#FFFFFF', border: '#E2E8F0' },
        primary: { DEFAULT: '#4F46E5', hover: '#4338CA' },
        chart: { a: '#6366F1', b: '#10B981' },
        status: {
          success: { bg: '#DCFCE7', fg: '#166534' },
          warning: { bg: '#FEF3C7', fg: '#92400E' },
          danger: { bg: '#FEE2E2', fg: '#991B1B' },
          info: { bg: '#DBEAFE', fg: '#1E40AF' },
          neutral: { bg: '#E2E8F0', fg: '#1E293B' },
        },
      },
      borderRadius: { card: '12px' },
      boxShadow: { card: '0 1px 2px rgb(15 23 42 / 0.06)' },
    },
  },
  plugins: [],
} satisfies Config;
