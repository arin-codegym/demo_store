import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, Expand, Headphones, MessageCircle, Send, X } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { api, json } from './api';
import { isAdmin, useUser } from './auth';
import { useRealtime } from './realtime';
import { Empty, ErrorNotice, Loading } from './ui';
import type { Conversation, Message } from './types';

const conversationKey = ['account', 'conversations'];
const messagesKey = (id: string) => ['account', 'messages', id];
const assistantCode = 'general';
type ChatKind = 'admin' | 'ai' | 'direct';
type ChatContact = { userId: string; username: string; email?: string };

const chatTarget = (id: string, kind: ChatKind = 'direct') =>
  `/chat?${new URLSearchParams({ conversationId: id, type: kind })}`;

function ensureConversation(kind: 'admin' | 'ai') {
  return api<{ conversationId: string }>(kind === 'ai'
    ? `/conversations/ai/me?assistantCode=${assistantCode}`
    : '/conversations/admin/me');
}

function Thread({ id }: { id: string }) {
  const user = useUser();
  const client = useQueryClient();
  const { connected, subscribe } = useRealtime();
  const [draft, setDraft] = useState('');
  const [seenByOther, setSeenByOther] = useState<string>();
  const lastSeen = useRef('');
  const retryMessage = useRef<{ content: string; clientMessageId: string }>();
  const bottom = useRef<HTMLDivElement>(null);
  const history = useInfiniteQuery({
    queryKey: messagesKey(id),
    initialPageParam: '',
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: '30' });
      if (pageParam) params.set('beforeMessageId', pageParam);
      return api<Message[]>(`/conversations/${encodeURIComponent(id)}/messages?${params}`, { signal });
    },
    getNextPageParam: (page) => page.length === 30 ? page.at(-1)?.messageId : undefined,
    refetchInterval: connected ? false : 6000,
  });
  const { mutate: markSeen } = useMutation({
    mutationFn: async (messageId: string) => {
      await api(`/conversations/${encodeURIComponent(id)}/seen`, json('POST', { lastReadMessageId: messageId }));
      await api('/notifications/mark-read-by-conversation', json('POST', { conversationId: id }));
    },
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: conversationKey }),
        client.invalidateQueries({ queryKey: ['account', 'notifications'] }),
      ]);
    },
  });
  const send = useMutation({
    mutationFn: (payload: { content: string; clientMessageId: string }) => api<Message>('/messages', json('POST', { conversationId: id, ...payload })),
    onSuccess: async () => {
      retryMessage.current = undefined;
      setDraft('');
      await Promise.all([
        client.invalidateQueries({ queryKey: messagesKey(id) }),
        client.invalidateQueries({ queryKey: conversationKey }),
      ]);
    },
  });

  useEffect(() => subscribe(`/topic/conversations/${id}`, (event) => {
    if (event.type === 'message.created') void client.invalidateQueries({ queryKey: messagesKey(id) });
    if (event.type === 'conversation.seen') {
      const receipt = event.data as { userId: string; lastReadMessageId: string };
      if (receipt.userId !== user.data?.userId) setSeenByOther(receipt.lastReadMessageId);
    }
  }), [id, subscribe, client, user.data?.userId]);

  const latest = history.data?.pages[0][0]?.messageId;
  useEffect(() => {
    if (!latest || latest === lastSeen.current) return;
    lastSeen.current = latest;
    markSeen(latest);
    bottom.current?.scrollIntoView({ block: 'nearest' });
  }, [latest, markSeen]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || send.isPending) return;
    if (retryMessage.current?.content !== content) retryMessage.current = { content, clientMessageId: crypto.randomUUID() };
    send.mutate(retryMessage.current);
  }

  const messages = Array.from(new Map(history.data?.pages.flat().map((message) => [message.messageId, message])).values()).reverse();
  return <div className="thread stack">
    <div className="thread-history">
      {history.isPending && <Loading />}
      {history.isError && <ErrorNotice error={history.error} retry={history.refetch} />}
      {history.hasNextPage && <button className="secondary" disabled={history.isFetchingNextPage} onClick={() => void history.fetchNextPage()}>Tải tin nhắn cũ</button>}
      {history.isSuccess && !messages.length && <p className="muted">Chưa có tin nhắn.</p>}
      {messages.map((message) => <div key={message.messageId} className={`message ${message.senderUserId === user.data?.userId ? 'mine' : ''}`}>
        {message.senderType === 'AI' && <small>Trợ lý AI</small>}
        <p>{message.content}</p>
        <time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleTimeString('vi', { hour: '2-digit', minute: '2-digit' })}</time>
        {seenByOther === message.messageId && message.senderUserId === user.data?.userId && <small className="seen">Đã xem</small>}
      </div>)}
      <div ref={bottom} />
    </div>
    {send.isError && <ErrorNotice error={send.error} />}
    <form className="message-form" onSubmit={submit}>
      <input aria-label="Nội dung tin nhắn" placeholder="Viết tin nhắn…" value={draft} maxLength={4000} onChange={(event) => setDraft(event.target.value)} disabled={send.isPending} required />
      <button className="icon-button primary" aria-label="Gửi tin nhắn" disabled={send.isPending || !draft.trim()}><Send size={19} /></button>
    </form>
  </div>;
}

