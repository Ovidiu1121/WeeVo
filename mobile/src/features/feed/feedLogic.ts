// Pure helpers of the TikTok feed. Keep this file free of imports: tests load it in Node.

export type Category = 'food' | 'sight' | 'nightlife' | 'activity' | 'stay' | 'other';
export type Reaction = -1 | 0 | 1;

/** A clip as GET /trips/{id}/feed returns it. */
export type FeedItem = {
  id: number;
  trip_id: number | null;
  video_id: string;
  url: string;
  author: string | null;
  caption: string | null;
  place_name: string | null;
  category: Category | null;
  price_estimate: number | null;
  confidence: number | null;
  lat: number | null;
  lng: number | null;
  likes: number;
  dislikes: number;
  my_reaction: Reaction;
  added_by_name: string | null;
  in_this_trip: boolean;
  created_at: string;
};

export type FeedScope = 'trip' | 'collective';

/** Below this, the app asks a member to confirm the place (brief §11). */
export const CONFIRM_BELOW = 0.6;

const CATEGORY_LABELS: Record<Category, string> = {
  food: 'Food',
  sight: 'Sights',
  nightlife: 'Nightlife',
  activity: 'Activity',
  stay: 'Stay',
  other: 'Other',
};

export function categoryLabel(category: Category | null): string | null {
  return category && category !== 'other' ? CATEGORY_LABELS[category] : null;
}

/** "1,200": English thousands separator, at most 2 decimals (only when needed). */
export function formatLei(amount: number): string {
  const rounded = Math.round(amount * 100) / 100;
  const [whole, decimals] = rounded.toFixed(2).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decimals === '00' ? grouped : `${grouped}.${decimals.replace(/0$/, '')}`;
}

/** "~30 RON / person", or null when the price is unknown (then nothing is shown). */
export function priceLabel(price: number | null): string | null {
  return price == null ? null : `~${formatLei(price)} RON / person`;
}

/** The short price tag on a clip: "~60 RON", or null when the price is unknown. */
export function priceTag(price: number | null): string | null {
  return price == null ? null : `~${formatLei(price)} RON`;
}

/** The place on the clip comes from the AI (not yet confirmed or corrected by a member). */
export function aiExtracted(confidence: number | null): boolean {
  return confidence != null && confidence < 1;
}

/** How sure the AI is, or null when there is no figure yet (then no badge is shown). */
export function confidenceLabel(confidence: number | null): string | null {
  if (confidence == null) return null;
  if (confidence >= 1) return 'Confirmed by the group';
  const percent = Math.round(confidence * 100);
  return confidence >= CONFIRM_BELOW ? `AI estimate · ${percent}% sure` : `AI estimate · unsure (${percent}%)`;
}

/** The one-tap confirmation shows on the group's own clips the AI isn't sure about. */
export function needsConfirmation(item: Pick<FeedItem, 'confidence' | 'trip_id'>, tripId: number): boolean {
  return item.trip_id === tripId && item.confidence != null && item.confidence < CONFIRM_BELOW;
}

/** What "How much?" says about the group's budget, from the rounded range only (never an exact cap). */
export function budgetFit(price: number | null, rangeUpper: number | null): string | null {
  if (price == null || rangeUpper == null || rangeUpper <= 0) return null;
  if (price > rangeUpper) return 'Over the group budget.';
  const share = Math.max(1, Math.round((price / rangeUpper) * 100));
  return `About ${share}% of the group budget.`;
}

/** Optimistic 👍/👎: the totals after the viewer changes their reaction to `next` (0 removes it). */
export function applyReaction<T extends Pick<FeedItem, 'likes' | 'dislikes' | 'my_reaction'>>(item: T, next: Reaction): T {
  let { likes, dislikes } = item;
  if (item.my_reaction === 1) likes -= 1;
  if (item.my_reaction === -1) dislikes -= 1;
  if (next === 1) likes += 1;
  if (next === -1) dislikes += 1;
  return { ...item, likes: Math.max(0, likes), dislikes: Math.max(0, dislikes), my_reaction: next };
}

/** Tapping the reaction you already gave removes it. */
export function nextReaction(current: Reaction, tapped: 1 | -1): Reaction {
  return current === tapped ? 0 : tapped;
}

/** Body of POST /trips/{id}/polls for "Make it a vote". Anonymous from 3 members (brief §8). */
export function pollFromClip(
  clip: { id: number; place_name: string; price_estimate: number | null },
  memberCount: number,
  now: Date,
) {
  const yes: { label: string; feed_item_id: number; price_estimate?: number } = { label: 'Yes', feed_item_id: clip.id };
  if (clip.price_estimate != null) yes.price_estimate = clip.price_estimate;
  return {
    question: `Shall we go to ${clip.place_name}?`,
    kind: 'activity' as const,
    is_anonymous: memberCount >= 3,
    deadline: new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString(),
    options: [yes, { label: 'No' }],
  };
}

/**
 * Keeps the pages the viewer is swiping through in place when the feed refetches (newest first).
 * New clips go on top right away only when the viewer is on the first page; otherwise they wait
 * (`pending`) until the viewer asks for them, so the clip under their thumb never jumps.
 */
export function arrangeFeed(shown: number[], latest: number[], acceptNew: boolean): { order: number[]; pending: number } {
  const present = new Set(latest);
  const kept = shown.filter(id => present.has(id));
  const known = new Set(shown);
  const fresh = latest.filter(id => !known.has(id));
  if (kept.length === 0 || acceptNew) return { order: [...fresh, ...kept], pending: 0 };
  return { order: kept, pending: fresh.length };
}

/** "1 clip", "3 clips". */
export function clipsLabel(count: number): string {
  return count === 1 ? '1 clip' : `${count} clips`;
}
