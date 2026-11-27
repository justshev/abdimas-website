import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { dashboardUrl } from './abdimas-masjidulya/studio/content.mjs';

export default defineConfig({
  plugins: [vue()],
  server: {
    proxy: {
      '^/__sanity-dashboard$': {
        target: dashboardUrl.origin,
        changeOrigin: true,
        rewrite: () => dashboardUrl.pathname + dashboardUrl.search,
        configure(proxy) {
          proxy.on('proxyReq', (request) => {
            request.removeHeader('origin');
            request.removeHeader('cookie');
            request.removeHeader('authorization');
          });
        },
      },
    },
  },
});
