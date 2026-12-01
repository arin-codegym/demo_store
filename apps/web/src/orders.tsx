import { useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import { EmbeddedCheckout, EmbeddedCheckoutProvider } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import { Link, useSearchParams } from 'react-router';
import { api, json } from './api';
import { date, Empty, ErrorNotice, Loading, money } from './ui';
import type { Order } from './types';

const publishableKey = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
const stripe = publishableKey ? loadStripe(publishableKey) : null;

function StripeCheckout({ orderId, cartId }: { orderId: string; cartId: string }) {
  const session = useQuery({
    queryKey: ['account', 'checkout', orderId, cartId],
    queryFn: () => api<{ clientSecret: string }>('/payment/create-session', json('POST', { orderId, cartId })),
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const fetchClientSecret = useCallback(async () => session.data!.clientSecret, [session.data]);

  if (session.isPending) return <Loading />;
  if (session.isError) return <ErrorNotice error={session.error} retry={session.refetch} />;
  return <EmbeddedCheckoutProvider stripe={stripe} options={{ fetchClientSecret }}><EmbeddedCheckout /></EmbeddedCheckoutProvider>;
}

export function Checkout() {
  const [params] = useSearchParams();
  const orderId = params.get('orderId');
  const cartId = params.get('cartId');
  return <section className="content-section">
    <h1>Thanh toán</h1>
    {!orderId || !cartId ? <p>Thiếu thông tin đơn hàng. <Link to="/cart">Về giỏ hàng</Link></p>
      : !stripe ? <p role="status">Thanh toán cần khóa công khai Stripe trong cấu hình của ứng dụng.</p>
        : <StripeCheckout key={orderId} orderId={orderId} cartId={cartId} />}
  </section>;
}

export function OrdersTable({ orders, admin = false }: { orders: Order[]; admin?: boolean }) {
  if (!orders.length) return <Empty>Chưa có đơn hàng.</Empty>;
  return <div className="table-wrap">
    <table><thead><tr>
      {admin && <th>Khách hàng</th>}<th>Số sản phẩm</th><th>Thuế</th><th>Vận chuyển</th><th>Tổng cộng</th><th>Ngày đặt</th>{admin && <th>Trạng thái</th>}
    </tr></thead><tbody>{orders.map((order) => <tr key={order.orderId}>
      {admin && <td>{order.email}</td>}<td>{order.productsCount}</td><td>{money(order.tax)}</td><td>{money(order.shipping)}</td>
      <td>{money(order.orderTotal)}</td><td>{date(order.createdAt)}</td>{admin && <td>{order.status}</td>}
    </tr>)}</tbody></table>
  </div>;
}

export function Orders() {
  const [params] = useSearchParams();
  const sessionId = params.get('session_id');
  const verification = useQuery({
    queryKey: ['account', 'payment-verified', sessionId],
    enabled: Boolean(sessionId),
    queryFn: ({ signal }) => api(`/payment/verify?${new URLSearchParams({ sessionId: sessionId! })}`, { signal }),
    staleTime: Infinity,
    retry: false,
  });
  const orders = useQuery({
    queryKey: ['account', 'orders', sessionId],
    enabled: !sessionId || !verification.isPending,
    queryFn: async ({ signal }) => (await api<{ orders: Order[] }>('/orders/is-paid', { signal })).orders,
  });
  return <section className="content-section">
    <h1>Đơn hàng của tôi</h1>
    {sessionId && verification.isError && <ErrorNotice error={verification.error} retry={verification.refetch} />}
    {sessionId && verification.isSuccess && <p className="success" role="status">Đã xác nhận thanh toán.</p>}
    {orders.isPending ? <Loading /> : orders.isError ? <ErrorNotice error={orders.error} retry={orders.refetch} /> : <OrdersTable orders={orders.data} />}
  </section>;
}
