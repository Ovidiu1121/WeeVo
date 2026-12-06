import { useQueryClient } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { accountEndpoints, setAuthToken, setUnauthorizedHandler, type Me } from './api';

// Guest session (brief §7): a display name, a phone number (§16.1; older sessions have none) and a random token,
// kept in the phone's secure storage.
type Session = { token: string; user: Me };
type SessionState = {
  session: Session | null;
  loading: boolean;
  signIn: (name: string, phone?: string) => Promise<void>;
  /** Saves the phone number on the account (older sessions without one). */
  savePhone: (phone: string) => Promise<void>;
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

  const signIn = useCallback(async (name: string, phone?: string) => {
    const created = await accountEndpoints.createAccount(name, phone);
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(created));
    setAuthToken(created.token);
    setSession(created);
  }, []);

  const savePhone = useCallback(async (phone: string) => {
    const me = await accountEndpoints.savePhone(phone);
    setSession(current => {
      if (!current) return current;
      const next = { ...current, user: me };
      void SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({ session, loading, signIn, savePhone, signOut }),
    [session, loading, signIn, savePhone, signOut]
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
