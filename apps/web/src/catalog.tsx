import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, Grid2X2, List, Share2, Star } from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api } from './api';
import { AddToCart } from './cart';
import { Empty, ErrorNotice, Loading, money, ProductImage } from './ui';
import type { Product, Rating } from './types';
import { FavoriteButton, ProductReviews, useFavoriteProducts } from './reviews';

const slides = [
  { image: '/images/hero1.jpg', alt: 'Nội thất phòng khách' },
  { image: '/images/hero2.jpg', alt: 'Phòng được trang trí với nội thất sáng màu' },
  { image: '/images/hero3.jpg', alt: 'Góc phòng khách với sofa và bàn' },
  { image: '/images/hero4.jpg', alt: 'Không gian sống và đồ trang trí' },
];

export function Home() {
  const [slide, setSlide] = useState(0);
  const featured = useQuery({
    queryKey: ['products', 'featured'],
    queryFn: async ({ signal }) => (await api<{ featureProducts: Product[] }>('/product/featuredProducts', { signal })).featureProducts,
  });
  const move = (direction: number) => setSlide((value) => (value + direction + slides.length) % slides.length);
  return <>
    <section className="hero">
      <div className="hero-copy">
        <h1>Nội thất cho<br />không gian sống</h1>
        <p>Khám phá sofa, bàn ghế và đồ trang trí cho từng góc nhà.</p>
        <Link to="/products" className="button">Khám phá sản phẩm <ArrowRight size={17} /></Link>
      </div>
      <div className="hero-visual">
        <img src={slides[slide].image} alt={slides[slide].alt} />
        <div className="slide-controls">
          <button className="icon-button" onClick={() => move(-1)} aria-label="Ảnh trước"><ArrowLeft size={19} /></button>
          <button className="icon-button" onClick={() => move(1)} aria-label="Ảnh tiếp theo"><ArrowRight size={19} /></button>
        </div>
      </div>
    </section>
    <section className="content-section">
      <div className="section-heading"><h2>Sản phẩm nổi bật</h2><Link to="/products">Xem danh mục <ArrowRight size={16} /></Link></div>
      {featured.isPending ? <Loading /> : featured.isError ? <ErrorNotice error={featured.error} retry={featured.refetch} /> : <ProductGrid products={featured.data} />}
    </section>
  </>;
}

export function ProductGrid({ products, list = false }: { products: Product[]; list?: boolean }) {
  if (!products.length) return <Empty>Chưa có sản phẩm phù hợp.</Empty>;
  return <div className={list ? 'product-grid product-list' : 'product-grid'}>
    {products.map((product) => <article className="product-card" key={product.productId}>
      <Link className="product-image" to={`/products/${product.productId}`}><ProductImage src={product.image} name={product.name} /></Link>
      <div className="product-meta">
        <small className="muted">{product.company}</small>
        <Link className="title-link" to={`/products/${product.productId}`}>{product.name}</Link>
        <strong>{money(product.price)}</strong>
        {list && <p>{product.description}</p>}
      </div>
      <FavoriteButton productId={product.productId} />
    </article>)}
  </div>;
}

export function Products() {
  const [params, setParams] = useSearchParams();
  const search = params.get('search') ?? '';
  const list = params.get('layout') === 'list';
  const products = useQuery({
    queryKey: ['products', 'catalog', search],
    queryFn: async ({ signal }) => (await api<{ products: Product[] }>(
      search ? `/products/search?${new URLSearchParams({ search })}` : '/product/fetchAllProducts',
      { signal },
    )).products,
  });
  function setLayout(layout: string) {
    const updated = new URLSearchParams(params);
    if (layout === 'list') updated.set('layout', 'list');
    else updated.delete('layout');
    setParams(updated);
  }
  return <section className="content-section">
    <div className="section-heading"><h1>Sản phẩm</h1><div className="segmented" aria-label="Kiểu hiển thị">
      <button className="icon-button" aria-label="Dạng lưới" aria-pressed={!list} onClick={() => setLayout('grid')}><Grid2X2 size={19} /></button>
      <button className="icon-button" aria-label="Dạng danh sách" aria-pressed={list} onClick={() => setLayout('list')}><List size={21} /></button>
    </div></div>
    {search && <p>Kết quả cho “{search}” · <Link to="/products">Xóa tìm kiếm</Link></p>}
    {products.isPending ? <Loading /> : products.isError ? <ErrorNotice error={products.error} retry={products.refetch} /> : <ProductGrid products={products.data} list={list} />}
  </section>;
}

export function FavoritesPage() {
  const products = useFavoriteProducts(true);
  return <section className="content-section">
    <h1>Sản phẩm yêu thích</h1>
    {products.isPending ? <Loading /> : products.isError ? <ErrorNotice error={products.error} retry={products.refetch} />
      : products.data.length ? <ProductGrid products={products.data} /> : <Empty browse>Bạn chưa lưu sản phẩm nào.</Empty>}
  </section>;
}

export function ProductDetails() {
  const id = useParams().id!;
  const [shareStatus, setShareStatus] = useState('');
  const result = useQuery({
    queryKey: ['products', 'details', id],
    queryFn: async ({ signal }) => (await api<{ product: Product }>(`/product/${encodeURIComponent(id)}`, { signal })).product,
  });
  const rating = useQuery({
    queryKey: ['product-rating', id],
    enabled: result.isSuccess,
    queryFn: ({ signal }) => api<Rating>(`/review/fetchProductRating/${encodeURIComponent(id)}`, { signal }),
  });
  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: result.data?.name, url: location.href });
      else { await navigator.clipboard.writeText(location.href); setShareStatus('Đã sao chép liên kết.'); }
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setShareStatus('Bạn có thể sao chép liên kết từ thanh địa chỉ.');
    }
  }
  if (result.isPending) return <Loading />;
  if (result.isError) return <ErrorNotice error={result.error} retry={result.refetch} />;
  const product = result.data;
  return <section className="content-section">
    <Link className="back-link" to="/products"><ArrowLeft size={16} /> Sản phẩm</Link>
    <div className="product-detail">
      <ProductImage src={product.image} name={product.name} />
      <div className="stack">
        <p className="muted">{product.company}</p>
        <h1>{product.name}</h1>
        {rating.data && <span className="rating"><Star size={16} /> {rating.data.rating} ({rating.data.count} đánh giá)</span>}
        <strong className="product-price">{money(product.price)}</strong>
        <p>{product.description}</p>
        <AddToCart key={id} product={product} />
        <div className="actions"><FavoriteButton productId={id} /><button type="button" className="secondary" onClick={share}><Share2 size={16} /> Chia sẻ</button></div>
        {shareStatus && <p role="status">{shareStatus}</p>}
      </div>
    </div>
    <ProductReviews key={id} productId={id} />
  </section>;
}

export function About() {
  return <section className="hero about">
    <div className="hero-copy"><h1>Về Store</h1><p>Store là cửa hàng nội thất cho không gian sống hằng ngày. Bạn có thể duyệt sản phẩm, lưu món yêu thích và hỏi đội ngũ hỗ trợ ngay trong cửa hàng.</p><Link className="button" to="/products">Xem sản phẩm <ArrowRight size={17} /></Link></div>
    <div className="hero-visual"><img src="/images/hero2.jpg" alt="Phòng khách với nội thất Store" /></div>
  </section>;
}
