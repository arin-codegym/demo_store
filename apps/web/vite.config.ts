import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type ProxyOptions } from 'vite';
import { storeMiddleware } from './server/store-middleware';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = new URL(env.STORE_BACKEND_URL || 'http://127.0.0.1:8080').origin;
  const port = Number(env.STORE_PORT || 3000);
  const upstream: ProxyOptions = { target, changeOrigin: true, xfwd: true };

  const proxy: Record<string, ProxyOptions> = {
    '^/api/backend(?:/|$)': {
      ...upstream,
      configure(server) {
        server.on('proxyReq', (outgoing, request) => {
          const path = request.url?.split('?')[0];
          // The resource server validates accessToken before it reaches even public auth routes.
          if (path === '/api/backend/auth/refresh' || path === '/api/backend/auth/login') {
            const cookies = request.headers.cookie?.split(';').filter(
              (cookie) => !cookie.trimStart().startsWith('accessToken='),
            ).join(';');
            if (cookies) outgoing.setHeader('Cookie', cookies);
            else outgoing.removeHeader('Cookie');
          }
        });
      },
    },
    '^/(?:oauth2/authorization|login/oauth2/code)/': { ...upstream, changeOrigin: false },
    '^/ws(?:/|$)': { ...upstream, ws: true },
  };

  return {
    plugins: [react(), storeMiddleware(target, env)],
    define: { global: 'globalThis' },
    optimizeDeps: { esbuildOptions: { define: { global: 'globalThis' } } },
    server: { host: '127.0.0.1', port, strictPort: true, proxy },
    preview: { host: '127.0.0.1', port, strictPort: true, proxy },
  };
});
