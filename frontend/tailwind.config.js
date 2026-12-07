/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx}', './components/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        bg: '#0b0f17',
        panel: '#121826',
        line: '#1f2738',
        muted: '#8b95a9',
        brand: { DEFAULT: '#5b8cff', 600: '#3f6fe6' },
        ok: '#34d399',
        warn: '#fbbf24',
        bad: '#f87171',
      },
      fontFamily: { sans: ['"Segoe UI"', 'Inter', 'system-ui', '-apple-system', 'Roboto', 'sans-serif'], mono: ['Consolas', '"JetBrains Mono"', 'ui-monospace', 'monospace'] },
      keyframes: { rise: { from: { opacity: 0, transform: 'translateY(8px)' }, to: { opacity: 1, transform: 'none' } } },
      animation: { rise: 'rise .35s ease-out both' },
    },
  },
  plugins: [],
};
