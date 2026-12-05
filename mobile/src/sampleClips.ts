import type { FeedClip } from './PrototypeFeed';
import { parseTikTokVideoId, tiktokAuthor } from './tiktok';

// Public clips for the step 1 feed check, until the backend serves the real feed.
// TikTok's oEmbed no longer returns captions or thumbnails, so the titles were copied by hand.
// The last clip doesn't exist on purpose: it shows the error screen.
const SAMPLES = [
  {
    url: 'https://www.tiktok.com/@sabrinaescapes/video/7408647659143073057',
    title: 'Christmas market holiday to Budapest, Hungary!',
  },
  {
    url: 'https://www.tiktok.com/@cassandrazc/video/7048247216426945839',
    title: 'Budapest Christmas markets 🎅🎄',
  },
  {
    url: 'https://www.tiktok.com/@scout2015/video/6718335390845095173',
    title: 'Clip de test din documentația TikTok',
  },
  {
    url: 'https://www.tiktok.com/@scout2015/video/1000000000000000001',
    title: 'Clip inexistent (verifică ecranul de eroare)',
  },
];

export const SAMPLE_CLIPS: FeedClip[] = SAMPLES.map(({ url, title }) => {
  const id = parseTikTokVideoId(url);
  if (!id) throw new Error(`Sample clip without a video id: ${url}`);
  return { id, url, title, author: tiktokAuthor(url) ?? undefined };
});
