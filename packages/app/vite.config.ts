import { copyFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), {
    // Les licences des données suivent le fichier d'anatomie partout où il est copié.
    name: 'licences', closeBundle: () => copyFileSync(new URL('anatomie/LICENCES.txt', import.meta.url), new URL('dist/licences-anatomie.txt', import.meta.url)),
  }],
  build: { target: 'es2023', chunkSizeWarningLimit: 1500, assetsInlineLimit: 0, reportCompressedSize: false },
});
