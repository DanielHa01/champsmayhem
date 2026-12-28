import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { portraitEditorPlugin } from './scripts/portrait-editor/server.ts';
export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), ...(mode === 'portrait-editor' ? [portraitEditorPlugin()] : [])],
  server: { watch: { ignored: ['**/portrait-reports/**', '**/.cache/portrait-*/**', '**/test-results/**'] } },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30000 },
}));
