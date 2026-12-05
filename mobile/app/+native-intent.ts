import { redirectSharePath } from '../src/features/chat/shareText';

// A link shared from TikTok opens the app with `grouptrip://expo-sharing` (expo-sharing on Android),
// which is no route: without this the user would land on "Unmatched Route". IncomingShare reads the
// shared text itself and opens the trip chat. Must never throw (it runs before any screen).
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  try {
    return redirectSharePath(path, initial);
  } catch {
    return initial ? '/' : null;
  }
}
