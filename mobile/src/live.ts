import { useEffect, useRef } from 'react';
import { liveUrl } from './api';

/** An event from /trips/{id}/live. Each feature reads the types it knows.
 * `connected` is local, sent on every (re)connect: refetch what may have been missed. */
export type LiveEvent = { type: string; [key: string]: unknown };

/** Keeps a WebSocket open to /trips/{id}/live while the screen is mounted; reconnects with backoff. */
export function useTripLive(tripId: number, token: string | undefined, onEvent: (event: LiveEvent) => void) {
  const handler = useRef(onEvent);
  useEffect(() => {
    handler.current = onEvent;
  });

  useEffect(() => {
    if (!token || !Number.isFinite(tripId)) return;
    let socket: WebSocket | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    let stopped = false;

    const connect = () => {
      socket = new WebSocket(liveUrl(tripId, token));
      socket.onopen = () => {
        attempts = 0;
        handler.current({ type: 'connected' });
      };
      socket.onmessage = message => {
        try {
          handler.current(JSON.parse(String(message.data)) as LiveEvent);
        } catch {
          // Ignore malformed messages.
        }
      };
      socket.onclose = () => {
        if (stopped) return;
        retry = setTimeout(connect, Math.min(30_000, 1_000 * 2 ** attempts++));
      };
    };

    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket?.close();
    };
  }, [tripId, token]);
}
