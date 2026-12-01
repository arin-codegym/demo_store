import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Connect, Plugin } from 'vite';

const sessionCookies = ['accessToken', 'refreshToken', 'sid', 'JSESSIONID'];
const imageTypes = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
]);
const maxImageSize = 5 * 1024 * 1024;

export function storeMiddleware(target: string, env: Record<string, string>): Plugin {
  const storageUrl = env.STORE_SUPABASE_URL?.replace(/\/$/, '');
  const storageKey = env.STORE_SUPABASE_KEY;
  const bucket = encodeURIComponent(env.STORE_SUPABASE_BUCKET || 'main-bucket');

  function json(response: ServerResponse, status: number, payload: object) {
    response.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    }).end(JSON.stringify(payload));
  }

  function sameOrigin(request: IncomingMessage) {
    return !request.headers.origin || request.headers.origin === `http://${request.headers.host}`
      || request.headers.origin === `https://${request.headers.host}`;
  }

  async function upload(request: IncomingMessage, response: ServerResponse) {
    if (!storageUrl || !storageKey) {
      return json(response, 503, { message: 'Chưa cấu hình Supabase Storage cho ứng dụng React.' });
    }

    const profile = await fetch(`${target}/api/backend/auth/me`, {
      headers: { Cookie: request.headers.cookie ?? '', Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    });
    if (!profile.ok) {
      return json(response, profile.status === 401 || profile.status === 403 ? profile.status : 502, {
        message: 'Không xác minh được phiên quản trị.',
      });
    }
    const user = await profile.json();
    if (!Array.isArray(user.roles) || !user.roles.includes('ROLE_ADMIN')) {
      return json(response, 403, { message: 'Bạn cần quyền quản trị để tải ảnh.' });
    }

    const type = request.headers['content-type'] ?? '';
    const extension = imageTypes.get(type);
    const size = Number(request.headers['content-length']);
    if (!extension || !Number.isSafeInteger(size) || size < 1 || size > maxImageSize) {
      return json(response, 400, { message: 'Chọn ảnh JPEG, PNG, WebP hoặc GIF tối đa 5 MB.' });
    }
    const chunks: Buffer[] = [];
    let received = 0;
    for await (const chunk of request) {
      received += chunk.length;
      if (received > maxImageSize) {
        return json(response, 413, { message: 'Ảnh vượt quá 5 MB.' });
      }
      chunks.push(chunk);
    }
    const name = `${randomUUID()}.${extension}`;
    const storage = await fetch(`${storageUrl}/storage/v1/object/${bucket}/${name}`, {
      method: 'POST',
      headers: {
        apikey: storageKey,
        Authorization: `Bearer ${storageKey}`,
        'Content-Type': type,
        'Cache-Control': 'max-age=3600',
      },
      body: Buffer.concat(chunks),
      signal: AbortSignal.timeout(30_000),
    });
    if (!storage.ok) {
      return json(response, 502, { message: 'Supabase Storage không nhận được ảnh.' });
    }
    return json(response, 201, { imageLink: `${storageUrl}/storage/v1/object/public/${bucket}/${name}` });
  }

  const middleware: Connect.NextHandleFunction = (request, response, next) => {
    const path = request.url?.split('?')[0];
    if (path !== '/api/store/logout' && path !== '/api/store/product-image' && path !== '/api/revalidate/products') return next();
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      return json(response, 405, { message: 'Phương thức không được hỗ trợ.' });
    }
    if (!sameOrigin(request)) {
      return json(response, 403, { message: 'Yêu cầu phải đến từ ứng dụng Store.' });
    }
    if (path === '/api/revalidate/products') {
      // Spring waits for this callback. The SPA has no server-side product cache.
      request.resume();
      return response.writeHead(204, { 'Cache-Control': 'no-store' }).end();
    }
    if (path === '/api/store/logout') {
      response.setHeader('Set-Cookie', sessionCookies.map((name) => (
        `${name}=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax`
      )));
      return response.writeHead(204, { 'Cache-Control': 'no-store' }).end();
    }
    void upload(request, response).catch(() => {
      json(response, 502, { message: 'Không thể kết nối dịch vụ tải ảnh.' });
    });
  };

  return {
    name: 'store-api',
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
}
