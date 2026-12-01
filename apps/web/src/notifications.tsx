import { useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { useNavigate } from 'react-router';
import { api } from './api';
import { date, ErrorNotice, Loading } from './ui';
import { useRealtime } from './realtime';
import type { Notification, NotificationPage } from './types';

const key = ['account', 'notifications'];

function targetPath(notification: Notification) {
  const target = notification.target;
  if (!target) return null;
  if (target.url && /^\/(?![\\/])/.test(target.url)) return target.url;
  if (target.type.toUpperCase() === 'CONVERSATION') {
    return `/chat?${new URLSearchParams({ conversationId: target.id })}`;
  }
  return null;
}

export function Notifications() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const client = useQueryClient();
  const { connected } = useRealtime();
  const count = useQuery({
    queryKey: [...key, 'count'],
    queryFn: ({ signal }) => api<{ unreadCount: number }>('/notifications/unread-count', { signal }),
    refetchInterval: connected ? false : 15000,
  });
  const items = useInfiniteQuery({
    queryKey: [...key, 'items'],
    enabled: open,
    initialPageParam: '',
    queryFn: ({ pageParam, signal }) => api<NotificationPage>(
      `/notifications?${new URLSearchParams(pageParam ? { cursor: pageParam, limit: '20' } : { limit: '20' })}`,
      { signal },
    ),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const mark = useMutation({
    mutationFn: (id: string | null) => api(id ? `/notifications/${id}/read` : '/notifications/read-all', { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });

  function select(item: Notification) {
    if (!item.read) mark.mutate(item.notificationId);
    const path = targetPath(item);
    if (path) { setOpen(false); navigate(path); }
  }
  const notices = items.data?.pages.flatMap((page) => page.items) ?? [];

  return <div className="notification-anchor">
    <button className="icon-button" type="button" aria-label="Thông báo" aria-expanded={open} onClick={() => setOpen(!open)}>
      <Bell size={20} /> {!!count.data?.unreadCount && <span className="count">{count.data.unreadCount}</span>}
    </button>
    {open && <div className="panel notification-menu">
      <div className="section-heading"><h2>Thông báo</h2><button className="secondary" disabled={mark.isPending || !count.data?.unreadCount} onClick={() => mark.mutate(null)}>Đọc tất cả</button></div>
      {mark.isError && <ErrorNotice error={mark.error} />}
      {items.isPending ? <Loading /> : items.isError ? <ErrorNotice error={items.error} retry={items.refetch} />
        : !notices.length && <p className="muted">Bạn chưa có thông báo.</p>}
      {notices.map((item) => <button key={item.notificationId} className={`notification-item ${item.read ? 'read' : ''}`} onClick={() => select(item)}>
        <strong>{item.title}</strong><span>{item.body}</span><small>{date(item.createdAt)}</small>
      </button>)}
      {items.hasNextPage && <button className="secondary" disabled={items.isFetchingNextPage} onClick={() => void items.fetchNextPage()}>Xem thêm</button>}
    </div>}
  </div>;
}
