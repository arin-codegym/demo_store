import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router';
import { Trash2 } from 'lucide-react';
import { api, ApiError, json } from './api';
import { loginPath, useUser } from './auth';
import { Empty, ErrorNotice, Loading, money, ProductImage } from './ui';
import type { Cart as CartData, CartItem, Product } from './types';

const cartKey = ['account', 'cart'];
const cartCountKey = ['account', 'cart-count'];

export function useCartCount(enabled: boolean) {
  return useQuery({
    queryKey: cartCountKey,
    enabled,
    queryFn: async ({ signal }) => (await api<{ cartCount: number | null }>('/cart/count', { signal })).cartCount ?? 0,
  });
}

function useCartChanged() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: cartKey }),
      client.invalidateQueries({ queryKey: cartCountKey }),
    ]);
  };
}

export function AddToCart({ product }: { product: Product }) {
  const user = useUser();
  const location = useLocation();
  const update = useCartChanged();
  const [amount, setAmount] = useState('1');
  const add = useMutation({
    mutationFn: () => api('/cart/add', json('POST', { productId: product.productId, amount: Number(amount) })),
    onSuccess: update,
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (user.data) add.mutate();
  }

  return <form className="stack add-to-cart" onSubmit={submit}>
    <label>Số lượng<input type="number" min="1" step="1" value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>
    {user.data
      ? <button disabled={add.isPending}>{add.isPending ? 'Đang thêm…' : 'Thêm vào giỏ'}</button>
      : <Link className="button" to={loginPath(location.pathname)}>Đăng nhập để thêm vào giỏ</Link>}
    {add.isError && <ErrorNotice error={add.error} />}
    {add.isSuccess && <p className="success" role="status">Đã thêm vào giỏ. <Link to="/cart">Xem giỏ hàng</Link></p>}
  </form>;
}

async function loadCart(signal: AbortSignal) {
  try {
    return (await api<{ cartDetails: CartData }>('/cart/details', { signal })).cartDetails;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

function CartRow({ item, disabled, change }: {
  item: CartItem;
  disabled: boolean;
  change: (amount: number | null) => void;
}) {
  const [amount, setAmount] = useState(String(item.amount));
  return <article className="cart-row">
    <Link to={`/products/${item.productId}`}><ProductImage src={item.product.image} name={item.product.name} /></Link>
    <div><Link className="title-link" to={`/products/${item.productId}`}>{item.product.name}</Link><p className="muted">{item.product.company}</p><span>{money(item.product.price)}</span></div>
    <form className="quantity-form" onSubmit={(event) => { event.preventDefault(); change(Number(amount)); }}>
      <label>Số lượng<input aria-label={`Số lượng ${item.product.name}`} type="number" min="1" step="1" required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
      <button className="secondary" disabled={disabled || Number(amount) === item.amount}>Cập nhật</button>
      <button type="button" className="icon-button danger" title="Xóa khỏi giỏ" aria-label={`Xóa ${item.product.name}`} disabled={disabled} onClick={() => change(null)}><Trash2 size={18} /></button>
    </form>
    <strong className="row-total">{money(item.product.price * item.amount)}</strong>
  </article>;
}

export function CartPage() {
  const update = useCartChanged();
  const navigate = useNavigate();
  const idempotencyKey = useRef<string>();
  const cart = useQuery({ queryKey: cartKey, queryFn: ({ signal }) => loadCart(signal) });
  const edit = useMutation({
    mutationFn: ({ cartItemId, amount }: { cartItemId: string; amount: number | null }) => amount === null
      ? api(`/cart/remove/${cartItemId}`, { method: 'DELETE' })
      : api('/cart/update-item-cart', json('POST', { cartItemId, amount })),
    onSuccess: update,
  });
  const checkout = useMutation({
    mutationFn: () => api<{ orderId: string; cartId: string }>('/order/create', {
      method: 'POST',
      headers: { 'Idempotency-Key': (idempotencyKey.current ??= crypto.randomUUID()) },
    }),
    onSuccess: (order) => navigate(`/checkout?${new URLSearchParams({ orderId: order.orderId, cartId: order.cartId })}`),
    onError: (error) => {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) idempotencyKey.current = undefined;
    },
  });

  return <section className="content-section">
    <h1>Giỏ hàng</h1>
    {cart.isPending ? <Loading /> : cart.isError ? <ErrorNotice error={cart.error} retry={cart.refetch} />
      : !cart.data?.cartItems?.length ? <Empty browse>Giỏ hàng đang trống.</Empty>
      : <div className="cart-layout">
        <div className="panel cart-items">
          {edit.isError && <ErrorNotice error={edit.error} />}
          {cart.data.cartItems.map((item) => <CartRow key={`${item.cartItemId}:${item.amount}`} item={item} disabled={edit.isPending || checkout.isPending} change={(amount) => edit.mutate({ cartItemId: item.cartItemId, amount })} />)}
        </div>
        <aside className="panel totals stack">
          <h2>Tóm tắt đơn hàng</h2>
          <dl>
            <div><dt>Tạm tính</dt><dd>{money(cart.data.cartTotal)}</dd></div>
            <div><dt>Vận chuyển</dt><dd>{money(cart.data.shipping)}</dd></div>
            <div><dt>Thuế</dt><dd>{money(cart.data.tax)}</dd></div>
            <div><dt>Tổng cộng</dt><dd>{money(cart.data.orderTotal)}</dd></div>
          </dl>
          {checkout.isError && <ErrorNotice error={checkout.error} />}
          <button disabled={checkout.isPending || edit.isPending} onClick={() => checkout.mutate()}>{checkout.isPending ? 'Đang tạo đơn…' : 'Thanh toán'}</button>
        </aside>
      </div>}
  </section>;
}
