import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const envDir = fileURLToPath(new URL('../../', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, 'VITE_');
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (key && !key.startsWith('sb_publishable_')) {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY must contain a Supabase publishable key.');
  }

  return {
    plugins: [react()],
    envDir,
    build: {rollupOptions:{output:{manualChunks(id){if(id.includes('/node_modules/@supabase/'))return 'supabase';}}}},
    server: {
      proxy: { '/api': 'http://localhost:3001' },
    },
  };
});
