import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// HTML WORLD (tablero B2B canal HTML) dentro del ecosystem. Build estático a ../public/html-world, servido por server/html-world.js.
// base './' → los assets cuelgan de la ruta donde se sirva la página (con o sin BASE_PATH).
// En dev (npm run dev) la data sale de un server local del ecosystem: HW_DATA_PROXY=http://localhost:8080/b2b-ecosystem
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), tailwindcss()],
  build: { outDir: '../public/html-world', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: { port: 5173 },
}));
