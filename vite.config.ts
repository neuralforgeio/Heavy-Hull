import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'local-neural-tts-api',
      configureServer(server) {
        server.middlewares.use('/api/tts', async (req, res) => {
          const mod = await import('./api/tts');
          await mod.default(req, res);
        });
      },
    },
  ],
  server: {
    port: 5173,
    open: true,
    host: true,
    allowedHosts: true,
  },
  build: {
    target: 'es2020',
    assetsInlineLimit: 0,
  },
});
