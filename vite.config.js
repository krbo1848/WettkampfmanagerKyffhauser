import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [{
    name: 'wettkampf-api',
    async configureServer(server) {
      const { configuredApi } = await import('./server/api.js');
      server.middlewares.use('/api', await configuredApi());
    },
    async configurePreviewServer(server) {
      const { configuredApi } = await import('./server/api.js');
      server.middlewares.use('/api', await configuredApi());
    },
  }],
});
