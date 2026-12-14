import { defineConfig } from 'vite';

export default defineConfig({
  // Rutas relativas para poder publicar la estampa en cualquier subcarpeta
  base: './',
  build: {
    chunkSizeWarningLimit: 900,
  },
});
