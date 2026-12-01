import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart, Star, Trash2 } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { api, json } from './api';
import { loginPath, useUser } from './auth';
import { date, Empty, ErrorNotice, Loading } from './ui';
import type { Product, Review } from './types';

const favoritesKey = ['account', 'favorite-products'];

export function useFavoriteProducts(enabled: boolean) {
  return useQuery({
    queryKey: favoritesKey,
    enabled,
    queryFn: ({ signal }) => api<Product[]>('/product/fetchProductUserFavorites', { signal }),
  });
}

export function FavoriteButton({ productId }: { productId: string }) {
  const user = useUser();
  const location = useLocation();
  const client = useQueryClient();
  const favorites = useFavoriteProducts(Boolean(user.data));
  const favorite = favorites.data?.some((item) => item.productId === productId);
  const toggle = useMutation({
    mutationFn: async () => {
      if (!favorite) return api('/favorites', json('POST', productId));
      const { favoriteId } = await api<{ favoriteId: string }>(`/favorites/check/${productId}`);
      if (favoriteId) return api(`/favorites/${favoriteId}`, { method: 'DELETE' });
    },
    onSuccess: () => client.invalidateQueries({ queryKey: favoritesKey }),
  });
  const label = favorite ? 'Bỏ yêu thích' : 'Thêm vào yêu thích';
  if (!user.data) return <Link className="icon-button favorite" aria-label={label} title={label} to={loginPath(location.pathname + location.search)}><Heart size={18} /></Link>;
  return <div className="favorite">
    <button type="button" className="icon-button" aria-label={label} title={label} aria-pressed={Boolean(favorite)} disabled={favorites.isPending || toggle.isPending} onClick={() => {
      if (favorites.isError) void favorites.refetch();
      else toggle.mutate();
    }}><Heart size={18} fill={favorite ? 'currentColor' : 'none'} /></button>
    {toggle.isError && <ErrorNotice error={toggle.error} />}
    {favorites.isError && <ErrorNotice error={favorites.error} />}
  </div>;
}

const ownReviewsKey = ['account', 'reviews'];
const reviewKey = (id: string) => ['product-reviews', id];
const eligibilityKey = (id: string) => ['account', 'review-eligibility', id];

function useReviewsChanged() {
  const client = useQueryClient();
  return async (id: string) => {
    await Promise.all([
      client.invalidateQueries({ queryKey: ownReviewsKey }),
      client.invalidateQueries({ queryKey: eligibilityKey(id) }),
      client.invalidateQueries({ queryKey: reviewKey(id) }),
      client.invalidateQueries({ queryKey: ['product-rating', id] }),
    ]);
  };
}

function ReviewCard({ review, children }: { review: Review; children?: React.ReactNode }) {
  return <article className="panel review-card stack">
    <div className="review-author">
      {review.authorImageUrl && <img src={review.authorImageUrl} alt="" />}
      <div><strong>{review.authorName}</strong><small className="muted">{date(review.createdAt)}</small></div>
    </div>
    <span className="rating"><Star size={16} /> {review.rating}/5</span>
    <p>{review.comment}</p>
    {children}
  </article>;
}

export function ProductReviews({ productId }: { productId: string }) {
  const user = useUser();
  const updated = useReviewsChanged();
  const [comment, setComment] = useState('');
  const reviews = useQuery({
    queryKey: reviewKey(productId),
    queryFn: ({ signal }) => api<Review[]>(`/review/fetchProductReviews/${productId}`, { signal }),
  });
  const eligible = useQuery({
    queryKey: eligibilityKey(productId),
    enabled: Boolean(user.data),
    queryFn: ({ signal }) => api<{ exits: boolean }>(`/review/review-does-not-exist/${productId}`, { signal }),
  });
  const add = useMutation({
    mutationFn: ({ rating, text }: { rating: number; text: string }) => api('/review/createReview', json('POST', {
      productId, rating, comment: text, authorName: user.data?.fullName || user.data?.username,
      authorImageUrl: user.data?.avatarUrl || '',
    })),
    onSuccess: async () => { setComment(''); await updated(productId); },
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const rating = Number(new FormData(event.currentTarget).get('rating'));
    if (comment.trim()) add.mutate({ rating, text: comment.trim() });
  }

  return <section className="content-section">
    <h2>Đánh giá sản phẩm</h2>
    {reviews.isPending ? <Loading /> : reviews.isError ? <ErrorNotice error={reviews.error} retry={reviews.refetch} />
      : reviews.data.length ? <div className="review-grid">{reviews.data.map((review) => <ReviewCard key={review.reviewId} review={review} />)}</div>
        : <p className="muted">Chưa có đánh giá.</p>}
    {eligible.isError && <ErrorNotice error={eligible.error} retry={eligible.refetch} />}
    {user.data && eligible.data?.exits === false && <form className="panel stack review-form" onSubmit={submit}>
      <h3>Viết đánh giá</h3>
      <label>Điểm đánh giá<select name="rating" defaultValue="5">{[5, 4, 3, 2, 1].map((rating) => <option key={rating}>{rating}</option>)}</select></label>
      <label>Nhận xét<textarea value={comment} onChange={(event) => setComment(event.target.value)} maxLength={1000} required /></label>
      {add.isError && <ErrorNotice error={add.error} />}
      <button disabled={add.isPending || !comment.trim()}>Gửi đánh giá</button>
    </form>}
  </section>;
}

export function MyReviews() {
  const updated = useReviewsChanged();
  const reviews = useQuery({
    queryKey: ownReviewsKey,
    queryFn: ({ signal }) => api<Review[]>('/review/fetchProductReviewsByUser/', { signal }),
  });
  const remove = useMutation({
    mutationFn: (review: Review) => api(`/review/deleteReviewByUser/${review.reviewId}`, { method: 'DELETE' }),
    onSuccess: (_, review) => updated(review.productId),
  });
  return <section className="content-section">
    <h1>Đánh giá của tôi</h1>
    {remove.isError && <ErrorNotice error={remove.error} />}
    {reviews.isPending ? <Loading /> : reviews.isError ? <ErrorNotice error={reviews.error} retry={reviews.refetch} />
      : !reviews.data.length ? <Empty browse>Bạn chưa có đánh giá.</Empty>
        : <div className="review-grid">{reviews.data.map((review) => <ReviewCard key={review.reviewId} review={review}>
          <Link to={`/products/${review.productId}`}>Xem sản phẩm</Link>
          <button className="secondary danger" disabled={remove.isPending} onClick={() => {
            if (window.confirm('Xóa đánh giá này?')) remove.mutate(review);
          }}><Trash2 size={16} /> Xóa đánh giá</button>
        </ReviewCard>)}</div>}
  </section>;
}
