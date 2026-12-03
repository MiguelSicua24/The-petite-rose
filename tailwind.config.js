/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        crema: '#FDF1EE', petalo: '#F8D9D8', rosa: '#E9A9B1', rosaoscuro: '#C9737F',
        oro: '#B76E5B', cafe: '#7A3F39', hoja: '#A87D63', tinta: '#4A2A27',
      },
      fontFamily: {
        serif: ['Cormorant Garamond', 'Georgia', 'serif'],
        sans: ['Nunito', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
