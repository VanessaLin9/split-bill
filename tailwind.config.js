/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{vue,js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        page: 'var(--bg)',
        card: 'var(--card)',
        soft: 'var(--muted-bg)',
        line: 'var(--line)',
        ink: 'var(--text)',
        mute: 'var(--muted)',
        selected: 'var(--selected)',
        'selected-ink': 'var(--selected-text)',
        primary: 'var(--primary)',
        'primary-ink': 'var(--primary-text)',
        danger: 'var(--danger)',
      },
    },
  },
  plugins: [],
}
