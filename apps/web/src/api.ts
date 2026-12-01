export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

type Options = RequestInit & { refresh?: boolean };
let refreshing: Promise<boolean> | undefined;
let authGeneration = 0;

async function send(path: string, options: RequestInit = {}) {
  const headers = new Headers(options.headers);
  headers.set('Accept', 'application/json');
  try {
    return await fetch(path, { ...options, headers, credentials: 'include', cache: 'no-store' });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError(0, 'Không thể kết nối với Store API.');
  }
}

function refreshSession() {
  if (!refreshing) {
    const refresh = async () => {
      const response = await send('/api/backend/auth/refresh', { method: 'GET' });
      if (response.ok) {
        authGeneration += 1;
        return true;
      }
      if (response.status === 401 || response.status === 403) return false;
      await unpack(response);
      return false;
    };
    // Coordinate refreshes across tabs because Spring rotates the refresh token.
    async function refreshWithLock() {
      if (!navigator.locks) return refresh();
      return await navigator.locks.request('store-session-refresh', async () => {
        const profile = await send('/api/backend/auth/me');
        return profile.ok || refresh();
      });
    }
    refreshing = refreshWithLock().finally(() => { refreshing = undefined; });
  }
  return refreshing;
}

async function unpack<T>(response: Response): Promise<T> {
  const text = await response.text();
  let value: unknown = text || undefined;
  if (text && response.headers.get('content-type')?.includes('json')) {
    value = JSON.parse(text);
  }
  if (!response.ok) {
    const payload = value as { message?: string; error?: string } | undefined;
    throw new ApiError(
      response.status,
      payload?.message || payload?.error || (typeof value === 'string' && !value.startsWith('<') ? value : '')
        || ({
          401: 'Phiên đăng nhập đã hết hạn hoặc thông tin đăng nhập không hợp lệ.',
          403: 'Bạn không có quyền thực hiện thao tác này.',
          404: 'Không tìm thấy dữ liệu.',
          500: 'Spring Boot không xử lý được yêu cầu.',
          502: 'Không thể kết nối với Spring Boot.',
        } as Record<number, string>)[response.status] || `Yêu cầu thất bại (HTTP ${response.status}).`,
    );
  }
  return value as T;
}

async function request<T>(path: string, { refresh = true, ...options }: Options = {}) {
  const generation = authGeneration;
  let response = await send(path, options);
  if (refresh && response.status === 401) {
    if (generation !== authGeneration || await refreshSession()) {
      if (generation === authGeneration) authGeneration += 1;
      response = await send(path, options);
    }
    if (response.status === 401) window.dispatchEvent(new Event('store-session-expired'));
  }
  return unpack<T>(response);
}

export function api<T>(path: string, options?: Options) {
  return request<T>(`/api/backend${path}`, options);
}

export function json(method: string, payload: unknown): RequestInit {
  return {
    method,
    body: JSON.stringify(payload),
    headers: { 'Content-Type': 'application/json' },
  };
}

export async function clearSession() {
  if (refreshing) await refreshing.catch(() => undefined);
  await request<void>('/api/store/logout', { method: 'POST', refresh: false });
  authGeneration += 1;
}

export function uploadImage(file: File) {
  return request<{ imageLink: string }>('/api/store/product-image', {
    method: 'POST',
    body: file,
    headers: { 'Content-Type': file.type },
  });
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Không thể hoàn thành yêu cầu.';
}
