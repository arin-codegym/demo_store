import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { errorMessage } from './api';

const currency = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
const dates = new Intl.DateTimeFormat('vi', { dateStyle: 'medium' });

export const money = (amount: number) => currency.format(amount);
export const date = (value: string) => value && dates.format(new Date(value));

export function Loading() {
  return <p className="notice" role="status">Đang tải…</p>;
}

export function ErrorNotice({ error, retry }: { error: unknown; retry?: () => unknown }) {
  return <div className="notice error" role="alert">
    <span>{errorMessage(error)}</span>
    {retry && <button type="button" className="secondary" onClick={() => void retry()}>Thử lại</button>}
  </div>;
}

export function Empty({ children, browse = false }: { children: ReactNode; browse?: boolean }) {
  return <div className="notice empty"><p>{children}</p>{browse && <Link className="button" to="/products">Xem sản phẩm</Link>}</div>;
}

export function ProductImage({ src, name, className }: { src: string; name: string; className?: string }) {
  return <img className={className} src={src || '/images/product-big.jpg'} alt={name} onError={(event) => {
    if (!event.currentTarget.src.endsWith('/images/product-big.jpg')) event.currentTarget.src = '/images/product-big.jpg';
  }} />;
}
