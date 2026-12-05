// Helpers for TikTok links. Regexes instead of `new URL()`, which React Native
// does not fully implement. Keep this file free of imports: tests load it in Node.

const URL_IN_TEXT = /https?:\/\/[^\s<>"']+/gi;
const TRAILING_PUNCTUATION = /[.,;:!?)\]]+$/;
const VIDEO_ID_IN_PATH = /\/(?:video|v|player\/v1|embed\/v2|embed)\/(\d{8,25})(?:[/?#.]|$)/;

function hostOf(url: string): string | null {
  const match = /^https?:\/\/(?:[^@/?#]*@)?([^:/?#]+)/i.exec(url);
  return match ? match[1].toLowerCase() : null;
}

function isTikTokUrl(url: string): boolean {
  const host = hostOf(url);
  return host === 'tiktok.com' || (host !== null && host.endsWith('.tiktok.com'));
}

/** The first TikTok link in a shared text, or null. */
export function findTikTokUrl(text: string): string | null {
  for (const match of text.matchAll(URL_IN_TEXT)) {
    const url = match[0].replace(TRAILING_PUNCTUATION, '');
    if (isTikTokUrl(url)) return url;
  }
  return null;
}

/** The numeric video id, when the URL contains it. Short links (vm./vt.tiktok.com) return null. */
export function parseTikTokVideoId(url: string): string | null {
  if (!isTikTokUrl(url)) return null;
  const path = url.replace(/^https?:\/\/[^/?#]+/i, '');
  return VIDEO_ID_IN_PATH.exec(path)?.[1] ?? null;
}

/** "@handle" from a full video URL, or null. */
export function tiktokAuthor(url: string): string | null {
  if (!isTikTokUrl(url)) return null;
  return /\/(@[\w.]+)/.exec(url)?.[1] ?? null;
}
