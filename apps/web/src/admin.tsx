import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, NavLink, Outlet, useNavigate, useParams } from 'react-router';
import { api, json, uploadImage } from './api';
import { OrdersTable } from './orders';
import { Empty, ErrorNotice, Loading, money, ProductImage } from './ui';
import type { AdminUser, Order, Product } from './types';

const productKey = ['account', 'admin-products'];
const usersKey = ['account', 'admin-users'];
const statuses = ['ACTIVE', 'BANNED', 'DELETED'];
const roles = ['ROLE_USER', 'ROLE_MANAGER', 'ROLE_ADMIN'];

export function AdminLayout() {
  return <div className="admin-layout content-section">
    <nav className="panel admin-nav" aria-label="Quản trị">
      <NavLink to="/admin/products">Sản phẩm</NavLink>
      <NavLink to="/admin/sales">Đơn hàng</NavLink>
      <NavLink to="/admin/users">Người dùng</NavLink>
      <NavLink to="/admin/ai/rag">Tài liệu AI</NavLink>
    </nav>
    <div className="admin-body"><Outlet /></div>
  </div>;
}

function useProductsChanged() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: productKey }),
      client.invalidateQueries({ queryKey: ['products'] }),
      client.invalidateQueries({ queryKey: ['account', 'favorite-products'] }),
    ]);
  };
}

