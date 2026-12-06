// The app talks only to our FastAPI backend (brief §7).

export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '');

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

let authToken: string | null = null;
let onUnauthorized: (() => void) | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

/** Called when the server no longer knows our token (e.g. the database was reset). */
export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorized = handler;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    // Free ngrok domains show a warning page to browsers; this header skips it for API calls.
    'ngrok-skip-browser-warning': '1',
  };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (authToken) headers.Authorization = `Bearer ${authToken}`;

  let response: Response;
  try {
    response = await fetch(API_URL + path, {
      method: init.method ?? 'GET',
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(0, 'network_error');
  }

  if (!response.ok) {
    if (response.status === 401 && authToken) onUnauthorized?.();
    let code = response.status === 422 ? 'invalid_input' : `http_${response.status}`;
    try {
      const data: unknown = await response.json();
      const detail = (data as { detail?: unknown }).detail;
      if (typeof detail === 'string') code = detail;
    } catch {
      // Not JSON: keep the status-based code.
    }
    throw new ApiError(response.status, code);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export type User = { id: number; name: string };
export type Role = 'owner' | 'member';
export type Member = { id: number; name: string; role: Role };
export type TripSummary = {
  id: number;
  name: string;
  destination: string;
  start_date: string;
  end_date: string;
  currency: string;
  member_count: number;
  role: Role;
};
export type TripDetail = TripSummary & { invite_code: string; invite_url: string; members: Member[] };
export type NewTrip = { name: string; destination: string; start_date: string; end_date: string };

export const endpoints = {
  createGuest: (name: string) =>
    api<{ token: string; user: User }>('/auth/guest', { method: 'POST', body: { name } }),
  myTrips: () => api<TripSummary[]>('/trips'),
  trip: (id: number) => api<TripDetail>(`/trips/${id}`),
  createTrip: (body: NewTrip) => api<TripDetail>('/trips', { method: 'POST', body }),
  joinTrip: (inviteCode: string) =>
    api<TripDetail>('/trips/join', { method: 'POST', body: { invite_code: inviteCode } }),
  leaveTrip: (id: number) => api<void>(`/trips/${id}/leave`, { method: 'POST' }),
};

export function liveUrl(tripId: number, token: string): string {
  return `${API_URL.replace(/^http/, 'ws')}/trips/${tripId}/live?token=${encodeURIComponent(token)}`;
}

const MESSAGES: Record<string, string> = {
  network_error: "Can't reach the server. Check your internet connection or whether the backend is running.",
  invite_code_not_found: "That code doesn't exist. Check the letters and digits.",
  trip_not_found: "That trip doesn't exist or you're not a member of it.",
  invalid_token: 'Your session has expired. Please sign in again.',
  invalid_input: 'Please check what you entered.',
  settle_expenses_first: 'Settle your expenses first: you can leave once you owe nothing and nobody owes you.',
};

/** Each feature registers the English messages for its own error codes. */
export function registerErrorMessages(messages: Record<string, string>) {
  Object.assign(MESSAGES, messages);
}

/** English message for any error thrown by `api`. */
export function errorMessage(error: unknown): string {
  if (error instanceof ApiError && MESSAGES[error.code]) return MESSAGES[error.code];
  return 'Something went wrong. Please try again.';
}

// --- accounts with a phone number and invites by phone (brief §16.1) ---
export type Me = User & { phone?: string | null };
export type InviteResult = { id: number; status: string; registered: boolean; invite_url: string };
export type PendingInvite = {
  id: number;
  trip: { id: number; name: string; destination: string; start_date: string; end_date: string };
  invited_by: User;
  created_at: string;
};

export const accountEndpoints = {
  createAccount: (name: string, phone?: string) =>
    api<{ token: string; user: Me }>('/auth/guest', { method: 'POST', body: phone ? { name, phone } : { name } }),
  savePhone: (phone: string) => api<Me>('/me', { method: 'PATCH', body: { phone } }),
  myInvites: () => api<PendingInvite[]>('/me/invites'),
  inviteByPhone: (tripId: number, phone: string) =>
    api<InviteResult>(`/trips/${tripId}/invites`, { method: 'POST', body: { phone } }),
  acceptInvite: (id: number) => api<TripDetail>(`/invites/${id}/accept`, { method: 'POST' }),
  declineInvite: (id: number) => api<void>(`/invites/${id}/decline`, { method: 'POST' }),
};
