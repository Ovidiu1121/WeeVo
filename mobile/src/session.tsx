import { useQueryClient } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { endpoints, setAuthToken, setUnauthorizedHandler, type User } from './api';

// Guest session (brief §7): a display name plus a random token, kept in the phone's secure storage.
type Session = { token: string; user: User };
type SessionState = {
  session: Session | null;
  loading: boolean;
  signIn: (name: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const STORAGE_KEY = 'grouptrip.session';
const SessionContext = createContext<SessionState | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY)
      .then(raw => {
        if (!raw) return;
        const saved = JSON.parse(raw) as Session;
        setAuthToken(saved.token);
        setSession(saved);
      })
      .catch(() => undefined) // unreadable storage = signed out
      .finally(() => setLoading(false));
  }, []);

  const signOut = useCallback(async () => {
    setAuthToken(null);
    setSession(null);
    queryClient.clear();
    await SecureStore.deleteItemAsync(STORAGE_KEY).catch(() => undefined);
  }, [queryClient]);

  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    return () => setUnauthorizedHandler(null);
  }, [signOut]);

  const signIn = useCallback(async (name: string) => {
    const created = await endpoints.createGuest(name);
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(created));
    setAuthToken(created.token);
    setSession(created);
  }, []);

  const value = useMemo(() => ({ session, loading, signIn, signOut }), [session, loading, signIn, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
