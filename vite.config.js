import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [{
    name: 'wettkampf-api',
    async configureServer(server) {
      const { createApi } = await import('./server/api.js');
      server.middlewares.use('/api', createApi());
    },
    async configurePreviewServer(server) {
      const { createApi } = await import('./server/api.js');
      server.middlewares.use('/api', createApi());
    },
  }],
});
