/** @type {import('tailwindcss').Config} */
export default {
  // Every file that can name a class. Tailwind only emits what it finds here,
  // so a path missing from this list is a silently unstyled component.
  content: [
    './index.html',
    './*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
  ],
  theme: { extend: {} },
  plugins: [],
};
