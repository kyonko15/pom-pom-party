/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        orbal: {
          bg: '#060a1e',
          panel: '#0a1638',
          cyan: '#38bdf8',
          glow: '#67e8f9',
          amber: '#fbbf24',
          danger: '#f43f5e',
        },
      },
      fontFamily: {
        display: ['"Orbitron"', '"Segoe UI"', '"Microsoft YaHei"', 'sans-serif'],
        sans: ['"Inter"', '"Segoe UI"', '"Microsoft YaHei"', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
