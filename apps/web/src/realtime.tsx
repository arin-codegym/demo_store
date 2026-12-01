import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Client, type IMessage } from '@stomp/stompjs';
import SockJS from 'sockjs-client';
import { useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import { useUser } from './auth';

type Event = { type: string; data: unknown };
type Listener = (event: Event) => void;
type Realtime = { connected: boolean; subscribe: (topic: string, callback: Listener) => () => void };
const RealtimeContext = createContext<Realtime>({ connected: false, subscribe: () => () => {} });

function deliver(frame: IMessage, callback: Listener) {
  try {
    const data = JSON.parse(frame.body) as Event;
    if (typeof data.type === 'string') callback(data);
  } catch {
    // Ignore frames that are not Store events.
  }
}

export function RealtimeProvider({ children }: { children: ReactNode }) {
  const user = useUser();
  const userId = user.data?.userId;
  const client = useQueryClient();
  const stomp = useRef<Client>();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!userId) return;
    const socket = new Client({
      webSocketFactory: () => new SockJS('/ws'),
      reconnectDelay: 5000,
      connectionTimeout: 15000,
      beforeConnect: async () => {
        try {
          await api('/auth/me');
        } catch {
          setConnected(false);
        }
      },
      onConnect: () => {
        if (stomp.current !== socket) return;
        socket.subscribe('/user/queue/conversations', () => void client.invalidateQueries({ queryKey: ['account', 'conversations'] }));
        socket.subscribe('/user/queue/notifications', () => void client.invalidateQueries({ queryKey: ['account', 'notifications'] }));
        setConnected(true);
        void client.invalidateQueries({ queryKey: ['account', 'messages'] });
        void client.invalidateQueries({ queryKey: ['account', 'conversations'] });
        void client.invalidateQueries({ queryKey: ['account', 'notifications'] });
      },
      onWebSocketClose: () => { if (stomp.current === socket) setConnected(false); },
    });
    stomp.current = socket;
    socket.activate();
    return () => {
      stomp.current = undefined;
      setConnected(false);
      void socket.deactivate();
    };
  }, [userId, client]);

  const subscribe = useCallback((topic: string, callback: Listener) => {
    const socket = stomp.current;
    if (!connected || !socket?.connected) return () => {};
    const subscription = socket.subscribe(topic, (frame) => deliver(frame, callback));
    return () => { if (socket.connected) subscription.unsubscribe(); };
  }, [connected]);

  return <RealtimeContext.Provider value={{ connected, subscribe }}>{children}</RealtimeContext.Provider>;
}

export function useRealtime() {
  return useContext(RealtimeContext);
}
