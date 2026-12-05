// Helpers for links shared into the app from TikTok (Android share sheet, own build only).
// Keep this file free of imports: tests load it in Node.

/** The fields of an expo-sharing `SharePayload` that matter here. */
export type SharedItem = { value?: unknown; shareType?: unknown };
export type ShareTrip = { id: number; name: string };

/** Longest text the chat input accepts (the backend limit). */
export const MAX_DRAFT_LENGTH = 2000;

/** The text of the shared payloads (text and URL shares; files are ignored), one per line. */
export function sharedText(payloads: readonly SharedItem[]): string {
  return payloads
    .filter(item => item.shareType === undefined || item.shareType === 'text' || item.shareType === 'url')
    .map(item => (typeof item.value === 'string' ? item.value.trim() : ''))
    .filter(value => value !== '')
    .join('\n');
}

export type ShareTarget =
  | { kind: 'chat'; tripId: number }
  | { kind: 'choose'; trips: ShareTrip[] }
  | { kind: 'no_trips' };

/** Where a shared TikTok link goes: straight to the only trip's chat, else the user picks. */
export function shareTarget(trips: readonly ShareTrip[]): ShareTarget {
  if (trips.length === 0) return { kind: 'no_trips' };
  if (trips.length === 1) return { kind: 'chat', tripId: trips[0].id };
  return { kind: 'choose', trips: [...trips] };
}

/** The trip chat route with the link prefilled in the input. */
export function chatHref(tripId: number, draft: string): string {
  return `/trip/${tripId}/chat?draft=${encodeURIComponent(draft)}`;
}

/** The `draft` route param as text for the input ('' when absent). */
export function draftFromParam(param: string | string[] | undefined): string {
  const value = Array.isArray(param) ? param[0] : param;
  return typeof value === 'string' ? value.trim().slice(0, MAX_DRAFT_LENGTH) : '';
}

/** The input text after a shared link arrives: the link alone, or appended to what was being typed. */
export function withDraft(current: string, incoming: string): string {
  if (!incoming || current.includes(incoming)) return current;
  const typed = current.trimEnd();
  return (typed ? `${typed} ${incoming}` : incoming).slice(0, MAX_DRAFT_LENGTH);
}

/** True for the URL expo-sharing opens the app with on Android (`<scheme>://expo-sharing`). */
export function isShareIntentUrl(url: string): boolean {
  return /^[a-z][\w+.-]*:\/\/expo-sharing(?:[/?#]|$)/i.test(url) || /^\/?expo-sharing(?:[/?#]|$)/i.test(url);
}

/** For `+native-intent`: a share opens the home screen (cold start) or stays where the user is;
 * the shared link itself is handled by IncomingShare. Every other URL passes through. */
export function redirectSharePath(path: string, initial: boolean): string | null {
  if (!isShareIntentUrl(path)) return path;
  return initial ? '/' : null;
}
