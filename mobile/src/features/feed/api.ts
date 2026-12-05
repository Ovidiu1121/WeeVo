import { api, registerErrorMessages } from '../../api';
import type { FeedItem, FeedScope, Reaction } from './feedLogic';

registerErrorMessages({
  feed_item_not_found: "That clip no longer exists or isn't part of your trip.",
  not_a_tiktok_link: "That link isn't from TikTok.",
  tiktok_video_unavailable: "TikTok can't find the clip. It may have been deleted or be a photo carousel.",
  anonymous_needs_3_members: 'Anonymous polls need at least 3 members.',
  deadline_too_soon: 'The poll deadline is too close.',
  duplicate_option: 'An option with that name already exists.',
});

// Under ['trip', id]: the trip screen's live socket refetches them on every event.
export const feedKey = (tripId: number, scope: FeedScope) => ['trip', tripId, 'feed', scope] as const;
export const feedBudgetKey = (tripId: number) => ['trip', tripId, 'feed-budget'] as const;

export const readFeed = (tripId: number, scope: FeedScope) =>
  api<FeedItem[]>(`/trips/${tripId}/feed?scope=${scope}`);

export const reactTo = (itemId: number, value: Reaction) =>
  api<{ feed_item_id: number; likes: number; dislikes: number; my_reaction: Reaction }>(`/feed/${itemId}/react`, {
    method: 'POST',
    body: { value },
  });

/** Confirms (empty body) or corrects what the AI found; the server sets confidence to 1.0. */
export const correctItem = (itemId: number, body: { place_name?: string | null }) =>
  api<FeedItem>(`/feed/${itemId}`, { method: 'PATCH', body });

/** Puts a link in the trip's feed (or returns the trip's existing clip for it). */
export const addLink = (tripId: number, url: string, text?: string) =>
  api<FeedItem>(`/trips/${tripId}/feed`, { method: 'POST', body: text ? { url, text } : { url } });

export const addToItinerary = (itemId: number) =>
  api<{ id: number }>(`/feed/${itemId}/to-itinerary`, { method: 'POST', body: {} });

export const createPoll = (tripId: number, body: unknown) =>
  api<{ id: number }>(`/trips/${tripId}/polls`, { method: 'POST', body });

export type BudgetRange = { range: { upper: number; label: string } | null; set_count: number; member_count: number; min_group: number };
export const readBudgetRange = (tripId: number) => api<BudgetRange>(`/trips/${tripId}/budget/status`);
