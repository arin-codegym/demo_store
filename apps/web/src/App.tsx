import { lazy, Suspense, useState, type FormEvent } from 'react';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router';
import { Armchair, ChevronDown, Moon, Search, ShoppingBag, Sun } from 'lucide-react';
import { About, FavoritesPage, Home, ProductDetails, Products } from './catalog';
import { CartPage, useCartCount } from './cart';
import { isAdmin, Login, loginPath, RequireUser, useLogout, useSessionEvents, useUser } from './auth';
import { MyReviews } from './reviews';
import { Chat, ChatLauncher } from './chat';
import { Notifications } from './notifications';
import { RealtimeProvider } from './realtime';
import { Empty, ErrorNotice, Loading } from './ui';

const Checkout = lazy(() => import('./orders').then((module) => ({ default: module.Checkout })));
const Orders = lazy(() => import('./orders').then((module) => ({ default: module.Orders })));
const AdminLayout = lazy(() => import('./admin').then((module) => ({ default: module.AdminLayout })));
const AdminProducts = lazy(() => import('./admin').then((module) => ({ default: module.AdminProducts })));
const CreateProduct = lazy(() => import('./admin').then((module) => ({ default: module.CreateProduct })));
const EditProduct = lazy(() => import('./admin').then((module) => ({ default: module.EditProduct })));
const AdminUsers = lazy(() => import('./admin').then((module) => ({ default: module.AdminUsers })));
const AdminSales = lazy(() => import('./admin').then((module) => ({ default: module.AdminSales })));
const RagImport = lazy(() => import('./admin').then((module) => ({ default: module.RagImport })));

function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useUser();
  const logout = useLogout();
  const count = useCartCount(Boolean(user.data));
  const [dark, setDark] = useState(() => {
    const value = localStorage.getItem('store-theme') === 'dark';
    document.documentElement.dataset.theme = value ? 'dark' : 'light';
    return value;
  });
  const search = location.pathname === '/products' ? new URLSearchParams(location.search).get('search') ?? '' : '';

  function searchProducts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('search') ?? '').trim();
    navigate(value ? `/products?${new URLSearchParams({ search: value })}` : '/products');
  }

  function changeTheme() {
    setDark(!dark);
    const next = dark ? 'light' : 'dark';
    localStorage.setItem('store-theme', next);
    document.documentElement.dataset.theme = next;
  }

  return <header className="site-header">
    <div className="container header-row">
      <Link to="/" className="brand"><span><Armchair size={23} /></span>Store</Link>
      <nav className="main-nav" aria-label="Điều hướng chính">
        <NavLink to="/" end>Trang chủ</NavLink>
        <NavLink to="/products">Sản phẩm</NavLink>
        <NavLink to="/about">Về Store</NavLink>
      </nav>
      <form className="search-bar" key={search} onSubmit={searchProducts} role="search">
        <input name="search" aria-label="Tìm sản phẩm" placeholder="Tìm sản phẩm…" type="search" defaultValue={search} />
        <button className="icon-button" aria-label="Tìm kiếm"><Search size={19} /></button>
      </form>
      <div className="header-actions">
        <button className="icon-button theme-button" aria-label={dark ? 'Chế độ sáng' : 'Chế độ tối'} onClick={changeTheme}>{dark ? <Sun size={20} /> : <Moon size={20} />}</button>
        {user.data && <Notifications key={user.data.userId} />}
        <Link className="icon-button" to="/cart" aria-label="Giỏ hàng"><ShoppingBag size={20} />{!!count.data && user.data && <span className="count">{count.data}</span>}</Link>
        {user.data ? <details className="account-menu" key={location.pathname}>
          <summary>{user.data.avatarUrl && <img src={user.data.avatarUrl} alt="" />}<span>{user.data.fullName || user.data.username}</span><ChevronDown size={15} /></summary>
          <div className="panel account-links">
            <Link to="/favorites">Yêu thích</Link><Link to="/reviews">Đánh giá của tôi</Link><Link to="/orders">Đơn hàng</Link><Link to="/chat">Tin nhắn</Link>
            {isAdmin(user.data) && <Link to="/admin/sales">Quản trị</Link>}
            <button className="secondary" disabled={logout.isPending} onClick={() => logout.mutate(undefined, { onSuccess: () => navigate('/login', { replace: true }) })}>Đăng xuất</button>
            {logout.isError && <ErrorNotice error={logout.error} />}
          </div>
        </details> : <Link className="button account-login" to={loginPath('/products')}>Đăng nhập</Link>}
      </div>
    </div>
  </header>;
}

function Layout() {
  return <>
    <Navbar />
    <main className="container">
      <Suspense fallback={<Loading />}><Outlet /></Suspense>
    </main>
    <footer className="site-footer"><div className="container"><Link className="brand" to="/"><Armchair size={19} /> Store</Link><Link to="/about">Về Store</Link></div></footer>
    <ChatLauncher />
  </>;
}

export default function App() {
  useSessionEvents();
  return <RealtimeProvider>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="about" element={<About />} />
        <Route path="products" element={<Products />} />
        <Route path="products/:id" element={<ProductDetails />} />
        <Route path="login" element={<Login />} />
        <Route element={<RequireUser />}>
          <Route path="cart" element={<CartPage />} />
          <Route path="favorites" element={<FavoritesPage />} />
          <Route path="reviews" element={<MyReviews />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="orders" element={<Orders />} />
          <Route path="chat" element={<Chat />} />
        </Route>
        <Route element={<RequireUser admin />}>
          <Route path="admin" element={<AdminLayout />}>
            <Route index element={<Navigate to="sales" replace />} />
            <Route path="sales" element={<AdminSales />} />
            <Route path="products" element={<AdminProducts />} />
            <Route path="products/create" element={<CreateProduct />} />
            <Route path="products/:id/edit" element={<EditProduct />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="ai/rag" element={<RagImport />} />
          </Route>
        </Route>
        <Route path="*" element={<Empty browse>Không tìm thấy trang.</Empty>} />
      </Route>
    </Routes>
  </RealtimeProvider>;
}