export function AdminProducts() {
  const changed = useProductsChanged();
  const products = useQuery({ queryKey: productKey, queryFn: ({ signal }) => api<Product[]>('/product/fetchAdminProducts', { signal }) });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/product/deleteProduct/${id}`, { method: 'DELETE' }),
    onSuccess: changed,
  });
  return <section className="stack">
    <div className="section-heading"><h1>Quản lý sản phẩm</h1><Link className="button" to="/admin/products/create">Tạo sản phẩm</Link></div>
    {remove.isError && <ErrorNotice error={remove.error} />}
    {products.isPending ? <Loading /> : products.isError ? <ErrorNotice error={products.error} retry={products.refetch} />
      : !products.data.length ? <Empty>Chưa có sản phẩm.</Empty> : <div className="table-wrap">
        <table><thead><tr><th>Sản phẩm</th><th>Thương hiệu</th><th>Giá</th><th>Nổi bật</th><th>Thao tác</th></tr></thead>
          <tbody>{products.data.map((product) => <tr key={product.productId}>
            <td><Link to={`/products/${product.productId}`}>{product.name}</Link></td><td>{product.company}</td><td>{money(product.price)}</td>
            <td>{product.featured ? 'Có' : 'Không'}</td>
            <td><div className="actions"><Link to={`/admin/products/${product.productId}/edit`}>Sửa</Link>
              <button className="secondary danger" disabled={remove.isPending} onClick={() => {
                if (window.confirm(`Xóa sản phẩm “${product.name}”?`)) remove.mutate(product.productId);
              }}>Xóa</button></div></td>
          </tr>)}</tbody>
        </table>
      </div>}
  </section>;
}

type ProductInput = Pick<Product, 'name' | 'company' | 'price' | 'description' | 'featured' | 'image'>;

function ProductForm({ product }: { product?: Product }) {
  const changed = useProductsChanged();
  const navigate = useNavigate();
  const save = useMutation({
    mutationFn: async ({ fields, file }: { fields: ProductInput; file?: File }) => {
      if (product) return api(`/product/updateProduct/${product.productId}`, json('POST', fields));
      if (file) fields.image = (await uploadImage(file)).imageLink;
      if (!fields.image) throw new Error('Nhập URL ảnh hoặc chọn tệp ảnh.');
      return api('/product/createProduct', json('POST', fields));
    },
    onSuccess: async () => { await changed(); navigate('/admin/products'); },
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get('imageFile');
    save.mutate({
      fields: {
        name: String(form.get('name')).trim(), company: String(form.get('company')).trim(),
        price: Number(form.get('price')), description: String(form.get('description')).trim(),
        featured: form.has('featured'), image: product?.image || String(form.get('image') ?? '').trim(),
      },
      file: file instanceof File && file.size ? file : undefined,
    });
  }
  return <form className="panel stack admin-form" onSubmit={submit}>
    <label>Tên sản phẩm<input name="name" defaultValue={product?.name} required /></label>
    <label>Thương hiệu<input name="company" defaultValue={product?.company} required /></label>
    <label>Giá (USD)<input name="price" type="number" min="1" step="1" defaultValue={product?.price} required /></label>
    <label>Mô tả<textarea name="description" defaultValue={product?.description} rows={5} required /></label>
    <label className="checkbox"><input name="featured" type="checkbox" defaultChecked={product?.featured} /> Sản phẩm nổi bật</label>
    {product ? <div className="stack">
      <ProductImage className="edit-image" src={product.image} name={product.name} />
      <small className="muted">Spring Boot cần một endpoint cập nhật ảnh để thay ảnh sản phẩm tại đây.</small>
    </div> : <>
      <label>URL ảnh<input name="image" type="url" placeholder="https://…" /></label>
      <label>Hoặc tải ảnh từ máy<input name="imageFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif" /></label>
    </>}
    {save.isError && <ErrorNotice error={save.error} />}
    <div className="actions"><button disabled={save.isPending}>{save.isPending ? 'Đang lưu…' : 'Lưu sản phẩm'}</button><Link to="/admin/products">Hủy</Link></div>
  </form>;
}

export function CreateProduct() {
  return <section className="stack"><h1>Tạo sản phẩm</h1><ProductForm /></section>;
}

export function EditProduct() {
  const id = useParams().id!;
  const product = useQuery({
    queryKey: [...productKey, id],
    queryFn: ({ signal }) => api<Product>(`/product/fetchAdminProductDetails/${encodeURIComponent(id)}`, { signal }),
  });
  return <section className="stack"><h1>Sửa sản phẩm</h1>
    {product.isPending ? <Loading /> : product.isError ? <ErrorNotice error={product.error} retry={product.refetch} />
      : <ProductForm key={id} product={product.data} />}
  </section>;
}

export function AdminSales() {
  const orders = useQuery({ queryKey: ['account', 'admin-orders'], queryFn: ({ signal }) => api<Order[]>('/admin/orders', { signal }) });
  return <section className="stack"><h1>Đơn hàng cửa hàng</h1>
    {orders.isPending ? <Loading /> : orders.isError ? <ErrorNotice error={orders.error} retry={orders.refetch} /> : <OrdersTable orders={orders.data} admin />}
  </section>;
}

function UserForm({ user, close }: { user?: AdminUser; close: () => void }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: (form: FormData) => {
      const settings = { status: form.get('status'), roles: form.getAll('roles') };
      if (!settings.roles.length) throw new Error('Chọn ít nhất một vai trò.');
      return user ? api(`/admin/users/${user.userId}`, json('PUT', settings))
        : api('/admin/users/create', json('POST', {
          ...settings, userName: form.get('userName'), fullName: form.get('fullName'),
          email: form.get('email'), password: form.get('password'),
        }));
    },
    onSuccess: async () => { await client.invalidateQueries({ queryKey: usersKey }); close(); },
  });
  return <form className="panel stack admin-form" onSubmit={(event) => {
    event.preventDefault();
    save.mutate(new FormData(event.currentTarget));
  }}>
    <h2>{user ? `Sửa ${user.userName}` : 'Tạo người dùng'}</h2>
    {!user && <>
      <label>Tên đăng nhập<input name="userName" minLength={3} required /></label>
      <label>Họ tên<input name="fullName" required /></label>
      <label>Email<input name="email" type="email" required /></label>
      <label>Mật khẩu<input name="password" type="password" minLength={6} autoComplete="new-password" required /></label>
    </>}
    <label>Trạng thái<select name="status" defaultValue={user?.status || 'ACTIVE'}>
      {statuses.map((status) => <option key={status}>{status}</option>)}
    </select></label>
    <fieldset><legend>Vai trò</legend>{roles.map((role) => <label key={role} className="checkbox"><input name="roles" type="checkbox" value={role} defaultChecked={user ? user.roles.includes(role) : role === 'ROLE_USER'} /> {role}</label>)}</fieldset>
    {save.isError && <ErrorNotice error={save.error} />}
    <div className="actions"><button disabled={save.isPending}>Lưu</button><button className="secondary" type="button" disabled={save.isPending} onClick={close}>Hủy</button></div>
  </form>;
}

export function AdminUsers() {
  const [editing, setEditing] = useState<AdminUser | 'new' | null>(null);
  const users = useQuery({ queryKey: usersKey, queryFn: ({ signal }) => api<AdminUser[]>('/admin/users', { signal }) });
  return <section className="stack">
    <div className="section-heading"><h1>Người dùng</h1><button onClick={() => setEditing('new')}>Tạo người dùng</button></div>
    {editing && <UserForm key={editing === 'new' ? 'new' : editing.userId} user={editing === 'new' ? undefined : editing} close={() => setEditing(null)} />}
    {users.isPending ? <Loading /> : users.isError ? <ErrorNotice error={users.error} retry={users.refetch} />
      : !users.data.length ? <Empty>Chưa có người dùng.</Empty> : <div className="table-wrap">
        <table><thead><tr><th>Tài khoản</th><th>Email</th><th>Trạng thái</th><th>Vai trò</th><th>Thao tác</th></tr></thead>
          <tbody>{users.data.map((user) => <tr key={user.userId}><td>{user.userName}<small className="muted block">{user.fullName}</small></td>
            <td>{user.email}</td><td>{user.status}</td><td>{user.roles.join(', ')}</td><td><button className="secondary" onClick={() => setEditing(user)}>Sửa</button></td></tr>)}</tbody>
        </table>
      </div>}
  </section>;
}

export function RagImport() {
  const upload = useMutation({
    mutationFn: (body: FormData) => api<{ documentId: number }>('/admin/rag/documents/import', { method: 'POST', body }),
  });
  return <section className="stack">
    <h1>Nhập tài liệu AI</h1>
    <form className="panel admin-form stack" onSubmit={(event) => { event.preventDefault(); upload.mutate(new FormData(event.currentTarget)); }}>
      <label>Nhóm tài liệu<select name="assistantCode">
        {['POLICY', 'USER_GUIDE', 'FAQ', 'COMMON'].map((code) => <option key={code}>{code}</option>)}
      </select></label>
      <label>Tài liệu<input name="file" type="file" accept=".pdf,.docx,.txt" required /></label>
      {upload.isError && <ErrorNotice error={upload.error} />}
      {upload.data && <p className="success" role="status">Đã nhập tài liệu {upload.data.documentId}.</p>}
      <button disabled={upload.isPending}>{upload.isPending ? 'Đang nhập…' : 'Nhập tài liệu'}</button>
    </form>
  </section>;
}