function FindContact({ openConversation, close }: { openConversation: (id: string) => void; close: () => void }) {
  const [keyword, setKeyword] = useState('');
  const users = useQuery({
    queryKey: ['account', 'chat-users', keyword],
    queryFn: ({ signal }) => api<ChatContact[]>(`/user/chatable?${new URLSearchParams({ keyword })}`, { signal }),
  });
  const create = useMutation({
    mutationFn: (targetUserId: string) => api<{ conversationId: string }>('/conversations/direct', json('POST', { targetUserId })),
    onSuccess: ({ conversationId }) => { openConversation(conversationId); close(); },
  });
  return <div className="stack contact-search">
    <label>Tìm người dùng<input value={keyword} onChange={(event) => setKeyword(event.target.value)} /></label>
    {create.isError && <ErrorNotice error={create.error} />}
    {users.isPending ? <Loading /> : users.isError ? <ErrorNotice error={users.error} retry={users.refetch} /> : <>
      {!users.data.length && <p className="muted">Không tìm thấy người dùng.</p>}
      {users.data.map((user) => <button className="secondary" key={user.userId} disabled={create.isPending} onClick={() => create.mutate(user.userId)}>{user.username}</button>)}
    </>}
  </div>;
}

export function Chat() {
  const user = useUser();
  const [params, setParams] = useSearchParams();
  const active = params.get('conversationId');
  const kind = params.get('type');
  const [finding, setFinding] = useState(false);
  const client = useQueryClient();
  const { connected } = useRealtime();
  const conversations = useQuery({
    queryKey: conversationKey,
    queryFn: ({ signal }) => api<Conversation[]>('/conversations', { signal }),
    refetchInterval: connected ? false : 8000,
  });
  function show(id: string, type: ChatKind = 'direct') {
    setParams({ conversationId: id, type });
    void client.invalidateQueries({ queryKey: conversationKey });
  }
  const start = useMutation({
    mutationFn: ensureConversation,
    onSuccess: ({ conversationId }, type) => show(conversationId, type),
  });
  const activeName = kind === 'ai' ? 'Trợ lý AI' : kind === 'admin' ? 'Hỗ trợ cửa hàng'
    : conversations.data?.find((item) => item.conversationId === active)?.otherUserName || 'Cuộc trò chuyện';
  return <section className="content-section">
    <h1>Tin nhắn</h1>
    <div className="chat-layout">
      <aside className="panel chat-sidebar stack">
        <button className="secondary" onClick={() => setFinding(!finding)}>{finding ? 'Đóng tìm kiếm' : 'Cuộc trò chuyện mới'}</button>
        {finding && <FindContact openConversation={show} close={() => setFinding(false)} />}
        <div className="actions">
          {!isAdmin(user.data) && <button className="secondary" disabled={start.isPending} onClick={() => start.mutate('admin')}><Headphones size={17} /> Hỗ trợ</button>}
          <button className="secondary" disabled={start.isPending} onClick={() => start.mutate('ai')}><Bot size={17} /> Trợ lý AI</button>
        </div>
        {start.isError && <ErrorNotice error={start.error} />}
        {conversations.isPending ? <Loading /> : conversations.isError ? <ErrorNotice error={conversations.error} retry={conversations.refetch} /> :
          conversations.data.map((item) => <button key={item.conversationId} className="conversation secondary" aria-pressed={active === item.conversationId} onClick={() => show(item.conversationId)}>
            <strong>{item.otherUserName || 'Trợ lý AI'}</strong>{item.unreadCount > 0 && <span className="count">{item.unreadCount}</span>}
            <small className="muted">{item.lastMessageContent}</small>
          </button>)}
      </aside>
      <div className="panel chat-main">{active ? <><h2>{activeName}</h2><Thread key={active} id={active} /></> : <Empty>Chọn cuộc trò chuyện hoặc bắt đầu cuộc trò chuyện mới.</Empty>}</div>
    </div>
  </section>;
}

export function ChatLauncher() {
  const user = useUser();
  const location = useLocation();
  const [thread, setThread] = useState<{ id: string; kind: 'admin' | 'ai' }>();
  const start = useMutation({
    mutationFn: ensureConversation,
    onSuccess: ({ conversationId }, kind) => setThread({ id: conversationId, kind }),
  });
  useEffect(() => { setThread(undefined); }, [user.data?.userId, location.pathname]);

  if (!user.data || location.pathname === '/chat') return null;
  return <aside className="chat-launcher" aria-label="Hỗ trợ và trợ lý AI">
    {start.isError && <ErrorNotice error={start.error} />}
    {thread && <div className="panel chat-popup">
      <div className="section-heading">
        <h2>{thread.kind === 'ai' ? 'Trợ lý AI' : 'Hỗ trợ cửa hàng'}</h2>
        <div className="actions">
          <Link className="icon-button" aria-label="Mở trong trang tin nhắn" to={chatTarget(thread.id, thread.kind)}><Expand size={17} /></Link>
          <button className="icon-button" aria-label="Đóng trò chuyện" onClick={() => setThread(undefined)}><X size={19} /></button>
        </div>
      </div>
      <Thread key={thread.id} id={thread.id} />
    </div>}
    <div className="actions launcher-buttons">
      {!isAdmin(user.data) && <button className="secondary" disabled={start.isPending} onClick={() => start.mutate('admin')}><MessageCircle size={18} /> Hỗ trợ</button>}
      <button disabled={start.isPending} onClick={() => start.mutate('ai')}><Bot size={18} /> Trợ lý AI</button>
    </div>
  </aside>;
}
