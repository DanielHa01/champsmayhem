import { readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { portraitEditorPlugin } from './scripts/portrait-editor/server.ts';
export default defineConfig(({ mode }) => ({
  plugins: [{
    name: 'omit-image-masters',
    apply: 'build',
    writeBundle({ dir }) {
      if (!dir || resolve(dir) !== resolve('dist')) return;
      for (const folder of ['portraits', 'maps', 'team-logos']) {
        for (const file of readdirSync(resolve(dir, folder))) {
          if (/^20[0-9]{2}$/.test(file) || file.endsWith('.webp')) {
            rmSync(resolve(dir, folder, file), { recursive: true });
          }
        }
      }
    },
  }, react(), tailwindcss(), ...(mode === 'portrait-editor' ? [portraitEditorPlugin()] : [])],
  server: { watch: { ignored: ['**/portrait-reports/**', '**/.cache/portrait-*/**', '**/test-results/**'] } },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30000 },
}));
