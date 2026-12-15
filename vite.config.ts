import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// De app staat online op https://lennardhooft.github.io/mealprep/ (GitHub Pages).
export default defineConfig({
  base: '/mealprep/',
  plugins: [react()],
  server: { port: 5181, strictPort: true },
  preview: { port: 5181, strictPort: true },
  build: { target: 'es2022', sourcemap: false },
});
