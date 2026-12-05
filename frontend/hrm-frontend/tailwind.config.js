/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        hrm: {
          dark: '#0f172a',
          navy: '#132247',
          header: '#1a365d',
          sidebarActive: '#ffffff',
          sidebarActiveText: '#1e3a8a',
          sidebarText: '#94a3b8',
        }
      }
    },
  },
  plugins: [],
}

