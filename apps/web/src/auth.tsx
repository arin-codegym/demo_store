import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, Navigate, Outlet, useLocation, useSearchParams } from 'react-router';
import { Eye, EyeOff } from 'lucide-react';
import { api, ApiError, clearSession, json } from './api';
import type { User } from './types';
import { ErrorNotice, Loading } from './ui';

const userKey = ['profile'];
export const isAdmin = (user: User | null | undefined) => user?.roles.includes('ROLE_ADMIN');

async function profile(signal?: AbortSignal) {
  try {
    return await api<User>('/auth/me', { signal });
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function useUser() {
  return useQuery({ queryKey: userKey, queryFn: ({ signal }) => profile(signal), retry: false });
}

function discardUserData(client: ReturnType<typeof useQueryClient>) {
  client.removeQueries({ queryKey: ['account'] });
}

export function useSessionEvents() {
  const client = useQueryClient();
  useEffect(() => {
    const expire = () => {
      client.setQueryData(userKey, null);
    };
    window.addEventListener('store-session-expired', expire);
    return () => window.removeEventListener('store-session-expired', expire);
  }, [client]);
}

export function useLogout() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: clearSession,
    onSuccess: async () => {
      await client.cancelQueries({ queryKey: userKey });
      client.setQueryData(userKey, null);
      discardUserData(client);
    },
  });
}

export function RequireUser({ admin = false }: { admin?: boolean }) {
  const user = useUser();
  const location = useLocation();

  if (user.isPending) return <Loading />;
  if (user.isError && !user.data) return <ErrorNotice error={user.error} retry={user.refetch} />;
  if (!user.data) return <Navigate to={loginPath(location.pathname + location.search)} replace />;
  if (admin && !isAdmin(user.data)) return <p role="alert">Trang này yêu cầu quyền quản trị.</p>;
  return <Outlet />;
}

export function loginPath(next: string) {
  return `/login?${new URLSearchParams({ next })}`;
}

export function Login() {
  const [params] = useSearchParams();
  const candidate = params.get('next') ?? '';
  const next = candidate.startsWith('/') && !/^\/[\\/]/.test(candidate) ? candidate : '/products';
  const user = useUser();
  const client = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);
  const login = useMutation({
    mutationFn: async (payload: { username: string; password: string }) => {
      await client.cancelQueries({ queryKey: userKey });
      await api('/auth/login', { ...json('POST', payload), refresh: false });
      const result = await profile();
      if (!result) throw new Error('Spring Boot chưa thiết lập được phiên đăng nhập.');
      return result;
    },
    onSuccess: (result) => {
      discardUserData(client);
      client.setQueryData(userKey, result);
    },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    login.mutate({ username: String(form.get('username')).trim(), password: String(form.get('password')) });
  }

  if (user.data) return <Navigate to={next} replace />;
  return (
    <section className="login-wrap">
      <form className="panel login-form" onSubmit={submit}>
        <h1>Đăng nhập</h1>
        <label>Tên đăng nhập<input name="username" autoComplete="username" required /></label>
        <label htmlFor="password">Mật khẩu</label>
        <div className="password-field">
          <input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" required />
          <button type="button" className="icon-button" aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'} onClick={() => setShowPassword(!showPassword)}>
            {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        </div>
        {params.has('error') && <p role="alert" className="error">Không thể đăng nhập với Google.</p>}
        {login.isError && <ErrorNotice error={login.error} />}
        <button disabled={login.isPending}>{login.isPending ? 'Đang đăng nhập…' : 'Đăng nhập'}</button>
        <a className="button secondary" href="/oauth2/authorization/google">Đăng nhập với Google</a>
        <Link to="/products">Xem sản phẩm</Link>
      </form>
    </section>
  );
}
