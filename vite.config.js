import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // the built game runs from any folder
  server: { port: 5188, strictPort: false },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
});
